# Efergy for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com) that brings the **Efergy**
energy monitors (Engage Hub, Elite, e2 with an Engage hub) into Gladys, through the **Efergy Engage cloud
API**: live power, energy and cost of the day, week and month, forecast of the month, monthly budget and
hub status. Read only.

> **Developed without the hardware: feedback welcome.** The integration is built and tested against the real
> answers of the Engage API published by the `pyefergy` library, not against an Efergy hub or an Engage
> account. Please report what works and what does not in the
> [issues](https://github.com/guim31/gladys-efergy/issues).
>
> This project is **not affiliated with Efergy**. Efergy and Engage are trademarks of their owner.

## Features

- One Gladys device for the household of the Engage account: live power, energy and cost of the day, of
  the week and of the month, forecast of the month (energy and cost), monthly budget, hub online and time
  of the last reading.
- The power of each sensor when the hub has several (consumption clamps, generation channel).
- Dashboard widget **Efergy**: live power, energy and costs, month forecast, budget gauge, hub status
  (each block can be hidden).
- Scene triggers: **power above a threshold** (once per crossing, with hysteresis) and **hub offline**.
- Scene action **energy report**: the totals and a ready-made sentence for a message.
- Names, messages and documentation in English, French, German and Spanish.

The user documentation is in [`docs/`](docs/en.md) ([fr](docs/fr.md), [de](docs/de.md),
[es](docs/es.md)).

## Requirements

- Gladys Assistant 5.1.0 or later.
- An Efergy hub connected to Efergy Engage, and an **application token** of the Engage account (Engage web
  portal → Settings → App tokens).

## Installation

In Gladys: **Integrations → Install from GitHub**, with `https://github.com/guim31/gladys-efergy`. Then
paste the token in the configuration, click **Test the connection**, and add the **Efergy** device in the
**Discover** tab.

## How it works

The container calls `https://engage.efergy.com/mobile_proxy/` with the token and the offset of the Gladys
timezone: `getStatus` and `getCurrentValuesSummary` for the household and its sensors (at start and every
6 hours), `getInstant` at the refresh interval (30 s to 5 min, 1 min by default), and `getEnergy`,
`getCost` (day, week, month), `getForecast` and `getBudget` every 10 minutes. It polls by itself (Gladys
5.2.x does not poll a device created without `should_poll`); the core's `onPoll` is a fallback that never
reads twice in an interval. Only the changed states are published, the unchanged ones every 6 hours.

Engage puts its errors in the body of an HTTP 200: `bad token` stops every call until the configuration
changes, the daily call limit (error 404) pauses one hour (doubling up to 6 hours), an HTTP 429 pauses for
its `Retry-After`, and `Method call failed` means the cloud cannot reach the hub: the hub is then offline.

## Limits

- Cloud only, read only. The budget and the tariff are set in Engage.
- The shape of the month forecast (`getForecast?period=month`) is modelled on `getEstCombined`: pyefergy
  only records the day forecast.
- Gas, temperature and the other non-power channels are not read.
- Developed without the hardware, and the Efergy cloud refused connections from the development machine
  when it was written (December 2026): tested against a faithful fake server only.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
```

The tests run against the fake Gladys of the SDK (`@gladysassistant/integration-sdk/testing`) and a fake
Engage cloud serving the recorded answers of pyefergy (`test/fixtures/efergy`), bad token, daily limit,
HTTP 429, hub unreachable and network failures included; they never touch the network.
`test/gladys-rules.test.js` checks the device against the feature table of the Gladys core.

Releases are made by the **Release** workflow (Actions → Release), which bumps the versions, rolls
[`CHANGELOG.md`](CHANGELOG.md), tags and builds the multi-arch image to `ghcr.io/guim31/gladys-efergy`.

> Prefer the terminal? A hand-pushed `vX.Y.Z` tag triggers the same build and GitHub Release, but does not
> touch the files: bump `version` in `package.json` and in `gladys-assistant-integration.json` (with the
> `docker_image` tag) and commit it **before** tagging.

## Credits

- [`tkdrob/pyefergy`](https://github.com/tkdrob/pyefergy) (MIT, © Robert Hillis): the endpoints, the error
  mapping and the recorded API answers used as test fixtures.
- The Home Assistant [`efergy` integration](https://www.home-assistant.io/integrations/efergy/)
  (Apache-2.0): the sensors and the refresh pace.
- The cover shows the Efergy logo from the [Home Assistant brands](https://github.com/home-assistant/brands)
  repository; it belongs to Efergy.
- Built from the official
  [Gladys JavaScript integration template](https://github.com/GladysAssistant/integration-template-js).

## License

[Apache-2.0](LICENSE)
