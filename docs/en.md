# Efergy

## Overview

This integration brings the **Efergy** energy monitors (Engage Hub, Elite, e2 with an Engage hub) into
Gladys. It reads the **Efergy Engage cloud API** with an application token of your Engage account, like
the Home Assistant `efergy` integration, and creates one Gladys device for your household:

- the **live power** of the household, and the power of each sensor when the hub has several (a second
  clamp, a generation channel);
- the **energy** and the **cost** of the day, of the week and of the month;
- the **forecast** of the month (energy and cost) and the **monthly budget** set in Engage;
- whether the **hub is online**, and the time of its **last reading**.

It also offers a **dashboard widget**, two **scene triggers** (power above a threshold, hub offline) and a
**scene action** (the energy report, with a ready-made sentence for a message). The integration is **read
only**: it never changes anything on your hub or in your Engage account.

> **Developed without the hardware**: this integration was written from the open-source `pyefergy`
> library and the real API answers published in its tests, without an Efergy hub or an Engage account.
> Feedback welcome on the Gladys forum or in the GitHub issues.
>
> This integration is not affiliated with Efergy.

## Requirements

- Gladys Assistant **5.1.0** or later.
- An Efergy hub connected to **Efergy Engage** (the readings show in the Engage app or web portal).
- An **application token** of the Engage account: in the Engage web portal, open **Settings**, then **App
  tokens**, and add a token.
- Internet access from Gladys: the readings come from the Efergy cloud (`engage.efergy.com`).

## Configuration

1. In Gladys, open **Integrations**, find **Efergy** (or use **Install from GitHub** with
   `https://github.com/guim31/gladys-efergy`) and install it.
2. In the **Configuration** of the integration, enter:
   - **Application token**: the token generated in Engage;
   - **Currency shown**: the currency of the tariff of your Engage account (euro by default). Efergy
     computes the costs itself; Gladys only shows this currency next to them;
   - **Refresh interval of the power**: from 30 seconds to 5 minutes (1 minute by default, see
     [API quotas](#api-quotas));
   - **Language of the names and messages**: the language of the names of the new device and of the
     sentence of the scene action (French by default).
3. Click **Test the connection**: the message gives the number of hubs and power sensors.
4. Open the **Discover** tab and add the **Efergy** device. Nothing is read before it is added.

The token is stored in the Gladys configuration of the integration; it never appears in the logs.

## Device

The household becomes one device, named **Efergy**.

| Feature               | Gladys type               | Unit     | Refreshed        |
| --------------------- | ------------------------- | -------- | ---------------- |
| Power                 | Energy sensor, power      | W        | at the interval  |
| Energy today          | Energy sensor, energy     | kWh      | every 10 minutes |
| Energy this week      | Energy sensor, energy     | kWh      | every 10 minutes |
| Energy this month     | Energy sensor, energy     | kWh      | every 10 minutes |
| Cost today            | Currency                  | currency | every 10 minutes |
| Cost this week        | Currency                  | currency | every 10 minutes |
| Cost this month       | Currency                  | currency | every 10 minutes |
| Month forecast (kWh)  | Energy sensor, energy     | kWh      | every 10 minutes |
| Month forecast (cost) | Currency                  | currency | every 10 minutes |
| Monthly budget        | Currency                  | currency | every 10 minutes |
| Hub online            | Input (1 = online)        |          | at the interval  |
| Last reading          | Text (`2026-12-07 14:32`) |          | at the interval  |
| Sensor `<sid>`        | Energy sensor, power      | W        | at the interval  |
| Generation `<sid>`    | Energy production, power  | W        | at the interval  |

- The day, the week and the month are those of Efergy, in the time zone of Gladys. These totals start
  again from 0 at each new period: they are published as **energy** values, not as an index, so the energy
  tracking of Gladys does not count them twice.
- The costs, the forecast and the budget need a **tariff** and a **budget** set in Engage; without them,
  these features stay empty.
- The **sensor** features only exist when the hub has **several** power sensors: one per sensor, named
  after its Efergy identifier (`sid`). A sensor silent for 10 minutes keeps its last value.
- **Hub online** drops to 0 when the last reading is more than 10 minutes old, or when the Efergy cloud
  cannot reach the hub; the power is then not refreshed.

### Currency

Gladys knows three currency units: euro, pound sterling and dollar (any dollar). The integration logs once
when Efergy computes the costs in another currency than the one configured.

## Widget

**Efergy** widget: in the dashboard, add a widget, pick **Efergy** and choose the household in its settings.
It shows the live power and the energy of the day (they follow each reading), the costs of the day and of
the month, the forecast of the month, the monthly budget as a gauge (green, orange from 80 %, red from
100 %), and whether the hub is online with the time of its last reading. The **Hide** setting removes the
costs, the forecast, the budget or the hub status.

## Scene triggers

In the scene editor, "Integrations" triggers:

- **Efergy: power above a threshold**: choose the household and a level (500 W to 12 kW). The scene starts
  **once** when the power crosses the level upwards, and can start again only after the power dropped 10 %
  below it. Never on the first reading after a start. Variables: the power (W) and the threshold (W). Unlike
  a device trigger "Power above 3000 W", it does not fire again at every reading while the power stays high.
- **Efergy: hub offline**: the scene starts once when the hub stops sending readings (10 minutes without a
  reading, or the cloud cannot reach the hub). Variables: the time of the last reading and the minutes
  without reading.

## Scene action

**Efergy: energy report** (in the "Integrations" actions of the scene editor) reads the totals (a minute
old at most) and gives the next steps of the scene:

| Result                  |
| ----------------------- |
| Energy today (kWh)      |
| Cost today              |
| Energy this month (kWh) |
| Cost this month         |
| Month forecast (cost)   |
| Budget spent (%)        |
| Current power (W)       |
| Summary sentence        |

The sentence reads "Today: 38.21 kWh (£5.27). This month: 402.75 kWh (£58.90). Month forecast: £107.54.
23.6 % of the budget spent." in the language of the configuration. A result Efergy does not give (no
tariff, no budget) is left empty; with no energy at all, the action fails (the scene goes on).

## Scene examples

- **Too much power**: trigger **Efergy: power above a threshold** at 6 kW → send a message "6 kW drawn
  ({{power}} W): the oven and the heat pump at the same time?".
- **Hub silent**: trigger **Efergy: hub offline** → send a message "The Efergy hub has been silent since
  {{last reading}}".
- **Weekly report**: every Sunday at 20:00 → **Efergy: energy report** → send the summary sentence.
- **Budget watch**: every day at 21:00 → **Efergy: energy report** → "Continue only if" the budget spent is
  above 90 → send a message.

## API quotas

Engage counts the calls of a token per day (error "calls per day allowed limit"), without publishing the
limit. The Home Assistant integration reads its sensors every 30 seconds. This integration stays below:

- the live power: one call per refresh interval (1 minute by default, 30 seconds at least), plus one for
  the sensors when the hub has several;
- the energy, costs, forecast and budget: 8 calls every 10 minutes (or at the interval when it is longer);
- the household (hubs and sensors) at start, every 6 hours, and on demand (Discover tab, Test the
  connection); nothing before the device is added;
- after an `HTTP 429`, **no call at all** for the delay asked by Efergy (`Retry-After`), or for a pause
  that doubles at each refusal, up to 30 minutes;
- after the daily limit, a pause of one hour, doubling up to 6 hours;
- after a refused token, no call until the configuration is saved again.

At 1 minute, that is about 2,600 calls a day (4,000 with several sensors). The integration only reads the
data of your own household, with your token, like the Engage app.

## Troubleshooting

- **"Efergy refused the token"**: generate a new token in Engage (Settings, App tokens), paste it, save.
- **"The token reached its daily call limit"**: choose a longer refresh interval; the readings start again
  by themselves after the pause.
- **"The Efergy cloud does not answer"**: the integration retries at each interval; check the internet
  access of Gladys and that Engage works in its app.
- **"Hub online" at 0**: the hub sends nothing to Efergy (power, network cable, transmitter batteries);
  check the Engage app.
- **Costs empty**: set a tariff in Engage. **Budget empty**: set a monthly budget in Engage.

The logs of the integration only show the start, the connection, the problems and their end. Each reading
appears at the debug level (`LOG_LEVEL=debug`).

## Limits

- **Cloud only**: the integration uses the Efergy Engage API; the local radio of the transmitters is not
  read.
- **Read only**: nothing can be controlled from Gladys, the budget and the tariff are set in Engage.
- The month forecast follows the `getForecast` answer of Efergy, whose month shape could not be checked on
  a real account.
- Gas, temperature and other non-power channels are not read.
- **Developed without the hardware**: the values were checked against the published answers of the API
  only, and the Efergy cloud could not be reached while it was written. Feedback welcome.
