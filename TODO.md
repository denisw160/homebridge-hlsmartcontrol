# TODO

Ideas for the next versions. None of them is urgent, 1.3.0 runs stable.

## 1.4.0 (no breaking changes)

- [ ] **Poll the state in the background**
  - Answer requests of the Home app immediately from the cached state, so a weak Wi-Fi does not cause "No Response".
  - Changes made on the SmartControl itself or through a second accessory appear without opening the Home app again.
  - Make the interval configurable and stop polling while a change is sent.
- [ ] **Update the tools**
  - TypeScript 5 and ESLint 9 or newer (flat config, `typescript-eslint`).
  - Homebridge 2 as development dependency.
  - Afterwards the build can read the types of Homebridge 2, and `npm audit` reports no vulnerabilities anymore
    (all remaining ones are in these development tools).

## 2.0.0 (breaking changes)

- [ ] **Dynamic platform instead of an accessory**
  - Recommended by Homebridge: several lamps in one plugin entry, cached accessories, optional child bridge.
  - The configuration changes and the accessories are created again in HomeKit (rooms, scenes and automations have to be set up again).
  - Provide a migration guide and publish a beta first.
- [ ] **Raise the minimum versions**
  - Node.js 22 or newer and Homebridge 1.8 or newer, as tested in CI.
  - Update `engines` in `package.json` and the README.
- [ ] **Consider `fetch` instead of the HTTP module**
  - Needs Node.js 18 or newer, so only together with the new minimum versions.
  - Only worth it if it makes the code simpler; the HTTP module works fine.
- [ ] **ESM instead of CommonJS**
  - Modern module format, prepared for Homebridge 2.
  - Only after raising the minimum versions.
