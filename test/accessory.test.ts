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

function create(config = {}): AccessoryPlugin {
  const accessory = new Accessory(createLog(), { name: 'Lamp', serial: 'S1', host: '127.0.0.1', port, timeout: 200, ...config }, api);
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
