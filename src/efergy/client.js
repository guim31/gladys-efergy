// -----------------------------------------------------------------------------
// Client of the Efergy Engage API (https://engage.efergy.com/mobile_proxy/),
// read only. Same endpoints and error mapping as the pyefergy library (MIT)
// behind the Home Assistant integration:
//   getStatus                  the household (hid) and its hubs (MAC, status)
//   getCurrentValuesSummary    the last power of every sensor (sid)
//   getInstant                 the power of the household, its age
//   getEnergy / getCost        kWh and cost of a period (day, week, month)
//   getForecast?period=month   the estimate of the month
//   getBudget                  the monthly budget set in Engage
// Every call carries `token` (the application token of the Engage portal) and
// `offset` (minutes to add to the local time to get UTC, like JavaScript's
// getTimezoneOffset), so that "day" is the local day.
//
// Engage answers JSON labelled text/html, and its errors inside a body that
// often comes with HTTP 200: { "description": "bad token" }, { "desc":
// "Method call failed" } (the hub does not answer), { "error": { "id": 404 } }
// (the daily call limit of the token). The token never leaves this module:
// no log, no error message carries it.
// -----------------------------------------------------------------------------

export const API_BASE = 'https://engage.efergy.com/mobile_proxy/';
const DEFAULT_TIMEOUT_MS = 20_000;

export class EfergyError extends Error {
  constructor(message, { status } = {}) {
    super(message);
    this.name = 'EfergyError';
    this.status = status;
  }
}

/** "bad token", HTTP 401 or 403: retrying would not help. */
export class EfergyAuthError extends EfergyError {
  constructor() {
    super('Efergy refused the token');
    this.name = 'EfergyAuthError';
  }
}

/**
 * HTTP 429 (`retryAfterMs` from Retry-After), or the daily call limit of the
 * token (`daily: true`, Engage error 404).
 */
export class EfergyRateLimitError extends EfergyError {
  constructor({ retryAfterMs, daily = false } = {}) {
    super(daily ? 'Efergy daily call limit reached' : 'Efergy asks to slow down (HTTP 429)', {
      status: 429,
    });
    this.name = 'EfergyRateLimitError';
    this.retryAfterMs = retryAfterMs;
    this.daily = daily;
  }
}

/** Network failure, timeout or server error: worth retrying later. */
export class EfergyConnectionError extends EfergyError {
  constructor(message, options) {
    super(message, options);
    this.name = 'EfergyConnectionError';
  }
}

/** "Method call failed" or Engage error 500: the cloud cannot reach the hub. */
export class EfergyHubError extends EfergyError {
  constructor() {
    super('Efergy cannot reach the hub (Method call failed)');
    this.name = 'EfergyHubError';
  }
}

/** Retry-After: seconds or an HTTP date. */
export function parseRetryAfter(value, now = Date.now()) {
  if (!value) {
    return undefined;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

export const PERIODS = ['day', 'week', 'month'];

export class EfergyClient {
  /**
   * @param {object} options
   * @param {string} options.token
   * @param {typeof fetch} [options.fetch]
   * @param {() => number} [options.offset] minutes, getTimezoneOffset style
   * @param {number} [options.timeoutMs]
   * @param {string} [options.userAgent]
   */
  constructor({ token, fetch: fetchImpl = globalThis.fetch, offset, timeoutMs, userAgent }) {
    // Not enumerable: a client logged or inspected by mistake shows no secret.
    Object.defineProperty(this, 'token', { value: token, enumerable: false });
    this.fetch = fetchImpl;
    this.offset = offset ?? (() => new Date().getTimezoneOffset());
    this.timeoutMs = timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.userAgent = userAgent ?? 'gladys-efergy';
    /** Requests sent, for the logs and the tests. */
    this.requestCount = 0;
  }

  status() {
    return this.request('getStatus');
  }

  currentValues() {
    return this.request('getCurrentValuesSummary');
  }

  instant() {
    return this.request('getInstant');
  }

  async energy(period) {
    return this.request('getEnergy', { period: checkedPeriod(period) });
  }

  async cost(period) {
    return this.request('getCost', { period: checkedPeriod(period) });
  }

  forecast() {
    return this.request('getForecast', { period: 'month' });
  }

  budget() {
    return this.request('getBudget');
  }

  async request(command, query = {}) {
    const url = new URL(command, API_BASE);
    url.searchParams.set('token', this.token);
    url.searchParams.set('offset', String(this.offset()));
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, String(value));
    }
    this.requestCount += 1;
    let response;
    try {
      response = await this.fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json, text/html', 'User-Agent': this.userAgent },
        signal: AbortSignal.timeout(this.timeoutMs),
        redirect: 'error',
      });
    } catch (err) {
      const reason = err?.name === 'TimeoutError' ? 'timeout' : (err?.cause?.code ?? err?.name);
      throw new EfergyConnectionError(`Efergy unreachable (${reason ?? 'network error'})`);
    }

    const text = await response.text().catch(() => '');
    let body;
    try {
      body = text.trim() === '' ? null : JSON.parse(text);
    } catch {
      body = undefined;
    }
    // Engage puts its errors in the body, whatever the HTTP status.
    if (body && typeof body === 'object') {
      raiseEmbeddedError(body);
    }
    if (response.status === 429) {
      throw new EfergyRateLimitError({
        retryAfterMs: parseRetryAfter(response.headers.get('retry-after')),
      });
    }
    if (response.status === 401 || response.status === 403) {
      throw new EfergyAuthError();
    }
    if (response.status >= 500) {
      throw new EfergyConnectionError(`Efergy answered HTTP ${response.status}`, {
        status: response.status,
      });
    }
    if (!response.ok) {
      throw new EfergyError(`Efergy answered HTTP ${response.status}`, {
        status: response.status,
      });
    }
    if (body === undefined) {
      throw new EfergyError(`Efergy answered something else than JSON to ${command}`);
    }
    return body ?? {};
  }
}

function checkedPeriod(period) {
  if (!PERIODS.includes(period)) {
    throw new EfergyError(`invalid period ${period}`);
  }
  return period;
}

function raiseEmbeddedError(body) {
  if (Array.isArray(body)) {
    return;
  }
  const description = body.description ?? body.desc;
  if (description === 'bad token') {
    throw new EfergyAuthError();
  }
  if (description === 'Method call failed') {
    throw new EfergyHubError();
  }
  const error = body.error;
  if (typeof error === 'string' && error !== '') {
    // An error Engage describes in words only: never read as an empty answer.
    throw new EfergyError('Efergy answered an error');
  }
  if (!error || typeof error !== 'object') {
    return;
  }
  const id = Number(error.id);
  if (id === 404) {
    throw new EfergyRateLimitError({ daily: true });
  }
  if (id === 500) {
    throw new EfergyHubError();
  }
  if (id === 401 || id === 403) {
    throw new EfergyAuthError();
  }
  // Error 400 and the others: a request Engage does not accept. Its text is
  // the API's, never the token.
  const more = typeof error.more === 'string' ? `: ${error.more.slice(0, 120)}` : '';
  throw new EfergyError(`Efergy answered an error ${Number.isFinite(id) ? id : '?'}${more}`, {
    status: Number.isFinite(id) ? id : undefined,
  });
}
