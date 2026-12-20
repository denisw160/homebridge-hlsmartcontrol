import axios from 'axios';
import type { Logging } from 'homebridge';
import { Channels, equalChannels } from './color';

const CHECK_ATTEMPTS = 3;
const CHECK_DELAY_MILLS = 150;

export interface SmartControlOptions {
  host: string;
  port: number;
  timeout: number;
  debug: boolean;
  duration: number; // of the manual mode in minutes
}

export interface LampState {
  channels: Channels;
  channelCount: number; // some lamps have only white and blue
  manual: boolean; // false, if the lamp follows its schedule
}

/**
 * Extract the LED channels and the mode from the status variables of the SmartControl, for example
 *   lang=0;lamp='4Ch';profNum=4;profile='Dunkler';tsimtime=817;tsimact=0;csimact=1;
 *   brightness=[100,100,100,100];times=[0,900,930,1275,1290,1320,1439];CH1=[0,0,100,100,30,0,0];
 * The order of the values is white, blue, green, red.
 * @throws Error if the response contains no valid brightness
 */
export function parseStatusVars(data: unknown): LampState {
  const match = typeof data === 'string' ? /(?:^|;)\s*brightness\s*=\s*\[([^\]]*)\]/.exec(data) : null;
  if (!match) {
    throw new Error('Response contains no brightness');
  }
  const values = match[1].split(',').map((value) => value.trim() === '' ? NaN : Number(value));
  if (values.some((value) => !Number.isFinite(value))) {
    throw new Error('Response contains an invalid brightness: ' + match[0]);
  }
  const [white, blue = 0, green = 0, red = 0] = values;
  return {
    channels: { white, blue, green, red },
    channelCount: values.length,
    manual: /(?:^|;)\s*csimact\s*=\s*1\s*(?:;|$)/.test(data as string),
  };
}

/**
 * HTTP client for the Juwel HeliaLux SmartControl.
 */
export class SmartControlClient {

  constructor(private readonly log: Logging, private readonly options: SmartControlOptions) {
  }

  /**
   * Query the current values of the LED channels and the mode.
   */
  async getState(): Promise<LampState> {
    return parseStatusVars(await this.request('GET', '/statusvars.js'));
  }

  /**
   * Switch the SmartControl to manual mode (for the configured duration) and set the LED channels.
   * @throws Error if the lamp does not apply the values
   */
  async setChannels(channels: Channels): Promise<void> {
    await this.setManual(true);
    await this.request('POST', '/color',
      `action=1&ch1=${channels.white}&ch2=${channels.blue}&ch3=${channels.green}&ch4=${channels.red}`);
    await this.check(({ channels: actual, channelCount, manual }) => manual && equalChannels(actual, {
      white: channels.white,
      blue: channelCount > 1 ? channels.blue : 0,
      green: channelCount > 2 ? channels.green : 0,
      red: channelCount > 3 ? channels.red : 0,
    }));
  }

  /**
   * End the manual mode, the lamp returns to its schedule.
   * @throws Error if the lamp stays in manual mode
   */
  async resumeSchedule(): Promise<void> {
    await this.setManual(false);
    await this.check(({ manual }) => !manual);
  }

  /**
   * The SmartControl confirms ignored changes too, so check the state after a change.
   */
  private async check(isExpected: (state: LampState) => boolean): Promise<void> {
    for (let attempt = 1; attempt <= CHECK_ATTEMPTS; attempt++) {
      let state: LampState;
      try {
        state = await this.getState();
      } catch (error) {
        // The change was confirmed, a failed check alone is no reason to report an error
        this.log.debug('Unable to check the change: ' + error);
        return;
      }
      if (isExpected(state)) {
        return;
      }
      if (attempt < CHECK_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, CHECK_DELAY_MILLS));
      }
    }
    throw new Error('The SmartControl did not apply the change');
  }

  private async setManual(manual: boolean): Promise<void> {
    const hours = String(Math.floor(this.options.duration / 60)).padStart(2, '0');
    const minutes = String(this.options.duration % 60).padStart(2, '0');
    await this.request('POST', '/stat', `action=14&cswi=${manual}&ctime=${hours}:${minutes}`);
  }

  private async request(method: 'GET' | 'POST', path: string, data?: string): Promise<unknown> {
    const url = 'http://' + this.options.host + ':' + this.options.port + path;
    this.logDebug(`${method} ${url} request: ${data ?? ''}`);
    const response = await axios.request({
      method,
      url,
      data,
      timeout: this.options.timeout,
      headers: {
        'User-Agent': 'Homebridge',
        'Accept': '*/*',
        'Content-type': 'application/x-www-form-urlencoded',
      },
    });
    const body = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
    this.logDebug(`${method} ${url} response ${response.status}: ${body}`);
    return response.data;
  }

  private logDebug(message: string): void {
    if (this.options.debug) {
      this.log.info(message);
    }
  }

}
