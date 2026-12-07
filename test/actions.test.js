import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCOUNT, HID, fixture } from './helpers/fakeEfergy.js';
import { SELECTOR, createWorld } from './helpers/world.js';

const DEVICE = `ext:${SELECTOR}:household:${HID}`;

test('"Test the connection" lists the hubs and sensors, in green', async () => {
  const { gladys, hub } = await createWorld();
  const ack = await gladys.fake.action('test_connection');
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.fr,
    'Connecté à Efergy : 1 hub(s), 1 en ligne, 3 capteur(s) de puissance.',
  );
  hub.stop();
});

test('"Test the connection" with a refused token fails, in red, in four languages', async () => {
  const { gladys, hub } = await createWorld({ config: { token: 'wrong' } });
  const ack = await gladys.fake.action('test_connection');
  assert.equal(ack.success, false);
  assert.deepEqual(Object.keys(ack.error).sort(), ['de', 'en', 'es', 'fr']);
  assert.match(ack.error.fr, /refuse le jeton/);
  hub.stop();
});

test('"Test the connection" without a token or with the cloud down fails too', async () => {
  const empty = await createWorld({ config: {} });
  const ack = await empty.gladys.fake.action('test_connection');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Saisissez le jeton/);

  const down = await createWorld();
  down.efergy.failure = 'network';
  const ackDown = await down.gladys.fake.action('test_connection');
  assert.equal(ackDown.success, false);
  assert.match(ackDown.error.en, /does not answer/);
  down.hub.stop();
});

test('scene action "energy report": the totals and a sentence in the configured language', async () => {
  const world = await createWorld({
    created: true,
    config: { ...ACCOUNT, currency: 'GBP', language: 'en' },
  });
  const ack = await world.gladys.fake.sceneAction('energy_report', { device: DEVICE });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, {
    energy_today_kwh: 38.21,
    cost_today: 5.27,
    energy_month_kwh: 402.75,
    cost_month: 58.9,
    forecast_cost_month: 107.54,
    budget_used_percent: 23.6,
    power_w: 1580,
    summary:
      'Today: 38.21 kWh (£5.27). This month: 402.75 kWh (£58.90). Month forecast: £107.54. 23.6 % of the budget spent.',
  });
  world.hub.stop();
});

test('scene action: totals a minute old at most', async () => {
  const { gladys, efergy, hub, now } = await createWorld({ created: true });
  assert.equal(efergy.count('getEnergy'), 3);
  await gladys.fake.sceneAction('energy_report', { device: DEVICE });
  assert.equal(efergy.count('getEnergy'), 3, 'the totals just read');
  now.advance(61_000);
  await gladys.fake.sceneAction('energy_report', { device: DEVICE });
  assert.equal(efergy.count('getEnergy'), 6);
  hub.stop();
});

test('scene action: an unknown device or no totals fails the action', async () => {
  const { gladys, efergy, hub, now } = await createWorld({ created: true });
  const unknown = await gladys.fake.sceneAction('energy_report', { device: 'ext:other' });
  assert.equal(unknown.success, false);
  assert.match(unknown.error, /n’est pas le foyer/);

  hub.summary = null;
  efergy.energy = {
    day: fixture('error400'),
    week: fixture('error400'),
    month: fixture('error400'),
  };
  now.advance(120_000);
  const empty = await gladys.fake.sceneAction('energy_report', { device: DEVICE });
  assert.equal(empty.success, false);
  assert.match(empty.error, /pas disponibles/);
  hub.stop();
});
