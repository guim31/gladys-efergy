import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATE_HEARTBEAT_MS, formatLocal } from '../src/hub.js';
import { ACCOUNT, HID, TOKEN, fixture } from './helpers/fakeEfergy.js';
import { SELECTOR, captureLogs, clock, createWorld, settle } from './helpers/world.js';

const feature = (key) => `ext:${SELECTOR}:household:${HID}:${key}`;
const DEVICE = `ext:${SELECTOR}:household:${HID}`;
const infoLines = (lines) => lines.filter((line) => line.includes('[INFO]'));

/** Mocked clock and timers, then a connected world. */
async function timedWorld(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-07T10:00:00Z') });
  const lines = captureLogs(t);
  const world = await createWorld({ timers: true, now: () => Date.now(), ...options });
  t.after(() => world.app.stop());
  return { ...world, lines };
}

async function tick(t, ms) {
  t.mock.timers.tick(ms);
  await settle();
}

test('discovery publishes the household, and its states once it is added', async (t) => {
  const { gladys, efergy } = await timedWorld(t, { created: true });
  const [device] = gladys.fake.discoveredDevices;
  assert.equal(device.external_id, DEVICE);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(gladys.fake.lastState(feature('power')), 1580);
  assert.equal(gladys.fake.lastState(feature('online')), 1);
  assert.equal(gladys.fake.lastState(feature('energy_day')), 38.21);
  assert.equal(gladys.fake.lastState(feature('cost_day')), 5.27);
  assert.equal(gladys.fake.lastState(feature('energy_month')), 402.75);
  assert.equal(gladys.fake.lastState(feature('forecast_energy_month')), 312.4);
  assert.equal(gladys.fake.lastState(feature('forecast_cost_month')), 107.54);
  assert.equal(gladys.fake.lastState(feature('budget_month')), 250);
  assert.equal(gladys.fake.lastState(feature('sensor_728386_power')), 218);
  assert.equal(gladys.fake.lastState(feature('sensor_728387_power')), 312);
  // Sensor 0 has not reported for 43 hours: no stale value published.
  assert.equal(gladys.fake.lastState(feature('sensor_0_power')), undefined);
  // The local offset of the Gladys timezone goes with every call.
  assert.ok(efergy.calls.every((call) => call.authorized && /^-?\d+$/.test(call.query.offset)));
});

test('the household is not read until the user adds it', async (t) => {
  const { gladys, efergy } = await timedWorld(t);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
  assert.equal(efergy.count('getInstant'), 0);
  assert.equal(efergy.count('getEnergy'), 0);
  await tick(t, 5 * 60_000);
  assert.equal(efergy.count('getInstant'), 0);
  assert.equal(gladys.fake.states.length, 0);
});

test('the container refreshes the power by itself, without any onPoll (Gladys#3198)', async (t) => {
  const { gladys, efergy } = await timedWorld(t, { created: true });
  assert.equal(efergy.count('getInstant'), 1);
  efergy.instant = { ...efergy.instant, reading: 2100 };
  await tick(t, 60_000);
  assert.equal(efergy.count('getInstant'), 2);
  assert.equal(gladys.fake.lastState(feature('power')), 2100);
  // The totals every 10 minutes only.
  assert.equal(efergy.count('getEnergy'), 3);
  for (let i = 0; i < 9; i += 1) {
    await tick(t, 60_000);
  }
  assert.equal(efergy.count('getInstant'), 11);
  assert.equal(efergy.count('getEnergy'), 6);
});

test("the core's onPoll is a fallback: it never reads the API twice in an interval", async (t) => {
  const { gladys, efergy } = await timedWorld(t, { created: true });
  const device = gladys.fake.devices[0];
  await gladys.fake.poll(device);
  assert.equal(efergy.count('getInstant'), 1);
  await tick(t, 60_000);
  assert.equal(efergy.count('getInstant'), 2);
  t.mock.timers.tick(5_000);
  await gladys.fake.poll(device);
  assert.equal(efergy.count('getInstant'), 2);
});

test('the polling fields: the core polls every minute at most, longer is the container alone', async () => {
  const fast = await createWorld({ config: { ...ACCOUNT, refresh_interval: '30' } });
  assert.equal(fast.gladys.fake.discoveredDevices[0].should_poll, true);
  assert.equal(fast.gladys.fake.discoveredDevices[0].poll_frequency, 30_000);
  const slow = await createWorld({ config: { ...ACCOUNT, refresh_interval: '300' } });
  assert.equal(slow.gladys.fake.discoveredDevices[0].should_poll, false);
  assert.equal(slow.gladys.fake.discoveredDevices[0].poll_frequency, undefined);
});

test('only the changed values are published, the unchanged ones every 6 hours', async (t) => {
  const { gladys } = await timedWorld(t, { created: true });
  const count = () =>
    gladys.fake.states.filter((s) => s.device_feature_external_id === feature('power')).length;
  assert.equal(count(), 1);
  await tick(t, 60_000);
  assert.equal(count(), 1);
  for (let elapsed = 0; elapsed < STATE_HEARTBEAT_MS; elapsed += 60_000) {
    t.mock.timers.tick(60_000);
  }
  await settle();
  await tick(t, 60_000);
  assert.ok(count() >= 2, 'heartbeat');
});

test('a device just added gets its states at once, and the widget is nudged', async () => {
  const { gladys, efergy, hub } = await createWorld();
  assert.equal(efergy.count('getInstant'), 0);
  const { createdDevice } = await import('./helpers/world.js');
  const device = createdDevice(efergy);
  gladys.fake.devices.push(device);
  await gladys.fake.deviceCreated(device);
  assert.equal(efergy.count('getInstant'), 1);
  assert.equal(gladys.fake.lastState(feature('energy_day')), 38.21);
  assert.deepEqual(gladys.fake.widgetRefreshes, ['efergy_overview']);
  hub.stop();
});

test('a refused token stops every request until the configuration changes', async (t) => {
  const { gladys, efergy, hub } = await timedWorld(t, {
    created: true,
    config: { token: 'wrong-token' },
  });
  assert.equal(efergy.count(), 1);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.equal(gladys.fake.connectionStatus.message.fr.includes('jeton'), true);
  await tick(t, 30 * 60_000);
  assert.equal(efergy.count(), 1, 'no retry with a refused token');
  await gladys.fake.configUpdated({ token: TOKEN });
  assert.equal(hub.authFailed, false);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
});

test('HTTP 429 pauses every request for the Retry-After delay', async (t) => {
  const { gladys, efergy, hub } = await timedWorld(t, { created: true });
  efergy.failure = { status: 429, headers: { 'retry-after': '600' }, body: '' };
  await tick(t, 60_000);
  assert.equal(hub.pausedUntil - Date.now(), 600_000);
  assert.equal(gladys.fake.connectionStatus.message.en.includes('slow down'), true);
  const before = efergy.count();
  efergy.failure = null;
  await tick(t, 300_000);
  assert.equal(efergy.count(), before, 'nothing during the pause');
  await tick(t, 300_000);
  assert.ok(efergy.count() > before);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
});

test('the daily call limit (Engage error 404) pauses one hour, then doubling up to 6 hours', async (t) => {
  const { gladys, efergy, hub } = await timedWorld(t, { created: true });
  efergy.failure = { status: 200, body: JSON.stringify(fixture('error404')) };
  await tick(t, 60_000);
  assert.equal(hub.pausedUntil - Date.now(), 3600_000);
  assert.ok(gladys.fake.connectionStatus.message.fr.includes('limite'));
  const pauses = [];
  for (let i = 0; i < 4; i += 1) {
    await tick(t, hub.pausedUntil - Date.now());
    pauses.push(hub.pausedUntil - Date.now());
  }
  assert.deepEqual(pauses, [2 * 3600_000, 4 * 3600_000, 6 * 3600_000, 6 * 3600_000]);
});

test('the cloud down: one log line when it starts, one when it is over', async (t) => {
  const { gladys, efergy, lines } = await timedWorld(t, { created: true });
  efergy.failure = 'network';
  for (let i = 0; i < 5; i += 1) {
    await tick(t, 60_000);
  }
  assert.equal(lines.filter((line) => line.includes('Efergy unreachable')).length, 1);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  efergy.failure = null;
  await tick(t, 60_000);
  assert.equal(lines.filter((line) => line.includes('reachable again')).length, 1);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
});

test('a normal refresh cycle writes nothing at the info level', async (t) => {
  const { lines } = await timedWorld(t, {
    created: true,
    config: { ...ACCOUNT, currency: 'GBP' },
  });
  const before = infoLines(lines).length;
  for (let i = 0; i < 12; i += 1) {
    await tick(t, 60_000);
  }
  assert.equal(infoLines(lines).length, before);
});

test('the token never reaches the logs, even at the debug level', async (t) => {
  process.env.LOG_LEVEL = 'debug';
  t.after(() => delete process.env.LOG_LEVEL);
  const { efergy, lines } = await timedWorld(t, { created: true });
  efergy.failure = { status: 500, body: '<html>oops</html>' };
  await tick(t, 60_000);
  efergy.failure = 'network';
  await tick(t, 60_000);
  assert.ok(lines.length > 0);
  assert.ok(lines.every((line) => !line.includes(TOKEN)));
});

test('without a token, the configuration screen asks for it and nothing is requested', async () => {
  const { gladys, efergy } = await createWorld({ config: {} });
  assert.equal(efergy.count(), 0);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.de, /token/i);
});

test('no household for the token: said on the configuration screen', async () => {
  const { gladys } = await createWorld({ efergy: { status: { listOfMacs: [] } } });
  assert.equal(gladys.fake.discoveredDevices.length, 0);
  assert.match(gladys.fake.connectionStatus.message.en, /no household/);
});

test('hub offline: the online feature drops, the power is not refreshed, one trigger', async (t) => {
  const { gladys, efergy, lines } = await timedWorld(t, { created: true });
  assert.equal(gladys.fake.lastState(feature('online')), 1);
  // The hub stopped sending: Engage answers the last reading, 12 minutes old.
  efergy.instant = { ...efergy.instant, reading: 9999, age: 720 };
  await tick(t, 60_000);
  assert.equal(gladys.fake.lastState(feature('online')), 0);
  assert.equal(gladys.fake.lastState(feature('power')), 1580);
  const events = gladys.fake.sceneEvents.filter((event) => event.key === 'hub_offline');
  assert.deepEqual(events, [
    {
      key: 'hub_offline',
      data: {
        device: DEVICE,
        last_reading: formatLocal(fixture('instant').last_reading_time),
        minutes_without_reading: 12,
      },
    },
  ]);
  await tick(t, 60_000);
  assert.equal(gladys.fake.sceneEvents.filter((e) => e.key === 'hub_offline').length, 1);
  assert.equal(lines.filter((line) => line.includes('stopped sending')).length, 1);
  efergy.instant = fixture('instant');
  await tick(t, 60_000);
  assert.equal(gladys.fake.lastState(feature('online')), 1);
  assert.ok(lines.some((line) => line.includes('sends readings again')));
});

test('"Method call failed" (the cloud cannot reach the hub) is the hub offline, not the cloud', async (t) => {
  const { gladys, efergy } = await timedWorld(t, { created: true });
  efergy.hubDown.add('getInstant');
  // A short hiccup is not an outage: offline after 10 minutes without a fresh reading.
  for (let i = 0; i < 9; i += 1) {
    await tick(t, 60_000);
  }
  assert.equal(gladys.fake.lastState(feature('online')), 1);
  assert.equal(gladys.fake.sceneEvents.length, 0);
  await tick(t, 60_000);
  assert.equal(gladys.fake.lastState(feature('online')), 0);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(gladys.fake.sceneEvents.filter((e) => e.key === 'hub_offline').length, 1);
  assert.equal(gladys.fake.sceneEvents[0].data.minutes_without_reading > 0, true);
});

test('the power trigger fires once per level crossed upwards, never at start', async (t) => {
  const { gladys, efergy } = await timedWorld(t, { created: true });
  const power = async (watts) => {
    efergy.instant = { ...efergy.instant, reading: watts };
    await tick(t, 60_000);
  };
  // 1580 W at start: levels 500, 1000 and 1500 already above, nothing fired.
  assert.equal(gladys.fake.sceneEvents.length, 0);
  await power(3200);
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.data.threshold),
    ['2000', '2500', '3000'],
  );
  assert.deepEqual(gladys.fake.sceneEvents[2].data, {
    device: DEVICE,
    threshold: '3000',
    threshold_w: 3000,
    power_w: 3200,
  });
  await power(3500);
  await power(2950); // above 2700 (90 % of 3000): not armed again
  await power(3100);
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.data.threshold),
    ['2000', '2500', '3000', '3500'],
  );
  await power(2600); // below 2700: 3000 armed again
  await power(3050);
  assert.equal(gladys.fake.sceneEvents.at(-1).data.threshold, '3000');
});

test('a figure Engage does not give leaves the others (no tariff, no budget)', async () => {
  const { gladys, efergy, hub } = await createWorld({
    created: true,
    efergy: {
      cost: { day: { error: { id: 400, desc: 'string', more: 'No tariff' } } },
      budget: { status: 'ok', monthly_budget: 0 },
    },
  });
  assert.equal(gladys.fake.lastState(feature('energy_day')), 38.21);
  assert.equal(gladys.fake.lastState(feature('cost_day')), undefined);
  assert.equal(gladys.fake.lastState(feature('budget_month')), undefined);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(efergy.count('getBudget'), 1);
  hub.stop();
});

test('after a Gladys reconnection, the device and the states are sent again', async () => {
  const { gladys, efergy, hub } = await createWorld({ created: true, now: clock() });
  const discoveries = gladys.fake.bodies('POST', '/discovered_device').length;
  await hub.resync();
  assert.ok(gladys.fake.bodies('POST', '/discovered_device').length > discoveries);
  assert.equal(efergy.count('getInstant'), 2);
  hub.stop();
});

test('the household is read again every 6 hours: a new sensor shows up', async (t) => {
  const { gladys, efergy } = await timedWorld(t, { created: true });
  efergy.currentValues = [
    ...fixture('current_values'),
    { cid: 'PWER', data: [{ 1485853183000: 50 }], sid: '728390', units: 'kWm', age: 3 },
  ];
  for (let elapsed = 0; elapsed <= 6 * 3600_000; elapsed += 60_000) {
    t.mock.timers.tick(60_000);
  }
  await settle();
  await tick(t, 60_000);
  const keys = gladys.fake.discoveredDevices[0].features.map((f) => f.external_id);
  assert.ok(keys.includes(feature('sensor_728390_power')));
});

test('totals Engage cannot give are asked again a period later, not at every cycle', async (t) => {
  const { gladys, efergy } = await timedWorld(t, { created: true });
  for (const command of ['getEnergy', 'getCost', 'getForecast', 'getBudget']) {
    efergy.hubDown.add(command);
  }
  for (let i = 0; i < 10; i += 1) {
    await tick(t, 60_000);
  }
  // One attempt at start, one 10 minutes later: never one per minute.
  assert.equal(efergy.count('getEnergy'), 6);
  // The figures read before the outage stay in the totals.
  assert.equal(gladys.fake.lastState(feature('energy_day')), 38.21);
});

test('a skipped figure keeps its last known value in the totals', async () => {
  const { efergy, hub, now } = await createWorld({ created: true });
  efergy.budget = { error: { id: 400, desc: 'string', more: 'busy' } };
  now.advance(600_000);
  await hub.refreshSummary();
  assert.equal(hub.summary.values.budget_month, 250);
  hub.stop();
});

test('an HTTP 429 asking for days is capped at 6 hours', async (t) => {
  const { efergy, hub } = await timedWorld(t, { created: true });
  efergy.failure = { status: 429, headers: { 'retry-after': String(30 * 86400) }, body: '' };
  await tick(t, 60_000);
  assert.equal(hub.pausedUntil - Date.now(), 6 * 3600_000);
});

test('an empty getInstant answer proves nothing: no online state published', async () => {
  const { gladys } = await createWorld({ created: true, efergy: { instant: {} } });
  assert.equal(gladys.fake.lastState(feature('online')), undefined);
  assert.equal(gladys.fake.lastState(feature('power')), undefined);
});

test('first discovery: the device waits for the sensor list a few cycles', async () => {
  const world = await createWorld({ connect: false });
  world.efergy.hubDown.add('getCurrentValuesSummary');
  await world.gladys.connect();
  assert.equal(world.gladys.fake.discoveredDevices.length, 0, 'not offered without its sensors');
  world.efergy.hubDown.clear();
  world.now.advance(60_000);
  await world.hub.cycle();
  assert.equal(world.gladys.fake.discoveredDevices[0].features.length, 15);
  world.hub.stop();
});

test('a figure skipped for more than a day is dropped from the totals', async () => {
  const { efergy, hub, now } = await createWorld({ created: true });
  efergy.budget = { error: { id: 400, desc: 'string', more: 'no budget' } };
  now.advance(23 * 3600_000);
  await hub.refreshSummary();
  assert.equal(hub.summary.values.budget_month, 250);
  now.advance(2 * 3600_000);
  await hub.refreshSummary();
  assert.equal(hub.summary.values.budget_month, undefined);
  assert.equal(hub.summary.values.energy_day, 38.21);
  hub.stop();
});

test('a refused totals call (network) is retried at the next cycle, not a period later', async () => {
  const { efergy, hub, now } = await createWorld({ created: true });
  efergy.failure = 'network';
  now.advance(600_000);
  await hub.cycle();
  efergy.failure = null;
  const before = efergy.count('getEnergy');
  now.advance(60_000);
  await hub.cycle();
  assert.equal(efergy.count('getEnergy'), before + 3);
  hub.stop();
});
