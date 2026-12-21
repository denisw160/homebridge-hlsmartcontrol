import type {
  AccessoryConfig,
  AccessoryPlugin,
  API,
  Characteristic,
  CharacteristicValue,
  HAP,
  Logging,
  Service,
  WithUUID,
} from 'homebridge';
import { Channels, CHANNELS_FULL, CHANNELS_OFF, channelsToHsv, equalChannels, Hsv, hsvToChannels, isOn } from './color';
import { SmartControlClient } from './smartcontrol';

/**
 *
 * Homebridge Plugin for HeliaLux SmartControl
 *
 * A Homebridge plugin for Juwel HeliaLux SmartControl (https://www.juwel-aquarium.de/).
 * This plugin add the HeliaLux as a switch to the Homebridge. The switch show the status of the lamp.
 * Is the lamp on, if the light / rgb values are greater than 0. Otherwise the switch is off.
 * If the lamp is off, you can turn the lights. The values for light and rgb are set to 100%. This state
 * is enabled for the configured duration (default 1h), than the lamp return to the programmed profile.
 *
 */
let hap: HAP;

const DEFAULT_DURATION = 60;
const DEFAULT_POLL_INTERVAL = 60;
const MIN_POLL_INTERVAL = 10;
// Without a successful query for this many intervals, the lamp is reported as not reachable
const POLL_TOLERANCE = 3;

/**
 * Initializer function called when the plugin is loaded.
 */
export default (api: API): void => {
  hap = api.hap;
  api.registerAccessory('HLSmartControl', HLSmartControlSwitch);
};

/**
 * Changes requested by HomeKit, which are not sent to the lamp yet.
 */
interface Change extends Partial<Hsv> {
  on?: boolean;
  schedule?: boolean;
}

class HLSmartControlSwitch implements AccessoryPlugin {

  // Use the cached state for this time
  private readonly cacheTimeMills = 5000;
  // HomeKit sends on, hue, saturation and brightness separately, collect them for this time
  private readonly collectTimeMills = 50;

  private readonly log: Logging;
  private readonly name: string;
  private readonly configured: boolean;
  private readonly client: SmartControlClient;

  private readonly switchService: Service;
  private readonly informationService: Service;
  private readonly scheduleService?: Service;
  private readonly publishers: Array<() => void> = [];
  private readonly pollMills: number;

  // Cached state of the lamp
  private channels: Channels = CHANNELS_OFF;
  private hsv: Hsv = { h: 0, s: 0, v: 0 };
  private manual = false;
  private lastRefreshMills = 0;
  // Time of the last successful query, the cached state is valid since then
  private lastSuccessMills = 0;

  // Running and waiting requests
  private queue: Promise<unknown> = Promise.resolve();
  private refreshing?: Promise<void>;
  private change: Change = {};
  private changing?: Promise<void>;

  // Polling in the background
  private pollTimer?: NodeJS.Timeout;
  private pollFailed = false;
  private stopped = false;

  /**
   * Create the plugin instance and initialize settings.
   * @param log Logging from Homebridge
   * @param config configuration of the plugin
   * @param api API of Homebridge
   */
  constructor(log: Logging, config: AccessoryConfig, api?: API) {
    this.log = log;
    this.name = config.name;
    this.configured = typeof config.host === 'string' && config.host.trim() !== '';
    if (!this.configured) {
      log.error('The option "host" is missing. Please enter the IP address of the SmartControl, the lamp is not available until then.');
    }
    this.client = new SmartControlClient(log, {
      host: String(config.host ?? '').trim(),
      port: config.port || 80,
      timeout: config.timeout || 1000,
      debug: config.debug || false,
      duration: this.getDuration(config.duration),
    });
    this.pollMills = this.getPollInterval(config.pollInterval) * 1000;

    const { Characteristic, Service } = hap;
    if (config.color) {
      log.debug('Enable Lightbulb');
      this.switchService = new Service.Lightbulb(this.name);
    } else {
      log.debug('Enable Switch');
      this.switchService = new Service.Switch(this.name);
    }

    this.bind(this.switchService, Characteristic.On, () => isOn(this.channels), (value) => ({ on: value as boolean }));
    if (config.color) {
      this.bind(this.switchService, Characteristic.Brightness, () => this.hsv.v, (value) => ({ v: value as number }));
      this.bind(this.switchService, Characteristic.Hue, () => this.hsv.h, (value) => ({ h: value as number }));
      this.bind(this.switchService, Characteristic.Saturation, () => this.hsv.s, (value) => ({ s: value as number }));
    }

    if (config.scheduleSwitch) {
      const scheduleName = this.name + ' Schedule';
      this.scheduleService = new Service.Switch(scheduleName, 'schedule');
      // The Home app needs this to show different names for the services of one accessory
      this.scheduleService.addOptionalCharacteristic(Characteristic.ConfiguredName);
      this.scheduleService.setCharacteristic(Characteristic.ConfiguredName, scheduleName);
      this.bind(this.scheduleService, Characteristic.On, () => !this.manual, (value) => ({ schedule: value as boolean }));
    }

    this.informationService = new Service.AccessoryInformation()
      .setCharacteristic(Characteristic.Manufacturer, 'Juwel')
      .setCharacteristic(Characteristic.Model, 'HeliaLux SmartControl v2.1.0')
      .setCharacteristic(Characteristic.SerialNumber, config.serial);

    if (this.configured) {
      if (this.pollMills > 0 && api) {
        // Start after Homebridge loaded all accessories, stop on shutdown
        api.on('didFinishLaunching', () => this.startPolling());
        api.on('shutdown', () => this.stopPolling());
      }
      log.info('HeliaLux SmartControl finished initializing!');
    }
  }

  /**
   * This method is optional to implement. It is called when HomeKit ask to identify the accessory.
   * Typical this only ever happens at the pairing process.
   */
  identify(): void {
    this.log.info('Identify: ', this.name);
  }

  /**
   * This method is called directly after creation of this instance.
   * It should return all services which should be added to the accessory.
   * Homebridge ignores an accessory without services.
   */
  getServices(): Service[] {
    if (!this.configured) {
      return [];
    }
    return [
      this.informationService,
      this.switchService,
      ...(this.scheduleService ? [this.scheduleService] : []),
    ];
  }

  /**
   * Get the valid duration of the manual mode in minutes, the SmartControl supports less than 24h.
   */
  private getDuration(duration: unknown): number {
    if (duration === undefined || duration === null) {
      return DEFAULT_DURATION;
    }
    if (typeof duration === 'number' && Number.isInteger(duration) && duration >= 1 && duration < 24 * 60) {
      return duration;
    }
    this.log.warn('Invalid duration "' + duration + '", use ' + DEFAULT_DURATION + ' minutes');
    return DEFAULT_DURATION;
  }

  /**
   * Get the interval of the polling in seconds, 0 turns the polling off.
   */
  private getPollInterval(interval: unknown): number {
    if (interval === undefined || interval === null) {
      return DEFAULT_POLL_INTERVAL;
    }
    if (interval === 0) {
      return 0;
    }
    if (typeof interval === 'number' && Number.isFinite(interval) && interval > 0) {
      if (interval < MIN_POLL_INTERVAL) {
        this.log.warn('Poll interval ' + interval + ' is too short, use ' + MIN_POLL_INTERVAL + ' seconds');
        return MIN_POLL_INTERVAL;
      }
      return interval;
    }
    this.log.warn('Invalid poll interval "' + interval + '", use ' + DEFAULT_POLL_INTERVAL + ' seconds');
    return DEFAULT_POLL_INTERVAL;
  }

  /**
   * Connect a characteristic with the state of the lamp.
   * @param service Service with the characteristic
   * @param type Characteristic
   * @param read returns the value from the cached state
   * @param toChange converts the value from HomeKit to a change
   */
  private bind(
    service: Service,
    type: WithUUID<new () => Characteristic>,
    read: () => CharacteristicValue,
    toChange: (value: CharacteristicValue) => Change,
  ): void {
    this.publishers.push(() => service.updateCharacteristic(type, read()));
    service.getCharacteristic(type)
      .onGet(async () => {
        if (this.isPolling() && this.lastSuccessMills > 0) {
          // Answer immediately, the polling keeps the state up to date
          if (Date.now() - this.lastSuccessMills > POLL_TOLERANCE * this.pollMills) {
            throw new hap.HapStatusError(hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
          }
          return read();
        }
        await this.reportErrors('query of the light state', this.refresh());
        return read();
      })
      .onSet((value) => this.reportErrors('change of the light', this.requestChange(toChange(value))));
  }

  /**
   * Show the cached state in all characteristics.
   */
  private publish(): void {
    this.publishers.forEach((publish) => publish());
  }

  private isPolling(): boolean {
    return this.pollTimer !== undefined;
  }

  private startPolling(): void {
    if (this.stopped || this.isPolling()) {
      return;
    }
    this.log.debug('Query the light every ' + this.pollMills / 1000 + ' seconds');
    this.schedulePoll(0);
  }

  private stopPolling(): void {
    this.stopped = true;
    clearTimeout(this.pollTimer);
  }

  private schedulePoll(delay: number): void {
    // The next query starts after the previous one finished, so they never pile up on a slow network
    this.pollTimer = setTimeout(() => this.poll().finally(() => {
      if (!this.stopped) {
        this.schedulePoll(this.pollMills);
      }
    }), delay);
    this.pollTimer.unref();
  }

  /**
   * Query the lamp and show changes, which were made on the SmartControl or by another accessory.
   */
  private async poll(): Promise<void> {
    if (this.changing) {
      // HomeKit is sending a change, the result is shown afterwards anyway
      return;
    }
    try {
      const changed = await this.enqueue(() => this.loadState(true));
      if (this.pollFailed) {
        this.pollFailed = false;
        this.log.info('The SmartControl is reachable again');
      }
      // Do not overwrite a change which HomeKit requested in the meantime
      if (changed && !this.changing) {
        this.publish();
      }
    } catch (error) {
      if (this.pollFailed) {
        this.log.debug('Unable to query the light: ' + error);
      } else {
        this.pollFailed = true;
        this.log.warn('Unable to query the light: ' + error);
      }
    }
  }

  /**
   * Log errors and inform HomeKit that the lamp is not reachable.
   */
  private async reportErrors(action: string, task: Promise<void>): Promise<void> {
    try {
      await task;
    } catch (error) {
      this.log.error('Error during ' + action + ': ' + error);
      throw new hap.HapStatusError(hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
  }

  /**
   * Run the tasks one after another, so that requests to the lamp never overlap.
   */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /**
   * Update the cached state. Simultaneous calls share the same request.
   */
  private refresh(): Promise<void> {
    if (!this.refreshing) {
      this.refreshing = this.enqueue(async () => {
        await this.loadState();
      }).finally(() => {
        this.refreshing = undefined;
      });
    }
    return this.refreshing;
  }

  /**
   * Query the state from the lamp, if the cached state is too old.
   * @param force query the lamp even if the cached state is new
   * @returns true, if the state of the lamp changed
   */
  private async loadState(force = false): Promise<boolean> {
    if (!force && Date.now() - this.lastRefreshMills < this.cacheTimeMills) {
      return false;
    }
    const { channels, manual } = await this.client.getState();
    let changed = manual !== this.manual;
    this.manual = manual;
    // Keep the exact color from HomeKit, if the lamp still shows it
    if (!equalChannels(channels, this.channels)) {
      changed = true;
      this.channels = channels;
      // A dark lamp has no color, remember the last one
      this.hsv = isOn(channels) ? channelsToHsv(channels) : { ...this.hsv, v: 0 };
    }
    this.lastRefreshMills = this.lastSuccessMills = Date.now();
    this.log.debug('Light is ' + (isOn(channels) ? 'ON' : 'OFF'), this.channels, this.hsv);
    return changed;
  }

  /**
   * Collect the changes from HomeKit and send them together to the lamp.
   */
  private requestChange(change: Change): Promise<void> {
    Object.assign(this.change, change);
    if (!this.changing) {
      this.changing = new Promise((resolve) => setTimeout(resolve, this.collectTimeMills))
        .then(() => this.enqueue(() => {
          const collected = this.change;
          this.change = {};
          this.changing = undefined;
          return this.applyChange(collected);
        }))
        .then(() => {
          // Show the result in all characteristics, unless HomeKit already requested the next change
          if (!this.changing) {
            this.publish();
          }
        });
    }
    return this.changing;
  }

  private async applyChange(change: Change): Promise<void> {
    const hasColor = change.h !== undefined || change.s !== undefined || change.v !== undefined;

    if (change.schedule) {
      await this.resumeSchedule();
    } else if (change.on === false) {
      await this.setLight(CHANNELS_OFF, { ...this.hsv, ...change, v: 0 });
    } else if (hasColor) {
      await this.loadState();
      const hsv: Hsv = {
        h: change.h ?? this.hsv.h,
        s: change.s ?? this.hsv.s,
        v: change.v ?? this.hsv.v,
      };
      if (change.v === undefined && !isOn(this.channels)) {
        if (!change.on) {
          // Only a new color for a dark lamp: remember it, but do not turn on the light
          this.hsv = hsv;
          return;
        }
        hsv.v = 100;
      }
      await this.setLight(hsvToChannels(hsv), hsv);
    } else if (change.schedule === false && change.on === undefined) {
      // Leave the schedule: keep the current light
      await this.loadState();
      if (!this.manual) {
        await this.setLight(this.channels, this.hsv);
      }
    } else {
      await this.setLight(CHANNELS_FULL, channelsToHsv(CHANNELS_FULL));
    }
  }

  private async resumeSchedule(): Promise<void> {
    this.lastRefreshMills = 0;
    await this.client.resumeSchedule();
    this.manual = false;
    this.log.info('Lamp returned to its schedule');
    try {
      await this.loadState();
    } catch (error) {
      // The change was successful, the next query gets the state
      this.log.debug('Unable to query the light after returning to the schedule: ' + error);
    }
  }

  private async setLight(channels: Channels, hsv: Hsv): Promise<void> {
    // The state of the lamp is unknown until the next query, even if the request fails
    this.lastRefreshMills = 0;
    await this.client.setChannels(channels);
    this.manual = true;
    this.channels = channels;
    this.hsv = { h: hsv.h, s: hsv.s, v: hsv.v };
    this.log.info('Light was set to ' + (isOn(channels) ? 'ON' : 'OFF'), channels);
  }

}
