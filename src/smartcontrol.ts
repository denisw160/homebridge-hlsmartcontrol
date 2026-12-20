import axios from 'axios';
import type { Logging } from 'homebridge';
import { Channels } from './color';

export interface SmartControlOptions {
  host: string;
  port: number;
  timeout: number;
  debug: boolean;
}

/**
 * Extract the LED channels from the status variables of the SmartControl, for example
 *   lang=0;lamp='4Ch';profNum=4;profile='Dunkler';tsimtime=817;tsimact=0;csimact=1;
 *   brightness=[100,100,100,100];times=[0,900,930,1275,1290,1320,1439];CH1=[0,0,100,100,30,0,0];
 * The order of the values is white, blue, green, red.
 * @throws Error if the response contains no valid brightness
 */
export function parseStatusVars(data: unknown): Channels {
  const match = typeof data === 'string' ? /(?:^|;)\s*brightness\s*=\s*\[([^\]]*)\]/.exec(data) : null;
  if (!match) {
    throw new Error('Response contains no brightness');
  }
  const values = match[1].split(',').map((value) => value.trim() === '' ? NaN : Number(value));
  if (values.some((value) => !Number.isFinite(value))) {
    throw new Error('Response contains an invalid brightness: ' + match[0]);
  }
  const [white, blue = 0, green = 0, red = 0] = values;
  return { white, blue, green, red };
}

/**
 * HTTP client for the Juwel HeliaLux SmartControl.
 */
export class SmartControlClient {

  constructor(private readonly log: Logging, private readonly options: SmartControlOptions) {
  }

  /**
   * Query the current values of the LED channels.
   */
  async getChannels(): Promise<Channels> {
    return parseStatusVars(await this.request('GET', '/statusvars.js'));
  }

  /**
   * Switch the SmartControl to manual mode (for 1h) and set the LED channels.
   */
  async setChannels(channels: Channels): Promise<void> {
    await this.request('POST', '/stat', 'action=14&cswi=true&ctime=01:00');
    await this.request('POST', '/color',
      `action=1&ch1=${channels.white}&ch2=${channels.blue}&ch3=${channels.green}&ch4=${channels.red}`);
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
