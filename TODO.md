# TODO

Ideas for the next versions. None of them is urgent, 1.3.0 runs stable.

## 1.4.0 (no breaking changes)

- [x] **Poll the state in the background**
  - Answer requests of the Home app immediately from the cached state, so a weak Wi-Fi does not cause "No Response".
  - Changes made on the SmartControl itself or through a second accessory appear without opening the Home app again.
  - Make the interval configurable and stop polling while a change is sent.
- [x] **Update the tools**
  - TypeScript 6 and ESLint 10 (flat config, `typescript-eslint`, `@stylistic/eslint-plugin`).
  - Homebridge 2 as development dependency.
  - `npm audit` reports no vulnerabilities anymore.
- [x] **Raise the minimum versions** (moved from 2.0.0)
  - Node.js 22 or newer and Homebridge 1.8 or newer, as tested in CI.
- [ ] **TypeScript 7**
  - Wait until `typescript-eslint` supports it (currently up to TypeScript 6.0).

## 2.0.0 (breaking changes)

- [ ] **Dynamic platform instead of an accessory**
  - Recommended by Homebridge: several lamps in one plugin entry, cached accessories, optional child bridge.
  - The configuration changes and the accessories are created again in HomeKit (rooms, scenes and automations have to be set up again).
  - Provide a migration guide and publish a beta first.
- [ ] **Consider `fetch` instead of the HTTP module**
  - Possible since 1.4.0 (Node.js 22).
  - Only worth it if it makes the code simpler; the HTTP module works fine.
- [ ] **ESM instead of CommonJS**
  - Modern module format, prepared for Homebridge 2.
