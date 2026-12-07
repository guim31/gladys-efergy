import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { HID } from './helpers/fakeEfergy.js';
import { SELECTOR, createWorld } from './helpers/world.js';

const DEVICE = `ext:${SELECTOR}:household:${HID}`;

const content = async (gladys, settings, language = 'fr') => {
  const ack = await gladys.fake.widgetGet('efergy_overview', { settings, language });
  assert.equal(ack.success, true);
  return ack.data.content;
};

test('the widget fits the budget of the core, its tiles are features of the device', async () => {
  const { gladys, hub } = await createWorld({ created: true });
  const widget = await content(gladys, { device: DEVICE });
  assert.deepEqual(validateWidgetContent(widget), []);
  const features = new Set(gladys.fake.discoveredDevices[0].features.map((f) => f.external_id));
  const bound = widget.components.filter((c) => c.device_feature).map((c) => c.device_feature);
  assert.equal(bound.length, 5);
  for (const id of bound) {
    assert.ok(features.has(id), id);
  }
  const gauge = widget.components.find((c) => c.type === 'gauge');
  assert.deepEqual(
    { value: gauge.value, max: gauge.max, unit: gauge.unit, color: gauge.color },
    { value: 58.9, max: 250, unit: '€', color: 'success' },
  );
  const status = widget.components.find((c) => c.type === 'status');
  assert.deepEqual(status.items[0], { label: 'Hub', value: 'En ligne', color: 'success' });
  hub.stop();
});

test('every optional block can be hidden', async () => {
  const { gladys, hub } = await createWorld({ created: true });
  const widget = await content(gladys, {
    device: DEVICE,
    hide: ['costs', 'forecast', 'budget', 'status'],
  });
  assert.deepEqual(
    widget.components.map((c) => c.type),
    ['text', 'value', 'value'],
  );
  hub.stop();
});

test('without a budget there is no gauge; the widget shows the name given in Gladys', async () => {
  const { gladys, hub } = await createWorld({
    created: true,
    efergy: { budget: { status: 'ok', monthly_budget: 0 } },
  });
  // The SDK keeps `gladys.devices` up to date with the names given in Gladys.
  gladys.devices[0].name = 'Maison';
  const widget = await content(gladys, { device: DEVICE }, 'de');
  assert.ok(!widget.components.some((c) => c.type === 'gauge'));
  assert.equal(widget.components[0].text, 'Maison');
  assert.deepEqual(validateWidgetContent(widget), []);
  hub.stop();
});

test('no device chosen, or another device: a sentence', async () => {
  const { gladys, hub } = await createWorld();
  assert.match((await content(gladys, {}, 'es')).components[0].text, /Elija el hogar/);
  assert.match((await content(gladys, { device: 'ext:x' }, 'en')).components[0].text, /not the/);
  hub.stop();
});
