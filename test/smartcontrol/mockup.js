const http = require('http');

/**
 * Mockup of the Juwel HeliaLux SmartControl.
 * Start it with "npm run mockup" or use it in the tests.
 */
class SmartControlMockup {

  constructor() {
    this.manual = false;
    this.duration = '01:00';
    this.channels = [0, 0, 0, 0]; // white, blue, green, red
    this.scheduled = [0, 0, 0, 0]; // channels shown after the end of the manual mode
    this.requests = []; // received requests, e.g. 'POST /color action=1&ch1=0...'
    this.statusVars = undefined; // overrides the response of /statusvars.js
    this.status = 200; // set to e.g. 500 to simulate errors
    this.ignoreChanges = false; // confirm changes without applying them, like the real device sometimes does
    this.delay = 0; // delay of the responses in ms
    this.server = http.createServer((request, response) => this.handleRequest(request, response));
  }

  /**
   * Start the server.
   * @param port Port, 0 for any free port
   * @returns Promise with the used port
   */
  start(port = 0) {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, '127.0.0.1', () => resolve(this.server.address().port));
    });
  }

  stop() {
    return new Promise((resolve) => {
      this.server.close(resolve);
      this.server.closeAllConnections();
    });
  }

  handleRequest(request, response) {
    let body = '';
    request.on('data', (data) => body += data);
    request.on('end', () => {
      this.requests.push(`${request.method} ${request.url} ${body}`.trim());
      const [status, type, content] = this.status === 200
        ? this.createResponse(request.method, request.url, new URLSearchParams(body))
        : [this.status, 'text/html', 'Error'];
      setTimeout(() => {
        response.writeHead(status, { 'Content-Type': type });
        response.end(content);
      }, this.delay);
    });
  }

  createResponse(method, url, data) {
    const color = { 'no': 4, 'ch': this.channels };

    if (method === 'GET' && url === '/statusvars.js') {
      return [200, 'application/javascript', this.statusVars ?? 'lang=0;lamp=\'4Ch\';profNum=4;profile=\'Test\';'
        + `tsimtime=817;tsimact=0;csimact=${this.manual ? 1 : 0};brightness=[${this.channels}];times=[0,900,1439];`];
    }

    if (method === 'POST' && this.ignoreChanges) {
      return [200, 'application/json', JSON.stringify({ 'A': { 'action': data.get('action') }, 'C': color })];
    }

    if (method === 'POST' && url === '/stat' && ['10', '14'].includes(data.get('action'))) {
      if (data.get('action') === '14') {
        if (this.manual && data.get('cswi') !== 'true') {
          this.channels = this.scheduled;
        }
        this.manual = data.get('cswi') === 'true';
        this.duration = data.get('ctime');
      } else if (this.manual) {
        // Like the real device: the query sets the channels in manual mode, missing values are 0
        this.channels = ['ch1', 'ch2', 'ch3', 'ch4'].map((name) => Number(data.get(name)));
      }
      const cswi = this.manual ? 'true' : '';
      return [200, 'application/json', JSON.stringify({
        'A': { 'action': data.get('action') },
        'S': { 'dtime': '850', 'stime': 850, 'cINT': 0, 'cMOT': 0, 'tswi': '', cswi, 'ttime': '01:00', 'ctime': this.duration },
        'C': color,
      })];
    }

    if (method === 'POST' && url === '/color' && data.get('action') === '1') {
      // The colors can only be changed in manual mode
      if (this.manual) {
        this.channels = ['ch1', 'ch2', 'ch3', 'ch4'].map((name) => Number(data.get(name)));
      }
      return [200, 'application/json', JSON.stringify({
        'A': { 'action': '01' },
        'C': { 'no': 4, 'ch': this.channels },
      })];
    }

    return [405, 'text/html', 'Invalid request'];
  }

}

module.exports = { SmartControlMockup };

if (require.main === module) {
  const mockup = new SmartControlMockup();
  mockup.server.on('request', (request, response) => {
    response.on('finish', () => console.log(`${mockup.requests.at(-1)} => ${response.statusCode} [${mockup.channels}]`));
  });
  mockup.start(Number(process.env.PORT) || 8888)
    .then((port) => console.log(`SmartControl Mockup listening on ${port}...`));
}
