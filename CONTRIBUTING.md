# Development

The plugin is written in TypeScript. It started as a fork of the
[Homebridge example accessory](https://github.com/homebridge/homebridge-examples/tree/master/accessory-example-typescript).

## Setup

You need Node.js 22.13 or later for development.

    npm ci
    npm run build

| Command              | Description                                                |
|----------------------|------------------------------------------------------------|
| `npm run build`      | Compile the TypeScript files to `dist`                     |
| `npm run lint`       | Check the code style                                       |
| `npm test`           | Run all tests once                                         |
| `npm run test:watch` | Run the tests again after every change                     |
| `npm run test:lamp`  | Check the interface with a real lamp, see [below](#test-with-a-real-lamp) |
| `npm run mockup`     | Start a simulated SmartControl on port 8888                |
| `npm run link`       | Make the plugin available for your local Homebridge        |
| `npm run homebridge` | Start Homebridge                                           |
| `npm run watch`      | Start Homebridge and restart it after every change in `src` |

## Structure

| File                                                         | Description                                                    |
|--------------------------------------------------------------|----------------------------------------------------------------|
| [src/accessory.ts](src/accessory.ts)                         | Homebridge accessory: state, cache and collecting of changes   |
| [src/smartcontrol.ts](src/smartcontrol.ts)                   | HTTP client, see [interface](docs/smartcontrol-api.md)         |
| [src/color.ts](src/color.ts)                                 | Conversion between HomeKit colors (HSV) and the LED channels   |
| [config.schema.json](config.schema.json)                     | Settings form in the Homebridge UI                             |
| [test/smartcontrol/mockup.js](test/smartcontrol/mockup.js)   | Simulated SmartControl for the tests and for trying out        |

Some details of the accessory:

- HomeKit sends on, hue, saturation and brightness separately. The plugin collects them for 50 ms and sends one change.
- Requests to the SmartControl never overlap.
- After a change the plugin checks that the lamp has applied it, because the SmartControl confirms ignored changes too.
- The state is queried in the background (`pollInterval`, default 60 seconds) after Homebridge emits
  `didFinishLaunching`, and the polling stops on `shutdown`. The next query starts after the previous one finished. While
  HomeKit sends a change, the query is skipped.
- With polling, requests of the Home app are answered from the cached state. Without a successful query for three
  intervals they fail with "No Response".
- Without polling the state is cached for 5 seconds. After a change it is queried again.

## Tests

`npm test` uses the mockup and the real API of the installed Homebridge, a lamp is not required. To test with another
version of Homebridge:

    npm install --no-save homebridge@1.8
    npm test

The GitHub workflow `build.yml` runs the tests with Node.js 22, 24 and 26 and with Homebridge 1.8 and 2.

### Test with a real lamp

This checks that the SmartControl still behaves as described in the [interface](docs/smartcontrol-api.md), for example
after a firmware update:

    npm run test:lamp -- 192.168.1.50

The light changes for about ten seconds and returns to the schedule afterwards. Profiles and the weekly schedule are not
changed. Close the web page of the SmartControl before. The test never runs automatically.

## Try it out in Homebridge

1. Copy [test/homebridge/config.json](test/homebridge/config.json) to `~/.homebridge/config.json`. Be careful not to
   overwrite an existing configuration.
2. Start the mockup with `npm run mockup`.
3. Run `npm run link` once and then `npm run watch` in a second terminal. Stop other instances of Homebridge before.

The command for `npm run watch` can be changed in [nodemon.json](nodemon.json). `npm run unlink` removes the link again.

## Release

1. Add the changes to the [changelog](CHANGELOG.md).
2. Set the version with `npm version --no-git-tag-version <version>`, then commit and push.
3. Create a GitHub release with the version as tag, for example `1.3.0`.

The workflow `publish.yml` checks that the tag matches the version, runs the tests and publishes the package to npm.
Versions like `1.4.0-beta.1` are published with the npm tag `beta`, all others with `latest`.

This requires a [trusted publisher](https://docs.npmjs.com/trusted-publishers) in the settings of the package on npmjs.com:
repository `denisw160/homebridge-hlsmartcontrol`, workflow `publish.yml`. A token is not needed.
