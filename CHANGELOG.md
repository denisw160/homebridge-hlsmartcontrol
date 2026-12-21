# Changelog

## 1.4.0 (unreleased)

### Added

- The state is queried in the background, every 10 seconds by default (option `pollInterval`, `0` turns it off).
  The Home app gets its answer immediately, so a weak Wi-Fi signal no longer causes "No Response", and changes made by
  the schedule, on the SmartControl or with a second accessory appear without opening the Home app again.

### Changed

- Requires Node.js 22 or later and Homebridge 1.8 or later, the versions that are tested automatically.
  Older versions of Node.js no longer receive updates.

### Internal

- Updated the development tools: TypeScript 6, ESLint 10 with flat config, `typescript-eslint` 8 and
  `@stylistic/eslint-plugin`, Homebridge 2 as development dependency
- Removed `ts-node` and `rimraf`, which are no longer needed
- `npm audit` reports no vulnerabilities anymore

## 1.3.1 (2026-12-20)

### Security

- Removed axios: the plugin now uses the HTTP module of Node.js and has no runtime dependencies anymore,
  so the known vulnerabilities of axios and its dependencies no longer affect the plugin

### Internal

- Updated the development dependencies without breaking changes
- Security policy and grouped Dependabot updates for npm and GitHub Actions

## 1.3.0 (2026-12-20)

### Added

- Option `duration` to choose how long a change lasts
  ([#26](https://github.com/denisw160/homebridge-hlsmartcontrol/issues/26))
- Option `scheduleSwitch` to add a switch which returns to the schedule of the SmartControl
  ([#26](https://github.com/denisw160/homebridge-hlsmartcontrol/issues/26))

### Fixed

- The lamp no longer turns off if only the hue is changed after a restart of Homebridge
- Colors stay pure at full brightness instead of turning white
- Simultaneous changes of color and brightness are sent as one change, without wrong colors in between
- An unreadable response of the SmartControl is reported as an error instead of "off"
- A change which is ignored by the SmartControl is reported as an error
- A missing `host` is explained in the log instead of causing timeouts

### Changed

- If only a color is chosen while the lamp is off, the lamp stays off and remembers the color
- The white LEDs are included in the displayed color and brightness
- Tested with Homebridge 1.8 and 2
- Extended documentation and descriptions in the settings

### Internal

- Automatic tests, new mockup, test with a real lamp and publishing with npm trusted publishing

## 1.2.3 (2022-11-04)

- Fix problems with versions

## 1.2.2 (2022-10-25)

- Set compatibility to Node.js 16 or later

## 1.2.1 (2022-10-25)

- Add option `serial`

## 1.2.0 (2022-05-24)

- Add option `color` to choose the color of the lamp
  ([#9](https://github.com/denisw160/homebridge-hlsmartcontrol/issues/9))

## 1.1.2 (2022-05-24)

- Update the build process

## 1.1.1 (2022-05-24)

- Maintenance release with updated versions

## 1.1.0 (2021-05-08)

- Support firmware v2.1.0 of the SmartControl, the state is now queried with `statusvars.js`
- Update to the latest version of Homebridge

## 1.0.0 (2020-06-03)

- First release
