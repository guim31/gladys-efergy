import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBudget,
  parseForecast,
  parseInstant,
  parseSensors,
  parseStatus,
  parseSum,
} from '../src/efergy/model.js';
import { ThresholdWatcher } from '../src/triggers.js';
import { fixture } from './helpers/fakeEfergy.js';

test('getStatus: the household and its hub', () => {
  assert.deepEqual(parseStatus(fixture('status')), {
    hid: '1234567890abcdef1234567890abcdef',
    hubs: [
      {
        mac: 'ffffffffffff',
        online: true,
        type: 'EEEHub',
        version: '2.3.7',
        seenAt: 1632961265000,
      },
    ],
  });
  // A household id that cannot be an external id is refused.
  assert.equal(parseStatus({ hid: '../x' }).hid, null);
  assert.deepEqual(parseStatus(null), { hid: null, hubs: [] });
});

test('getCurrentValuesSummary: the power sensors, sorted, deduplicated', () => {
  assert.deepEqual(parseSensors(fixture('current_values')), [
    { sid: '0', channel: 'consumption', power: 1808, ageMs: 157_444_000 },
    { sid: '728386', channel: 'consumption', power: 218, ageMs: 3000 },
    { sid: '728387', channel: 'generation', power: 312, ageMs: 5000 },
  ]);
  assert.deepEqual(
    parseSensors([
      { cid: 'TEMP', sid: '1', data: [{ 1: 20 }] },
      { cid: 'PWER', sid: 'a/b', data: [] },
      { cid: 'PWER', sid: 7, data: [] },
      { cid: 'PWER', sid: '7', data: [{ 1: 5 }] },
    ]),
    [{ sid: '7', channel: 'consumption', power: null, ageMs: null }],
  );
  assert.deepEqual(parseSensors({ error: {} }), []);
});

test('getInstant, getEnergy, getCost, getForecast, getBudget', () => {
  assert.deepEqual(parseInstant(fixture('instant'), 0), {
    power: 1580,
    readingAt: 1486247836000,
    ageMs: 1000,
  });
  // Without `age`, the age comes from the time of the reading.
  assert.equal(parseInstant({ reading: 1, last_reading_time: 1000 }, 61_000).ageMs, 60_000);
  assert.deepEqual(parseSum(fixture('daily_energy')), { value: 38.21, units: 'kWh' });
  assert.deepEqual(parseSum(fixture('daily_cost')), { value: 5.27, units: 'GBP' });
  assert.deepEqual(parseSum({ sum: 'n/a' }), { value: null, units: null });
  assert.deepEqual(parseForecast(fixture('forecast_month')), { energy: 312.4, cost: 107.54 });
  // getEstCombined has no month kWh estimate: null, never NaN.
  assert.deepEqual(parseForecast(fixture('estimatedcombined')), { energy: null, cost: 107.54 });
  assert.deepEqual(parseBudget(fixture('budget')), { monthly: 250 });
  assert.deepEqual(parseBudget({ monthly_budget: 0 }), { monthly: null });
});

test('the threshold watcher ignores the first reading and invalid values', () => {
  const watcher = new ThresholdWatcher([1000]);
  assert.deepEqual(watcher.update(1500), []);
  assert.deepEqual(watcher.update(Number.NaN), []);
  assert.deepEqual(watcher.update(800), []);
  assert.deepEqual(watcher.update(1200), [1000]);
});
