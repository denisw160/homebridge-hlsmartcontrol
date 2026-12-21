# Homebridge Plugin for Juwel HeliaLux SmartControl

[![Version][version-image]][version-url]
[![Downloads][downloads-image]][downloads-url]
[![License][license-image]][license-url]
[![Build][build-image]][build-url]

Control the aquarium lamp [Juwel HeliaLux](https://www.juwel-aquarium.de/) with the Apple Home app and Siri.
The plugin connects the **HeliaLux SmartControl** to [Homebridge](https://homebridge.io) over your local network.

- Turn the lamp on and off, or show its current state
- Optional: choose color and brightness
- Optional: a switch to return to the schedule of the SmartControl
- Works locally, without a cloud

This is a private project and not an official product of Juwel.

## Requirements

- Juwel HeliaLux SmartControl in the same network as Homebridge (developed with firmware v2.1.0)
- Homebridge 1.8 or later, including 2.x
- Node.js 22 or later (automatically tested with 22, 24 and 26)

A fixed IP address for the SmartControl is recommended. You can usually assign it in your router.

## Installation

Search for `homebridge-hlsmartcontrol` on the plugins page of the Homebridge UI and install it. Or use the command line:

    npm install -g homebridge-hlsmartcontrol

## Configuration

You can fill in all options in the settings of the plugin in the Homebridge UI. If you edit the `config.json` yourself,
this is enough for a simple switch:

```json
{
  "accessories": [
    {
      "accessory": "HLSmartControl",
      "name": "Aquarium",
      "host": "192.168.1.50"
    }
  ]
}
```

Restart Homebridge after changing the configuration.

### Options

| Option      | Type    | Default  | Description                                                                |
|-------------|---------|----------|----------------------------------------------------------------------------|
| `accessory` | string  | required | Always `HLSmartControl`                                                    |
| `name`      | string  | required | Name of the lamp in the Home app                                           |
| `host`      | string  | required | IP address or hostname of the SmartControl, without `http://`              |
| `port`      | number  | `80`     | Port of the SmartControl                                                   |
| `color`     | boolean | `false`  | `false`: simple switch, `true`: light with color and brightness            |
| `scheduleSwitch` | boolean | `false` | Adds a second switch to return to the schedule, see [below](#return-to-the-schedule) |
| `duration`  | number  | `60`     | Duration of a change in minutes (1 to 1439), can end up to one minute early |
| `pollInterval` | number | `60`  | Query the lamp in the background every this many seconds (at least 10), `0` turns it off |
| `timeout`   | number  | `1000`   | Maximum time in milliseconds to wait for each response of the SmartControl |
| `serial`    | string  |          | Serial number shown in the Home app, only for information                  |
| `debug`     | boolean | `false`  | Write all requests and responses to the Homebridge log                     |

## How it works

| Action in the Home app                          | Result                                                            |
|-------------------------------------------------|-------------------------------------------------------------------|
| Turn on                                         | All LEDs are set to 100 %, including white                        |
| Turn off                                        | All LEDs are set to 0 %                                           |
| Choose a color or brightness (`color: true`)    | Only the colored LEDs are used, the white LEDs are turned off     |
| Choose only a color while the lamp is off       | The lamp stays off, the color is used for the next brightness     |

**Every change lasts for one hour**, or as long as configured with `duration`. The plugin switches the SmartControl to its
manual mode for this time. After that the lamp returns to the profile which is programmed in the SmartControl. This also
applies to turning off: the lamp can turn on again after this time.

The lamp is shown as on if at least one LED is on, no matter if by HomeKit or by the programmed profile.

The plugin queries the state in the background every 60 seconds, or as configured with `pollInterval`. The Home app gets
its answer immediately, even with a weak Wi-Fi signal, and shows changes made by the schedule, on the web page of the
SmartControl or with a second accessory without being opened again. A single failed query is ignored; the lamp is shown
as not responding only if no query succeeded for three intervals. With `"pollInterval": 0` the state is queried only
when the Home app asks for it, at most every 5 seconds.

### Return to the schedule

With `"scheduleSwitch": true` the lamp gets a second switch. Its name is the name of the lamp followed by `Schedule`.

- **On:** The lamp follows the schedule of the SmartControl. Turn it on to end a manual change before its time is up.
- **Off:** The light was changed manually. If you turn the switch off yourself, the current light is kept for the
  configured duration.

The switch changes by itself when you control the lamp. In a scene it wins over the other settings of the lamp if it is
turned on.

### Full light and colors at the same time

Colors do not use the white LEDs, so the light is less bright. If you want a color light and a separate switch for full
light (for example for the water change), add the accessory twice with different names:

```json
{
  "accessories": [
    {
      "accessory": "HLSmartControl",
      "name": "Aquarium",
      "host": "192.168.1.50",
      "color": true
    },
    {
      "accessory": "HLSmartControl",
      "name": "Aquarium full light",
      "host": "192.168.1.50"
    }
  ]
}
```

Both control the same lamp, but they do not know about each other. It can take a moment until the Home app shows a change
of the other one.

## Troubleshooting

**The lamp does not respond in the Home app**

1. Open `http://<host>/statusvars.js` in a browser. The answer must contain `brightness=[...]`. If not, check the IP
   address and the Wi-Fi connection of the SmartControl.
2. If the log shows `timeout of 1000ms exceeded`, increase `timeout`, for example to `2000`. A common reason is a weak
   Wi-Fi signal, because the SmartControl is often placed inside the cabinet.
3. If the log shows `Unable to query the light` only from time to time, the background query failed once and the next
   one succeeded. The Home app still shows the last state, you do not need to change anything.
4. Set `debug` to `true`, restart Homebridge and look at the requests in the log.

**The log shows `The SmartControl did not apply the change`**

The SmartControl confirmed the change, but the light is different. Usually the web page of the SmartControl is open at the
same time, see [Conflicts with the web page](docs/smartcontrol-api.md#conflicts-with-the-web-page).

**The lamp changes back by itself**

This is the manual mode, which ends after one hour or the configured `duration`. See [How it works](#how-it-works).

**The light turns off or changes its color while the web page of the SmartControl is open**

The status page sends its own values to the lamp every second and overwrites the color from HomeKit. Close the page while
you control the lamp with HomeKit. See [Conflicts with the web page](docs/smartcontrol-api.md#conflicts-with-the-web-page).

**The color is gone after turning off and on**

Turning on always sets full light. Choose the color again or use a scene in the Home app.

Still a problem? Please [open an issue](https://github.com/denisw160/homebridge-hlsmartcontrol/issues) with the version of
the plugin, Homebridge and the SmartControl firmware and the log with `debug` enabled.

## More documentation

- [Changelog](CHANGELOG.md)
- [Development, tests and release](CONTRIBUTING.md)
- [HTTP interface of the SmartControl](docs/smartcontrol-api.md)

## License

[ISC](LICENSE)

<!-- Version -->

[version-image]: https://img.shields.io/npm/v/homebridge-hlsmartcontrol.svg?style=flat
[version-url]: https://www.npmjs.com/package/homebridge-hlsmartcontrol

<!-- Downloads -->

[downloads-image]: https://img.shields.io/npm/dm/homebridge-hlsmartcontrol.svg?style=flat
[downloads-url]: https://npmcharts.com/compare/homebridge-hlsmartcontrol?minimal=true

<!-- License -->

[license-image]: https://img.shields.io/badge/license-ISC-blue.svg?style=flat
[license-url]: LICENSE

<!-- Build -->

[build-image]: https://github.com/denisw160/homebridge-hlsmartcontrol/workflows/Build%20and%20Lint/badge.svg
[build-url]: https://github.com/denisw160/homebridge-hlsmartcontrol
