// -----------------------------------------------------------------------------
// One Gladys device per Efergy household (the `hid` of the Engage account),
// in the vocabulary of the core:
//   - the live power of the household (energy-sensor/power);
//   - the energy of the day, the week and the month (energy-sensor/energy:
//     never an index nor a daily-consumption, which the core's energy
//     tracking would count again), and their cost (currency/decimal);
//   - the forecast of the month (energy and cost), the monthly budget;
//   - the hub online (input/binary, 1 = online) and the time of the last
//     reading (text/text);
//   - with several sensors (clamps, generation channel): the power of each
//     sensor, keyed by its Efergy sid.
//
// Every external id is built from the hid and the sids, never from a name.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { CURRENCY_UNITS } from './config.js';

export const DEVICE_TYPE = 'household';

// Display bounds (the core never applies min/max to a state).
const MAX_POWER_W = 30_000;
const MAX_ENERGY_KWH = 100_000;
const MAX_COST = 100_000;

export const NAMES = {
  en: {
    power: 'Power',
    energy_day: 'Energy today',
    energy_week: 'Energy this week',
    energy_month: 'Energy this month',
    cost_day: 'Cost today',
    cost_week: 'Cost this week',
    cost_month: 'Cost this month',
    forecast_energy_month: 'Month forecast (kWh)',
    forecast_cost_month: 'Month forecast (cost)',
    budget_month: 'Monthly budget',
    online: 'Hub online',
    last_reading: 'Last reading',
    sensor: 'Sensor',
    generation: 'Generation',
  },
  fr: {
    power: 'Puissance',
    energy_day: 'Énergie du jour',
    energy_week: 'Énergie de la semaine',
    energy_month: 'Énergie du mois',
    cost_day: 'Coût du jour',
    cost_week: 'Coût de la semaine',
    cost_month: 'Coût du mois',
    forecast_energy_month: 'Prévision mois (kWh)',
    forecast_cost_month: 'Prévision mois (coût)',
    budget_month: 'Budget mensuel',
    online: 'Hub en ligne',
    last_reading: 'Dernier relevé',
    sensor: 'Capteur',
    generation: 'Production',
  },
  de: {
    power: 'Leistung',
    energy_day: 'Energie heute',
    energy_week: 'Energie diese Woche',
    energy_month: 'Energie diesen Monat',
    cost_day: 'Kosten heute',
    cost_week: 'Kosten diese Woche',
    cost_month: 'Kosten diesen Monat',
    forecast_energy_month: 'Monatsprognose (kWh)',
    forecast_cost_month: 'Monatsprognose (Kosten)',
    budget_month: 'Monatsbudget',
    online: 'Hub online',
    last_reading: 'Letzte Messung',
    sensor: 'Sensor',
    generation: 'Erzeugung',
  },
  es: {
    power: 'Potencia',
    energy_day: 'Energía de hoy',
    energy_week: 'Energía de la semana',
    energy_month: 'Energía del mes',
    cost_day: 'Coste de hoy',
    cost_week: 'Coste de la semana',
    cost_month: 'Coste del mes',
    forecast_energy_month: 'Previsión mes (kWh)',
    forecast_cost_month: 'Previsión mes (coste)',
    budget_month: 'Presupuesto mensual',
    online: 'Hub en línea',
    last_reading: 'Última lectura',
    sensor: 'Sensor',
    generation: 'Producción',
  },
};

export const SUMMARY_KEYS = [
  'energy_day',
  'energy_week',
  'energy_month',
  'cost_day',
  'cost_week',
  'cost_month',
  'forecast_energy_month',
  'forecast_cost_month',
  'budget_month',
];

const energy = (key) => ({
  key,
  category: CATEGORIES.ENERGY_SENSOR,
  type: TYPES.ENERGY_SENSOR.ENERGY,
  unit: UNITS.KILOWATT_HOUR,
  min: 0,
  max: MAX_ENERGY_KWH,
});

const money = (key, currency) => ({
  key,
  category: CATEGORIES.CURRENCY,
  type: TYPES.CURRENCY.DECIMAL,
  unit: CURRENCY_UNITS[currency],
  min: 0,
  max: MAX_COST,
});

export const sensorKey = (sid) => `sensor_${sid}_power`;

/**
 * The features of the household. Fixed by the configuration (currency) and
 * the sensors of the account, never by a reading.
 * @param {{ sensors: { sid: string, channel: string }[] }} account
 * @param {{ currency: string }} config
 */
export function featureSpecs(account, config) {
  const specs = [
    {
      key: 'power',
      category: CATEGORIES.ENERGY_SENSOR,
      type: TYPES.ENERGY_SENSOR.POWER,
      unit: UNITS.WATT,
      min: 0,
      max: MAX_POWER_W,
    },
    energy('energy_day'),
    energy('energy_week'),
    energy('energy_month'),
    money('cost_day', config.currency),
    money('cost_week', config.currency),
    money('cost_month', config.currency),
    energy('forecast_energy_month'),
    money('forecast_cost_month', config.currency),
    money('budget_month', config.currency),
    { key: 'online', category: CATEGORIES.INPUT, type: TYPES.INPUT.BINARY, min: 0, max: 1 },
    { key: 'last_reading', category: CATEGORIES.TEXT, type: TYPES.TEXT.TEXT, min: 0, max: 0 },
  ];
  // One sensor is the household itself: its power is the "Power" feature.
  if (account.sensors.length > 1) {
    for (const sensor of account.sensors) {
      specs.push(
        sensor.channel === 'generation'
          ? {
              key: sensorKey(sensor.sid),
              sid: sensor.sid,
              category: CATEGORIES.ENERGY_PRODUCTION_SENSOR,
              type: TYPES.ENERGY_PRODUCTION_SENSOR.POWER,
              unit: UNITS.WATT,
              min: 0,
              max: MAX_POWER_W,
            }
          : {
              key: sensorKey(sensor.sid),
              sid: sensor.sid,
              category: CATEGORIES.ENERGY_SENSOR,
              type: TYPES.ENERGY_SENSOR.POWER,
              unit: UNITS.WATT,
              min: 0,
              max: MAX_POWER_W,
            },
      );
    }
  }
  return specs;
}

export const deviceIds = (gladys, account) => gladys.externalIds(DEVICE_TYPE, account.hid);

export function featureName(spec, language) {
  const names = NAMES[language] ?? NAMES.en;
  if (spec.sid === undefined) {
    return names[spec.key];
  }
  const label =
    spec.category === CATEGORIES.ENERGY_PRODUCTION_SENSOR ? names.generation : names.sensor;
  return `${label} ${spec.sid}`;
}

/**
 * The polling fields: the core polls at most every minute, so a longer
 * interval is the container's timer alone (should_poll: false).
 */
export function pollingFields(config) {
  const allowed = Object.values(DEVICE_POLL_FREQUENCIES);
  return allowed.includes(config.refreshIntervalMs)
    ? { should_poll: true, poll_frequency: config.refreshIntervalMs }
    : { should_poll: false };
}

/** The discovery payload of the household. */
export function buildDevice(gladys, account, config) {
  const ids = deviceIds(gladys, account);
  const hub = account.hubs[0];
  return {
    name: 'Efergy',
    external_id: ids.device,
    ...pollingFields(config),
    params: [
      { name: 'efergy_hid', value: account.hid },
      ...(hub?.type ? [{ name: 'hub_type', value: hub.type }] : []),
      ...(hub?.version ? [{ name: 'hub_version', value: hub.version }] : []),
    ],
    features: featureSpecs(account, config).map((spec) => ({
      name: featureName(spec, config.language),
      external_id: ids.feature(spec.key),
      category: spec.category,
      type: spec.type,
      ...(spec.unit ? { unit: spec.unit } : {}),
      min: spec.min,
      max: spec.max,
      read_only: true,
      has_feedback: false,
      keep_history: spec.key !== 'last_reading',
    })),
  };
}
