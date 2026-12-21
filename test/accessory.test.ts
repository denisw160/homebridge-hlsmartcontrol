import type { AccessoryPlugin, API, Logging, Service } from 'homebridge';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import plugin from '../src/accessory';
import { SmartControlMockup } from './smartcontrol/mockup';
import { createApi, createLog } from './helper';

type Name = 'On' | 'Hue' | 'Saturation' | 'Brightness';

let api: API;
let Accessory: new (log: Logging, config: object, api: API) => AccessoryPlugin;
let mockup: SmartControlMockup;
let service: Service;
let port: number;

function create(config = {}, log = createLog(), homebridge = api): AccessoryPlugin {
  const accessory = new Accessory(log, { name: 'Lamp', serial: 'S1', host: '127.0.0.1', port, timeout: 200, ...config }, homebridge);
  service = accessory.getServices()[1];
  return accessory;
}

const get = (name: Name) => service.getCharacteristic(api.hap.Characteristic[name]).handleGetRequest();
const set = (name: Name, value: boolean | number) => service.getCharacteristic(api.hap.Characteristic[name]).handleSetRequest(value);
const colorRequests = () => mockup.requests.filter((request) => request.startsWith('POST /color'));

beforeAll(async () => {
  api = await createApi();
  vi.spyOn(api, 'registerAccessory').mockImplementation(((name: string, constructor: typeof Accessory) => {
    expect(name).toBe('HLSmartControl');
    Accessory = constructor;
  }) as never);
  plugin(api);
});

beforeEach(async () => {
  mockup = new SmartControlMockup();
  port = await mockup.start();
});

afterEach(() => mockup.stop());

describe('switch', () => {
  beforeEach(() => {
    create();
  });

  it('offers a switch without colors', () => {
    expect(service.UUID).toBe(api.hap.Service.Switch.UUID);
    expect(service.testCharacteristic(api.hap.Characteristic.Hue)).toBe(false);
  });

  it('reads the state once for simultaneous and repeated queries', async () => {
    mockup.channels = [0, 0, 0, 5];
    expect(await Promise.all([get('On'), get('On')])).toEqual([true, true]);
    expect(await get('On')).toBe(true);
    expect(mockup.requests).toHaveLength(1);
  });

  it('turns all channels on and off', async () => {
    await set('On', true);
    expect(mockup.channels).toEqual([100, 100, 100, 100]);
    expect(await get('On')).toBe(true);
    await set('On', false);
    expect(mockup.channels).toEqual([0, 0, 0, 0]);
    expect(await get('On')).toBe(false);
  });

  it('reports errors instead of "off" and recovers', async () => {
    const failure = api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE;
    mockup.statusVars = 'lang=0;';
    await expect(get('On')).rejects.toBe(failure);
    mockup.status = 500;
    await expect(get('On')).rejects.toBe(failure);
    await expect(set('On', true)).rejects.toBe(failure);

    mockup.status = 200;
    mockup.statusVars = undefined;
    await set('On', true);
    expect(await get('On')).toBe(true);
  });
});

describe('configuration', () => {
  it.each([undefined, null, '', ' '])('explains the missing host %j and offers no accessory', (host) => {
    const log = createLog();
    expect(create({ host }, log).getServices()).toEqual([]);
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('"host" is missing'));
  });
});

describe('ignored changes', () => {
  it('reports an error and keeps the real state', async () => {
    create();
    mockup.channels = [0, 0, 0, 5];
    mockup.ignoreChanges = true;
    await expect(set('On', false)).rejects.toBe(api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    expect(await get('On')).toBe(true);
  });
});

describe('lightbulb', () => {
  beforeEach(() => {
    create({ color: true });
  });

  it('keeps the lamp on if only the hue changes after a restart', async () => {
    mockup.channels = [0, 100, 0, 0];
    await set('Hue', 120);
    expect(mockup.channels).toEqual([0, 0, 100, 0]);
  });

  it('shows pure colors at full brightness', async () => {
    await Promise.all([set('Hue', 0), set('Saturation', 100), set('Brightness', 100)]);
    expect(mockup.channels).toEqual([0, 0, 0, 100]);
  });

  it('sends simultaneous changes only once', async () => {
    await Promise.all([set('On', true), set('Hue', 240), set('Saturation', 100), set('Brightness', 50)]);
    expect(colorRequests()).toEqual(['POST /color action=1&ch1=0&ch2=50&ch3=0&ch4=0']);
  });

  it('applies changes which arrive during a running request', async () => {
    mockup.channels = [0, 100, 0, 0];
    mockup.delay = 60;
    const first = set('Hue', 120);
    await vi.waitFor(() => expect(mockup.requests.length).toBeGreaterThan(1));
    await Promise.all([first, set('Hue', 0), set('Brightness', 40)]);
    expect(mockup.channels).toEqual([0, 0, 0, 40]);
    expect(colorRequests()).toHaveLength(2);
  });

  it('keeps the exact color at low brightness', async () => {
    await Promise.all([set('Hue', 200), set('Saturation', 37), set('Brightness', 3)]);
    expect(await Promise.all([get('Hue'), get('Saturation'), get('Brightness')])).toEqual([200, 37, 3]);
    await set('Brightness', 100);
    expect(await Promise.all([get('Hue'), get('Saturation')])).toEqual([200, 37]);
  });

  it('does not turn on a dark lamp if only the color changes', async () => {
    await Promise.all([set('Hue', 0), set('Saturation', 100)]);
    expect(colorRequests()).toEqual([]);
    await set('Brightness', 60);
    expect(mockup.channels).toEqual([0, 0, 0, 60]);
  });

  it('reads the color from the lamp', async () => {
    mockup.channels = [0, 0, 50, 0];
    expect(await Promise.all([get('Hue'), get('Saturation'), get('Brightness')])).toEqual([120, 100, 50]);
  });
});

describe('duration', () => {
  it.each([[undefined, '01:00'], [5, '00:05'], [150, '02:30'], [1439, '23:59'], [0, '01:00'], [1440, '01:00'], ['x', '01:00']])(
    'uses %j as %s', async (duration, expected) => {
      create({ duration });
      await set('On', true);
      expect(mockup.duration).toBe(expected);
    });
});

describe('schedule switch', () => {
  let schedule: Service;
  const getSchedule = () => schedule.getCharacteristic(api.hap.Characteristic.On).handleGetRequest();
  const setSchedule = (value: boolean) => schedule.getCharacteristic(api.hap.Characteristic.On).handleSetRequest(value);

  beforeEach(() => {
    mockup.scheduled = mockup.channels = [0, 0, 30, 0];
    schedule = create({ color: true, scheduleSwitch: true }).getServices()[2];
  });

  it('is only available if configured', () => {
    expect(create().getServices()).toHaveLength(2);
  });

  it('can be added to one accessory together with the main switch', () => {
    const accessory = new api.hap.Accessory('Lamp', api.hap.uuid.generate('Lamp'));
    const services = create({ scheduleSwitch: true }).getServices().slice(1);
    services.forEach((s) => accessory.addService(s));
    expect(accessory.services).toEqual(expect.arrayContaining(services));
  });

  it('returns to the schedule and updates the light', async () => {
    expect(await getSchedule()).toBe(true);
    await set('On', false);
    expect(await getSchedule()).toBe(false);
    expect(schedule.getCharacteristic(api.hap.Characteristic.On).value).toBe(false);

    await setSchedule(true);
    expect(mockup.manual).toBe(false);
    expect(await getSchedule()).toBe(true);
    expect(service.getCharacteristic(api.hap.Characteristic.On).value).toBe(true);
    expect(service.getCharacteristic(api.hap.Characteristic.Hue).value).toBe(120);
  });

  it('keeps the current light if it is turned off', async () => {
    await setSchedule(false);
    expect(mockup.manual).toBe(true);
    expect(mockup.channels).toEqual([0, 0, 30, 0]);
    mockup.requests.length = 0;
    await setSchedule(false);
    expect(mockup.requests.filter((request) => request.startsWith('POST'))).toEqual([]);
  });

  it('wins over other changes of a scene', async () => {
    await Promise.all([set('On', true), set('Hue', 0), setSchedule(true)]);
    expect(mockup.manual).toBe(false);
    expect(colorRequests()).toEqual([]);
  });

  it('reports errors', async () => {
    mockup.status = 500;
    await expect(setSchedule(true)).rejects.toBe(api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  });
});

describe('polling', () => {
  let homebridge: API;
  let log: Logging;
  const value = (name: Name) => service.getCharacteristic(api.hap.Characteristic[name]).value;

  // A short interval keeps the tests fast
  async function start(config = {}): Promise<void> {
    create({ color: true, pollInterval: 10, ...config }, log, homebridge);
    homebridge.emit('didFinishLaunching');
    await vi.waitFor(() => expect(mockup.requests).toHaveLength(1));
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true });
    homebridge = await createApi();
    log = createLog();
    mockup.channels = [0, 0, 50, 0];
  });

  afterEach(() => {
    homebridge.emit('shutdown');
    vi.useRealTimers();
  });

  it('answers from the cache without a request', async () => {
    await start();
    expect(await Promise.all([get('On'), get('Hue'), get('Brightness')])).toEqual([true, 120, 50]);
    await vi.advanceTimersByTimeAsync(6000);
    expect(await get('On')).toBe(true);
    expect(mockup.requests).toHaveLength(1);
  });

  it('shows changes made on the SmartControl', async () => {
    await start();
    mockup.channels = [0, 0, 0, 80];
    await vi.advanceTimersByTimeAsync(10000);
    await vi.waitFor(() => expect(mockup.requests).toHaveLength(2));
    await vi.waitFor(() => expect(value('Hue')).toBe(0));
    expect(value('Brightness')).toBe(80);
    expect(value('On')).toBe(true);
  });

  it('queries every 60 seconds by default', async () => {
    await start({ pollInterval: undefined });
    await vi.advanceTimersByTimeAsync(50000);
    expect(mockup.requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10000);
    await vi.waitFor(() => expect(mockup.requests).toHaveLength(2));
  });

  it('uses the configured interval', async () => {
    await start({ pollInterval: 30 });
    await vi.advanceTimersByTimeAsync(20000);
    expect(mockup.requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10000);
    await vi.waitFor(() => expect(mockup.requests).toHaveLength(2));
  });

  it('keeps the cached state after a change', async () => {
    await start();
    await set('On', false);
    mockup.requests.length = 0;
    expect(await get('On')).toBe(false);
    expect(mockup.requests).toEqual([]);
  });

  it('tolerates single errors, reports a lasting one and recovers', async () => {
    await start();
    mockup.status = 500;
    await vi.advanceTimersByTimeAsync(10000);
    await vi.waitFor(() => expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('Unable to query the light')));
    expect(await get('On')).toBe(true);

    await vi.advanceTimersByTimeAsync(30000);
    await vi.waitFor(() => expect(mockup.requests.length).toBeGreaterThanOrEqual(4));
    await expect(get('On')).rejects.toBe(api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    expect(log.warn).toHaveBeenCalledTimes(1);

    mockup.status = 200;
    await vi.advanceTimersByTimeAsync(10000);
    await vi.waitFor(() => expect(log.info).toHaveBeenCalledWith('The SmartControl is reachable again'));
    expect(await get('On')).toBe(true);
  });

  it('stops on shutdown', async () => {
    await start();
    homebridge.emit('shutdown');
    await vi.advanceTimersByTimeAsync(60000);
    expect(mockup.requests).toHaveLength(1);
  });

  it('can be turned off', async () => {
    create({ pollInterval: 0 }, log, homebridge);
    homebridge.emit('didFinishLaunching');
    await vi.advanceTimersByTimeAsync(60000);
    expect(mockup.requests).toEqual([]);
    expect(await get('On')).toBe(true);
    expect(mockup.requests).toHaveLength(1);
  });

  it.each([[2, 'too short'], [5, 'too short'], ['x', 'Invalid poll interval'], [-1, 'Invalid poll interval']])(
    'warns about %j', (pollInterval, message) => {
      create({ pollInterval }, log, homebridge);
      expect(log.warn).toHaveBeenCalledWith(expect.stringContaining(message));
    });
});
