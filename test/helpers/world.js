// -----------------------------------------------------------------------------
// A connected test world: the SDK's fake Gladys, the integration's real
// wiring (src/app.js) and the fake Efergy cloud.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { normalizeConfig } from '../../src/config.js';
import { buildDevice } from '../../src/devices.js';
import { parseSensors, parseStatus } from '../../src/efergy/model.js';
import { ACCOUNT, createEfergy } from './fakeEfergy.js';

export const SELECTOR = 'test-integration';
// 2026-12-07 12:00:00 UTC: a fixed clock, no test depends on the date of the day.
export const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);

/** The device Gladys would hold once the user added the household. */
export function createdDevice(efergy, rawConfig = {}) {
  const probe = createFakeGladys();
  const config = normalizeConfig({ ...ACCOUNT, ...rawConfig });
  const status = parseStatus(efergy.status);
  const account = {
    hid: status.hid,
    hubs: status.hubs,
    sensors: parseSensors(efergy.currentValues),
  };
  return buildDevice(probe, account, config);
}

/** A controllable clock. */
export function clock(start = NOW) {
  let current = start;
  const now = () => current;
  now.advance = (ms) => {
    current += ms;
  };
  return now;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] raw configuration (the token by default)
 * @param {boolean} [options.created] the household added to Gladys
 * @param {object} [options.efergy] options of createEfergy
 * @param {() => number} [options.now]
 * @param {boolean} [options.timers]
 * @param {boolean} [options.connect]
 */
export async function createWorld(options = {}) {
  const efergy = createEfergy(options.efergy);
  const config = options.config ?? { ...ACCOUNT };
  const now = options.now ?? clock();
  const gladys = createFakeGladys({
    config,
    devices: options.created ? [createdDevice(efergy, config)] : [],
  });
  const app = registerHandlers(gladys, {
    fetch: efergy.fetch,
    timers: options.timers ?? false,
    now,
  });
  if (options.connect !== false) {
    await gladys.connect();
  }
  return { gladys, app, hub: app.hub, efergy, now };
}

/** Capture what the loggers write (the SDK logger writes through console). */
export function captureLogs(t) {
  const lines = [];
  for (const stream of ['log', 'info', 'warn', 'error', 'debug']) {
    t.mock.method(console, stream, (...args) => lines.push(args.join(' ')));
  }
  return lines;
}

/** Let the work started by a fired timer run to its end. */
export async function settle() {
  for (let i = 0; i < 50; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}
