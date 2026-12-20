/**
 * Check the HTTP interface with a real SmartControl: npm run test:lamp -- <host> [port]
 * The light changes for a few seconds. Profiles and the weekly schedule are not changed.
 */
const { SmartControlClient } = require('../../dist/smartcontrol');

const [host, port = '80'] = process.argv.slice(2);
if (!host) {
  console.error('Usage: npm run test:lamp -- <host> [port]');
  process.exit(1);
}

const log = { info: console.log, debug: () => undefined };
const client = new SmartControlClient(log, { host, port: Number(port), timeout: 3000, debug: false, duration: 1 });
const wait = (mills) => new Promise((resolve) => setTimeout(resolve, mills));
const format = ({ channels: c, manual }) => `[${c.white},${c.blue},${c.green},${c.red}] ${manual ? 'manual' : 'schedule'}`;

async function step(name, run) {
  try {
    await run();
    console.log(`ok      ${name}: ${format(await client.getState())}`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`FAILED  ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function restore() {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await client.resumeSchedule();
      console.log(`Schedule restored: ${format(await client.getState())}`);
      return;
    } catch (error) {
      await wait(1000);
    }
  }
  process.exitCode = 1;
  console.error('Unable to restore the schedule. The lamp returns to it by itself after one minute.');
}

async function main() {
  const before = await client.getState();
  console.log(`Current state: ${format(before)}`);
  if (before.manual) {
    console.error('The lamp is in manual mode. Return to the schedule first, the test would end the manual mode.');
    process.exitCode = 1;
    return;
  }

  process.once('SIGINT', () => restore().finally(() => process.exit(1)));
  try {
    await step('ignores colors without manual mode', async () => {
      await fetch(`http://${host}:${port}/color`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'action=1&ch1=0&ch2=0&ch3=0&ch4=1',
        signal: AbortSignal.timeout(3000),
      });
      assert(!(await client.getState()).manual, 'manual mode is active');
    });
    for (const [name, white, blue, green, red] of [
      ['red', 0, 0, 0, 50], ['green', 0, 0, 50, 0], ['blue', 0, 50, 0, 0], ['white', 50, 0, 0, 0], ['mixed', 1, 22, 33, 44],
    ]) {
      await step(name, async () => {
        const channels = { white, blue, green, red };
        await client.setChannels(channels);
        await wait(1000);
        const state = await client.getState();
        assert(state.manual && JSON.stringify(state.channels) === JSON.stringify(channels), `lamp shows ${format(state)}`);
      });
    }
  } finally {
    await restore();
  }
}

main().catch((error) => {
  console.error(`Unable to reach the SmartControl: ${error.message}`);
  process.exitCode = 1;
});
