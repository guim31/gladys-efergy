// -----------------------------------------------------------------------------
// A fake Efergy Engage cloud, as a `fetch` replacement, faithful to what the
// API answers in the pyefergy tests: JSON labelled text/html, the token and
// the offset in the query string, the errors inside a body that comes with
// HTTP 200 ("bad token", "Method call failed", error 404 = daily call limit).
// It can also answer a real HTTP 429 or fail like the network. Tests never
// touch the network.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/efergy/${name}.json`, import.meta.url), 'utf8'));

export const TOKEN = 'ur1234567-0abc12de3f456gh7ij89k012';
export const ACCOUNT = { token: TOKEN };
export const HID = '1234567890abcdef1234567890abcdef';

const html = (body, status = 200, headers = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'text/html; charset=UTF-8', ...headers },
  });

const sum = (value, units) => ({ sum: String(value), duration: 70320, units });

/**
 * @param {object} [options]
 * @param {object} [options.status] getStatus
 * @param {object[]} [options.currentValues] getCurrentValuesSummary
 * @param {object} [options.instant] getInstant
 */
export function createEfergy(options = {}) {
  const server = {
    token: options.token ?? TOKEN,
    status: options.status ?? fixture('status'),
    currentValues: options.currentValues ?? fixture('current_values'),
    instant: options.instant ?? fixture('instant'),
    energy: options.energy ?? {
      day: fixture('daily_energy'),
      week: sum('120.5', 'kWh'),
      month: sum('402.75', 'kWh'),
    },
    cost: options.cost ?? {
      day: fixture('daily_cost'),
      week: sum('16.4', 'GBP'),
      month: sum('58.9', 'GBP'),
    },
    forecast: options.forecast ?? fixture('forecast_month'),
    budget: options.budget ?? fixture('budget'),
    /** Every request: { command, query } (the token is replaced by `authorized`). */
    calls: [],
    /** Forced answer for the next requests: { status, headers, body } or 'network'. */
    failure: null,
    /** Commands answering "Method call failed" (the cloud cannot reach the hub). */
    hubDown: new Set(),
  };

  server.fetch = async (url) => {
    const target = new URL(url);
    const command = target.pathname.replace(/^\/mobile_proxy\//, '');
    const query = Object.fromEntries(target.searchParams);
    const authorized = query.token === server.token;
    delete query.token;
    server.calls.push({ command, query, authorized });

    if (target.host !== 'engage.efergy.com' || !target.pathname.startsWith('/mobile_proxy/')) {
      return html('<html>Not found</html>', 404);
    }
    if (server.failure === 'network') {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
    }
    if (server.failure) {
      return html(server.failure.body ?? '', server.failure.status ?? 200, server.failure.headers);
    }
    if (!authorized) {
      return html(fixture('error403'));
    }
    if (!/^-?\d+$/.test(query.offset ?? '')) {
      return html(fixture('error400'));
    }
    if (server.hubDown.has(command)) {
      return html(fixture('method_call_failed'));
    }
    switch (command) {
      case 'getStatus':
        return html(server.status);
      case 'getCurrentValuesSummary':
        return html(server.currentValues);
      case 'getInstant':
        return html(server.instant);
      case 'getEnergy':
      case 'getCost': {
        const table = command === 'getEnergy' ? server.energy : server.cost;
        return table[query.period] ? html(table[query.period]) : html(fixture('error400'));
      }
      case 'getForecast':
        return html(server.forecast);
      case 'getBudget':
        return html(server.budget);
      default:
        return html({ error: { id: 400, desc: 'string', more: 'Unknown method' } });
    }
  };

  server.count = (command) =>
    server.calls.filter((call) => command === undefined || call.command === command).length;
  return server;
}
