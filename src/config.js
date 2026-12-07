// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_UNITS as UNITS } from '@gladysassistant/integration-sdk';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Refresh intervals of the live power, in seconds (a select: Gladys renders
// number fields without `step`). 30 seconds at least, as Home Assistant.
export const REFRESH_INTERVALS = ['30', '60', '120', '300'];

// The currency shown next to the costs. Efergy computes the costs with the
// tariff of the Engage account, in its currency; Gladys only knows these
// three currency units (the dollar stands for every dollar).
export const CURRENCIES = ['EUR', 'GBP', 'USD'];
export const CURRENCY_UNITS = {
  EUR: UNITS.EURO,
  GBP: UNITS.POUND_STERLING,
  USD: UNITS.DOLLAR,
};
export const CURRENCY_SYMBOLS = { EUR: '€', GBP: '£', USD: '$' };

// The energy, the costs, the forecast, the budget and the hub status move
// slowly: read every 10 minutes (or at the refresh interval when longer).
export const SUMMARY_PERIOD_MS = 10 * 60_000;

export const DEFAULT_CONFIG = {
  token: '',
  currency: 'EUR',
  refresh_interval: '60',
  language: 'fr',
};

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  // A token pasted with spaces or a line break around it still works.
  const token = typeof source.token === 'string' ? source.token.trim() : '';
  const interval = REFRESH_INTERVALS.includes(String(source.refresh_interval))
    ? String(source.refresh_interval)
    : DEFAULT_CONFIG.refresh_interval;
  const currency = CURRENCIES.includes(source.currency) ? source.currency : DEFAULT_CONFIG.currency;
  return {
    token,
    currency,
    refreshIntervalMs: Number(interval) * 1000,
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}

export const hasToken = (config) => config.token !== '';

export const summaryPeriodMs = (config) => Math.max(SUMMARY_PERIOD_MS, config.refreshIntervalMs);
