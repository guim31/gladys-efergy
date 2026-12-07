# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

### Added

- One Gladys device for the household of an Efergy Engage account (Engage Hub,
  Elite, e2), read through the Engage cloud API with an application token.
- Live power of the household, and of each sensor when the hub has several
  (consumption clamps, generation channel).
- Energy and cost of the day, of the week and of the month, forecast of the
  month (energy and cost) and monthly budget, refreshed every 10 minutes; the
  currency shown is a setting (euro, pound sterling, dollar).
- "Hub online" and "Last reading" features.
- Dashboard widget "Efergy": live power, energy and costs, month forecast,
  budget gauge and hub status, each block can be hidden.
- Scene triggers "Efergy: power above a threshold" (once per crossing, armed
  again 10 % below) and "Efergy: hub offline".
- Scene action "Efergy: energy report": the totals and a ready-made sentence.
- "Test the connection" button in the configuration.
- Refresh interval from 30 seconds to 5 minutes (1 minute by default); pause
  on HTTP 429 and on the daily call limit of the token, no retry on a refused
  token.
- Names, messages and documentation in English, French, German and Spanish.
