import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseStatusVars, SmartControlClient } from '../src/smartcontrol';
import { SmartControlMockup } from './smartcontrol/mockup';
import { createLog } from './helper';

describe('parseStatusVars', () => {
  it('reads the channels', () => {
    const data = 'lang=0;lamp=\'4Ch\';csimact=1;brightness=[10,20,30,40];times=[0,900];CH1=[0,0];';
    expect(parseStatusVars(data)).toEqual({ channels: { white: 10, blue: 20, green: 30, red: 40 }, manual: true });
  });

  it('accepts line breaks and missing channels', () => {
    expect(parseStatusVars('lang=0;\nbrightness=[10, 20];')).toEqual({
      channels: { white: 10, blue: 20, green: 0, red: 0 }, manual: false,
    });
  });

  it.each(['', 'lang=0;', 'brightness=[];', 'brightness=[1,x,3,4];', '<html></html>', {}, null])('rejects %j', (data) => {
    expect(() => parseStatusVars(data)).toThrow('brightness');
  });
});

describe('SmartControlClient', () => {
  let mockup: SmartControlMockup;
  let client: SmartControlClient;

  beforeEach(async () => {
    mockup = new SmartControlMockup();
    const port = await mockup.start();
    client = new SmartControlClient(createLog(), { host: '127.0.0.1', port, timeout: 200, debug: true, duration: 95 });
  });

  afterEach(() => mockup.stop());

  it('activates the manual mode before it sets the channels', async () => {
    await client.setChannels({ white: 1, blue: 2, green: 3, red: 4 });
    expect(mockup.requests).toEqual([
      'POST /stat action=14&cswi=true&ctime=01:35',
      'POST /color action=1&ch1=1&ch2=2&ch3=3&ch4=4',
    ]);
    expect(await client.getState()).toEqual({ channels: { white: 1, blue: 2, green: 3, red: 4 }, manual: true });
  });

  it('returns to the schedule', async () => {
    mockup.scheduled = [5, 6, 7, 8];
    await client.setChannels({ white: 1, blue: 2, green: 3, red: 4 });
    await client.resumeSchedule();
    expect(mockup.requests.at(-1)).toBe('POST /stat action=14&cswi=false&ctime=01:35');
    expect(await client.getState()).toEqual({ channels: { white: 5, blue: 6, green: 7, red: 8 }, manual: false });
  });

  it('fails on HTTP errors', async () => {
    mockup.status = 500;
    await expect(client.getState()).rejects.toThrow('500');
  });

  it('fails on timeouts', async () => {
    mockup.delay = 1000;
    await expect(client.getState()).rejects.toThrow('timeout');
  });
});
