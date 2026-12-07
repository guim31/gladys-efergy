import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, summaryPeriodMs } from '../src/config.js';

test('the configuration is normalized: trimmed token, known values only', () => {
  assert.deepEqual(
    normalizeConfig({ token: '  abc \n', currency: 'GBP', refresh_interval: '30' }),
    {
      token: 'abc',
      currency: 'GBP',
      refreshIntervalMs: 30_000,
      language: 'fr',
    },
  );
  assert.deepEqual(normalizeConfig({ currency: 'JPY', refresh_interval: '5', language: 'it' }), {
    token: '',
    currency: DEFAULT_CONFIG.currency,
    refreshIntervalMs: 60_000,
    language: 'fr',
  });
  assert.equal(normalizeConfig(null).token, '');
});

test('the totals are read every 10 minutes, or at the interval when longer', () => {
  assert.equal(summaryPeriodMs(normalizeConfig({ refresh_interval: '60' })), 600_000);
  assert.equal(summaryPeriodMs(normalizeConfig({ refresh_interval: '300' })), 600_000);
});
