# Efergy Engage fixtures

Recorded answers of the Efergy Engage API (`https://engage.efergy.com/mobile_proxy/`), taken from
the tests of [pyefergy](https://github.com/tkdrob/pyefergy) (MIT License, Copyright (c)
2021-2024 Robert Hillis), the library behind the Home Assistant `efergy` integration. The
household id (`hid`) and the MAC addresses there are already placeholders.

| File                      | Endpoint                              |
| ------------------------- | ------------------------------------- |
| `status.json`             | `getStatus`                           |
| `current_values.json`     | `getCurrentValuesSummary`, 3 sensors  |
| `instant.json`            | `getInstant`                          |
| `daily_energy.json`       | `getEnergy?period=day`                |
| `daily_cost.json`         | `getCost?period=day` (in GBP)         |
| `budget.json`             | `getBudget`                           |
| `estimatedcombined.json`  | `getEstCombined`                      |
| `error400.json`           | invalid parameter                     |
| `error403.json`           | `bad token`                           |
| `error404.json`           | daily call limit of the token reached |
| `error500.json`           | the cloud cannot reach the hub        |
| `method_call_failed.json` | the cloud cannot reach the hub        |

`forecast_month.json` (`getForecast?period=month`) is **modelled**, not recorded: pyefergy only
records `getForecast?period=day` (`{ "day_kwh": { "estimate": 11.75 } }`); the month shape is
the one of `getEstCombined` (`month_kwh`, `month_tariff`), with an `estimate` in both.
