// -----------------------------------------------------------------------------
// The Efergy account seen from Gladys: discovery of the household, the
// container's own polling timer, the scene triggers, the rate-limit backoff
// and the connection status of the Configuration screen.
//
// Polling. The container reads the API by itself (Gladys 5.2.x does not poll
// a device created without `should_poll`, GladysAssistant/Gladys#3198, and
// polls every minute at most): the live power at the refresh interval, the
// energy, costs, forecast and budget every 10 minutes. The core's onPoll is
// a fallback that skips a reading made less than 90 % of an interval ago.
// Nothing is read until the user added the household to Gladys: the core
// drops the states of a device it does not know.
//
// Quotas. Engage counts the calls of a token per day (error 404 "calls per
// day allowed limit", limit not published). Per hour, at the default 1 minute:
// 60 getInstant (+ 60 getCurrentValuesSummary with several sensors) and 48
// calls for the totals; the household again every 6 hours. A 429 pauses every
// request (Retry-After, or a pause doubling up to 30 minutes); the daily limit
// pauses one hour, doubling up to 6 hours. A refused token stops everything
// until the configuration changes.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { hasToken, summaryPeriodMs } from './config.js';
import { SUMMARY_KEYS, buildDevice, deviceIds, sensorKey } from './devices.js';
import { IssueLog } from './issues.js';
import {
  EfergyAuthError,
  EfergyClient,
  EfergyError,
  EfergyHubError,
  EfergyRateLimitError,
  PERIODS,
} from './efergy/client.js';
import {
  parseBudget,
  parseForecast,
  parseInstant,
  parseSensors,
  parseStatus,
  parseSum,
} from './efergy/model.js';
import { OFFLINE_TRIGGER, POWER_TRIGGER, ThresholdWatcher } from './triggers.js';

const logger = createLogger({ name: 'efergy' });

export const WIDGET_KEY = 'efergy_overview';

// An unchanged value is published again every 6 hours: the Gladys front
// shows "no recent value" past 48 hours, and a scene reads a recent state.
export const STATE_HEARTBEAT_MS = 6 * 3600_000;
export const DISCOVERY_PERIOD_MS = 6 * 3600_000;
// No reading for that long: the hub is offline.
export const OFFLINE_AFTER_MS = 10 * 60_000;
const MAX_BACKOFF_MS = 30 * 60_000;
const DAILY_LIMIT_PAUSE_MS = 3600_000;
const FIRST_SENSOR_ATTEMPTS = 3;
const KEEP_SKIPPED_MS = 24 * 3600_000;
const MAX_DAILY_LIMIT_PAUSE_MS = 6 * 3600_000;

export const CONNECTION_TEXT = {
  missing: {
    en: 'Enter the application token of your Efergy Engage account.',
    fr: 'Saisissez le jeton d’application de votre compte Efergy Engage.',
    de: 'Gib das Anwendungstoken deines Efergy-Engage-Kontos ein.',
    es: 'Introduzca el token de aplicación de su cuenta Efergy Engage.',
  },
  auth: {
    en: 'Efergy refused the token: generate a new one in Engage, paste it, then save.',
    fr: 'Efergy refuse le jeton : générez-en un nouveau dans Engage, collez-le, puis enregistrez.',
    de: 'Efergy lehnt das Token ab: Erzeuge in Engage ein neues, füge es ein und speichere.',
    es: 'Efergy rechaza el token: genere uno nuevo en Engage, péguelo y guarde.',
  },
  unreachable: {
    en: 'The Efergy cloud does not answer: new attempt at the next refresh.',
    fr: 'Le cloud Efergy ne répond pas : nouvel essai au prochain rafraîchissement.',
    de: 'Die Efergy-Cloud antwortet nicht: neuer Versuch bei der nächsten Aktualisierung.',
    es: 'La nube de Efergy no responde: nuevo intento en la próxima actualización.',
  },
  rateLimited: {
    en: 'Efergy asks to slow down: readings paused for a while, choose a longer interval.',
    fr: 'Efergy demande de ralentir : relevés suspendus un moment, choisissez un intervalle plus long.',
    de: 'Efergy bittet um weniger Anfragen: Abfragen pausiert, wähle ein längeres Intervall.',
    es: 'Efergy pide reducir el ritmo: lecturas en pausa, elija un intervalo más largo.',
  },
  dailyLimit: {
    en: 'The token reached its daily call limit at Efergy: readings paused, choose a longer interval.',
    fr: 'Le jeton a atteint sa limite d’appels du jour chez Efergy : relevés suspendus, choisissez un intervalle plus long.',
    de: 'Das Token hat sein Tageslimit bei Efergy erreicht: Abfragen pausiert, wähle ein längeres Intervall.',
    es: 'El token alcanzó su límite diario de llamadas en Efergy: lecturas en pausa, elija un intervalo más largo.',
  },
  noHousehold: {
    en: 'Efergy accepts the token but sends no household: check the hub in Engage.',
    fr: 'Efergy accepte le jeton mais n’envoie aucun foyer : vérifiez le hub dans Engage.',
    de: 'Efergy akzeptiert das Token, sendet aber keinen Haushalt: Prüfe den Hub in Engage.',
    es: 'Efergy acepta el token pero no envía ningún hogar: compruebe el hub en Engage.',
  },
};

const round = (value, digits = 2) =>
  typeof value === 'number' && Number.isFinite(value) ? Number(value.toFixed(digits)) : null;

/** "2026-12-07 14:32", in the Gladys timezone (TZ). */
export function formatLocal(timestamp) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(timestamp))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export class EfergyHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {typeof fetch} [options.fetch] test seam
   * @param {boolean} [options.timers] run the periodic timer (tests may turn it off)
   * @param {() => number} [options.now]
   */
  constructor({ gladys, fetch, timers = true, now = () => Date.now() }) {
    this.gladys = gladys;
    this.fetch = fetch;
    this.timers = timers;
    this.now = now;
    this.issues = new IssueLog(logger);
    this.config = null;
    this.client = null;
    /** @type {{ hid: string, hubs: object[], sensors: object[] } | null} */
    this.account = null;
    this.discoveredAt = null;
    this.discoveryAttemptAt = null;
    this.authFailed = false;
    this.pausedUntil = 0;
    this.pauseReason = null;
    this.backoffStep = 0;
    this.dailyStep = 0;
    this.timer = null;
    this.stopped = false;
    this.cycling = null;
    this.status = null;
    this.lastLiveAt = null;
    this.liveRun = null;
    this.summaryRun = null;
    /** The last live reading: { power, readingAt, ageMs, at } */
    this.live = null;
    /** Whether the hub sends readings; null before the first reading. */
    this.online = null;
    /** The totals: { at, values: { energy_day: 12.3, ... } } */
    this.summary = null;
    this.summaryAttemptAt = null;
    /** Container time of the last real value of each total. */
    this.valueTimes = new Map();
    /** Container time of the last fresh reading. */
    this.lastFreshAt = null;
    this.sensorFailures = 0;
    this.thresholds = new ThresholdWatcher();
    this.currencyWarned = false;
  }

  // --- Lifecycle ---------------------------------------------------------------

  async start(config) {
    this.stopTimer();
    this.stopped = false;
    this.config = config;
    this.authFailed = false;
    this.pausedUntil = 0;
    this.backoffStep = 0;
    this.dailyStep = 0;
    this.issues.clear();
    this.lastLiveAt = null;
    this.summary = null;
    this.summaryAttemptAt = null;
    this.live = null;
    this.lastFreshAt = null;
    this.online = null;
    this.thresholds.reset();
    this.currencyWarned = false;
    if (!hasToken(config)) {
      this.client = null;
      logger.info('No Efergy token configured yet');
      await this.setStatus(false, 'missing');
      return;
    }
    this.client = new EfergyClient({
      token: config.token,
      fetch: this.fetch,
      offset: () => new Date(this.now()).getTimezoneOffset(),
      userAgent: 'gladys-efergy (+https://github.com/guim31/gladys-efergy)',
    });
    await this.discover();
    await this.cycle({ force: true });
    this.schedule();
  }

  async reconfigure(config) {
    const previous = this.config;
    const sameToken =
      previous && previous.token === config.token && this.client !== null && !this.authFailed;
    if (!sameToken) {
      logger.info('New Efergy configuration: reconnecting to the account');
      await this.start(config);
      return;
    }
    const currencyChanged = previous.currency !== config.currency;
    this.config = config;
    // Names (language), currency unit and polling of a device not created yet.
    await this.publishDevices();
    if (currencyChanged) {
      this.currencyWarned = false;
    }
    this.schedule();
  }

  /** Gladys came back (WebSocket reconnected): re-send what it may have lost. */
  async resync() {
    if (!this.client || this.authFailed) {
      return;
    }
    await this.publishDevices();
    await this.cycle({ force: true });
    this.schedule();
  }

  async rediscover() {
    if (!this.client) {
      await this.gladys.publishDiscoveredDevices([]);
      return;
    }
    await this.discover();
  }

  stop() {
    this.stopped = true;
    this.stopTimer();
  }

  stopTimer() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  schedule() {
    this.stopTimer();
    if (!this.timers || this.stopped || !this.client || this.authFailed) {
      return;
    }
    const paused = this.pausedUntil - this.now();
    const delay = Math.max(1000, paused > 0 ? paused : this.config.refreshIntervalMs);
    this.timer = setTimeout(async () => {
      this.timer = null;
      try {
        await this.cycle();
      } catch (err) {
        logger.error(`Refresh cycle failed (${err.message})`);
      } finally {
        this.schedule();
      }
    }, delay);
  }

  // --- Discovery -----------------------------------------------------------------

  async discover() {
    if (!this.client || this.authFailed || this.isPaused()) {
      return false;
    }
    this.discoveryAttemptAt = this.now();
    let status;
    try {
      status = parseStatus(await this.client.status());
    } catch (err) {
      await this.handleError(err);
      return false;
    }
    if (!status.hid) {
      this.issues.fail('household', 'Efergy sent no household for this token');
      await this.setStatus(false, 'noHousehold');
      return false;
    }
    this.issues.recover('household', 'Efergy sends the household again');
    let sensors = this.account?.hid === status.hid ? this.account.sensors : [];
    try {
      sensors = parseSensors(await this.client.currentValues());
      this.sensorFailures = 0;
    } catch (err) {
      if (err instanceof EfergyAuthError || err instanceof EfergyRateLimitError) {
        await this.handleError(err);
        return false;
      }
      this.sensorFailures += 1;
      logger.debug(`Sensor list not read (${err.message}), keeping the previous one`);
      // First discovery: the sensors shape the device, so wait for them a few
      // times rather than offer a device that changes at the next discovery.
      if (!this.account && this.sensorFailures < FIRST_SENSOR_ATTEMPTS) {
        await this.apiWorks();
        return false;
      }
    }
    await this.apiWorks();
    this.discoveredAt = this.now();
    const before = this.account ? `${this.account.hid}/${sensorIds(this.account)}` : null;
    this.account = { hid: status.hid, hubs: status.hubs, sensors };
    if (before !== `${status.hid}/${sensorIds(this.account)}`) {
      logger.info(
        `Efergy household found: ${status.hubs.length} hub(s), ${sensors.length} power sensor(s)`,
      );
    }
    await this.publishDevices();
    return true;
  }

  async publishDevices() {
    if (!this.config || !this.account) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices([
        buildDevice(this.gladys, this.account, this.config),
      ]);
      this.issues.recover('gladys-discovery', 'Gladys accepts the discovered device again');
    } catch (err) {
      this.issues.fail('gladys-discovery', `Gladys refused the discovered device (${err.message})`);
    }
  }

  // --- Polling -------------------------------------------------------------------

  isPaused() {
    return this.pausedUntil > this.now();
  }

  ids() {
    return this.account ? deviceIds(this.gladys, this.account) : null;
  }

  /** Whether the user added the household to Gladys. */
  isCreated() {
    const ids = this.ids();
    return Boolean(
      ids && (this.gladys.devices ?? []).some((device) => device.external_id === ids.device),
    );
  }

  findAccount(externalId) {
    const ids = this.ids();
    return ids && ids.device === externalId ? this.account : null;
  }

  /** One cycle: the household when due, the live power, the totals when due. */
  async cycle({ force = false } = {}) {
    if (this.cycling) {
      return this.cycling;
    }
    this.cycling = (async () => {
      if (!this.client || this.authFailed || this.gladys.connected === false) {
        return;
      }
      if (this.isPaused()) {
        logger.debug('Efergy rate limit: refresh skipped');
        return;
      }
      const due =
        this.discoveredAt === null
          ? this.now() - (this.discoveryAttemptAt ?? -Infinity) >= this.config.refreshIntervalMs / 2
          : this.now() - this.discoveredAt >= DISCOVERY_PERIOD_MS;
      if (due) {
        await this.discover();
      }
      if (!this.isCreated()) {
        return;
      }
      await this.pollLive({ force });
      if (this.authFailed || this.isPaused()) {
        return;
      }
      if (force || this.summaryDue()) {
        await this.refreshSummary();
      }
    })();
    try {
      await this.cycling;
    } finally {
      this.cycling = null;
    }
  }

  summaryDue(maxAgeMs = summaryPeriodMs(this.config)) {
    // Half a timer tick early: the timer does not tick exactly on time.
    const margin = this.config.refreshIntervalMs / 2;
    // A fruitless attempt waits a period too: an outage must not cost 8 calls a cycle.
    const last = Math.max(this.summary?.at ?? -Infinity, this.summaryAttemptAt ?? -Infinity);
    return this.now() - last >= maxAgeMs - margin;
  }

  /**
   * The live power, unless read less than half an interval ago (`timer`) or
   * 90 % of an interval ago (`core`, the fallback). Never throws.
   */
  async pollLive({ force = false, source = 'timer' } = {}) {
    if (this.liveRun) {
      return this.liveRun;
    }
    if (!this.client || this.authFailed || this.isPaused() || !this.account) {
      return undefined;
    }
    const interval = this.config.refreshIntervalMs;
    const early = source === 'core' ? interval * 0.1 : interval / 2;
    if (!force && this.lastLiveAt !== null && this.now() - this.lastLiveAt < interval - early) {
      logger.debug(`Live power read ${this.now() - this.lastLiveAt} ms ago, skipped`);
      return undefined;
    }
    this.lastLiveAt = this.now();
    this.liveRun = this.readLive();
    try {
      return await this.liveRun;
    } finally {
      this.liveRun = null;
    }
  }

  async readLive() {
    const ids = this.ids();
    let live;
    let online;
    try {
      live = { ...parseInstant(await this.client.instant(), this.now()), at: this.now() };
      if (live.ageMs !== null) {
        online = live.ageMs <= OFFLINE_AFTER_MS;
      } else {
        // An answer without age nor time of reading proves nothing.
        online = live.power === null ? this.online : true;
      }
      if (online === true) {
        this.lastFreshAt = this.now();
      }
    } catch (err) {
      if (!(err instanceof EfergyHubError)) {
        await this.handleError(err);
        return;
      }
      // The cloud answers but cannot reach the hub: offline once no fresh
      // reading came for the offline delay, as promised to the user.
      live = { power: null, readingAt: this.live?.readingAt ?? null, ageMs: null, at: this.now() };
      const fresh = this.lastFreshAt !== null && this.now() - this.lastFreshAt < OFFLINE_AFTER_MS;
      online = fresh ? this.online : false;
    }
    await this.apiWorks();
    this.live = live;
    const states = online === null ? [] : [{ key: 'online', state: online ? 1 : 0 }];
    if (live.readingAt !== null) {
      states.push({ key: 'last_reading', text: formatLocal(live.readingAt) });
    }
    if (online && live.power !== null) {
      states.push({ key: 'power', state: round(live.power, 1) });
    }
    if (online && this.account.sensors.length > 1) {
      states.push(...(await this.readSensors()));
    }
    logger.debug(
      `Live: ${states.map(({ key, state, text }) => `${key}=${state ?? text}`).join(' ')}`,
    );
    await this.publish(
      states.map(({ key, state, text }) => ({
        device_feature_external_id: ids.feature(key),
        ...(text === undefined ? { state } : { text }),
      })),
    );
    await this.fireTriggers(online, live);
  }

  /** The power of each sensor; a stale sensor publishes nothing. */
  async readSensors() {
    let sensors;
    try {
      sensors = parseSensors(await this.client.currentValues());
    } catch (err) {
      if (err instanceof EfergyAuthError || err instanceof EfergyRateLimitError) {
        await this.handleError(err);
      } else {
        this.issues.fail('sensors', `Sensor powers not read (${err.message})`);
      }
      return [];
    }
    this.issues.recover('sensors', 'Sensor powers read again');
    const known = new Set(this.account.sensors.map((sensor) => sensor.sid));
    const states = [];
    for (const sensor of sensors) {
      if (!known.has(sensor.sid) || sensor.power === null) {
        continue;
      }
      if (sensor.ageMs !== null && sensor.ageMs > OFFLINE_AFTER_MS) {
        continue;
      }
      states.push({ key: sensorKey(sensor.sid), state: round(sensor.power, 1) });
    }
    return states;
  }

  async fireTriggers(online, live) {
    if (online === null) {
      return;
    }
    const device = this.ids().device;
    const previous = this.online;
    this.online = online;
    if (previous === true && online === false) {
      const minutes =
        live.ageMs !== null
          ? Math.round(live.ageMs / 60_000)
          : live.readingAt !== null
            ? Math.max(0, Math.round((this.now() - live.readingAt) / 60_000))
            : null;
      logger.info('The Efergy hub stopped sending readings');
      await this.sceneEvent(OFFLINE_TRIGGER, {
        device,
        last_reading: live.readingAt !== null ? formatLocal(live.readingAt) : null,
        minutes_without_reading: minutes,
      });
    } else if (previous === false && online === true) {
      logger.info('The Efergy hub sends readings again');
    }
    if (!online) {
      return;
    }
    for (const level of this.thresholds.update(live.power)) {
      await this.sceneEvent(POWER_TRIGGER, {
        device,
        threshold: String(level),
        threshold_w: level,
        power_w: round(live.power, 1),
      });
    }
  }

  async sceneEvent(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.issues.recover('gladys-events', 'Gladys accepts the scene events again');
    } catch (err) {
      this.issues.fail('gladys-events', `Gladys refused a scene event (${err.message})`);
    }
  }

  /** The totals, read again; concurrent callers share one run. Never throws. */
  async refreshSummary() {
    if (!this.client || this.authFailed || this.isPaused() || !this.account) {
      return undefined;
    }
    if (!this.summaryRun) {
      this.summaryRun = this.readSummary().finally(() => {
        this.summaryRun = null;
      });
    }
    return this.summaryRun;
  }

  /** The totals, from the cache when younger than `maxAgeMs`. */
  async totals({ maxAgeMs = summaryPeriodMs(this.config) } = {}) {
    const last = Math.max(this.summary?.at ?? -Infinity, this.summaryAttemptAt ?? -Infinity);
    if (this.now() - last < maxAgeMs) {
      return this.summary;
    }
    if (this.client && !this.authFailed && !this.isPaused() && this.account) {
      await this.refreshSummary();
    }
    return this.summary;
  }

  async readSummary() {
    this.summaryAttemptAt = this.now();
    // A figure skipped this time keeps its last known value, for a day at
    // most: a tariff removed in Engage must not leave a cost forever.
    const values = Object.fromEntries(
      Object.entries(this.summary?.values ?? {}).filter(
        ([key]) => this.now() - (this.valueTimes.get(key) ?? -Infinity) < KEEP_SKIPPED_MS,
      ),
    );
    const set = (key, value) => {
      values[key] = round(value);
      this.valueTimes.set(key, this.now());
    };
    const calls = [
      ...PERIODS.map((period) => [`energy_${period}`, () => this.client.energy(period)]),
      ...PERIODS.map((period) => [`cost_${period}`, () => this.client.cost(period)]),
      ['forecast', () => this.client.forecast()],
      ['budget', () => this.client.budget()],
    ];
    let answered = 0;
    for (const [key, call] of calls) {
      let body;
      try {
        body = await call();
      } catch (err) {
        // One figure Engage does not give (no tariff, no budget, the hub
        // not answering for it): the others still come.
        const partial =
          err instanceof EfergyHubError ||
          (err instanceof EfergyError &&
            !(err instanceof EfergyAuthError) &&
            !(err instanceof EfergyRateLimitError) &&
            err.status !== undefined &&
            err.status < 500);
        if (partial) {
          logger.debug(`${key} not read (${err.message})`);
          continue;
        }
        // A refused call (network, quota): the next cycle tries again, no wait.
        this.summaryAttemptAt = null;
        await this.handleError(err);
        return;
      }
      answered += 1;
      if (key === 'forecast') {
        const forecast = parseForecast(body);
        set('forecast_energy_month', forecast.energy);
        set('forecast_cost_month', forecast.cost);
      } else if (key === 'budget') {
        set('budget_month', parseBudget(body).monthly);
      } else {
        const sum = parseSum(body);
        set(key, sum.value);
        if (key.startsWith('cost_')) {
          this.checkCurrency(sum.units);
        }
      }
    }
    if (answered === 0) {
      return;
    }
    await this.apiWorks();
    this.summary = { at: this.now(), values };
    await this.publishSummary();
  }

  checkCurrency(units) {
    if (this.currencyWarned || !units || units === this.config.currency) {
      return;
    }
    this.currencyWarned = true;
    logger.info(
      `Efergy computes the costs in ${units.slice(0, 8)}, the configuration shows ${this.config.currency}`,
    );
  }

  async publishSummary() {
    if (!this.summary || !this.isCreated()) {
      return;
    }
    const ids = this.ids();
    const states = SUMMARY_KEYS.filter((key) => typeof this.summary.values[key] === 'number').map(
      (key) => ({
        device_feature_external_id: ids.feature(key),
        state: this.summary.values[key],
      }),
    );
    await this.publish(states);
  }

  async publish(states) {
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: STATE_HEARTBEAT_MS });
      this.issues.recover('gladys-states', 'Gladys accepts the states again');
    } catch (err) {
      this.issues.fail('gladys-states', `Gladys refused the states (${err.message})`);
    }
  }

  /** The core's onPoll (fallback): reads unless the timer just did. */
  async pollFromCore(device) {
    if (!this.findAccount(device.external_id)) {
      logger.debug(`onPoll ignored for ${device.external_id}`);
      return;
    }
    await this.pollLive({ source: 'core' });
  }

  /** The household was just added (or updated): send every state now, nudge the widget. */
  async onDeviceCreated(device) {
    if (this.findAccount(device.external_id)) {
      await this.pollLive({ force: true });
      if (this.summary) {
        await this.publishSummary();
      } else {
        await this.refreshSummary();
      }
    }
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  // --- Errors and connection status --------------------------------------------

  async handleError(err) {
    if (err instanceof EfergyAuthError) {
      this.authFailed = true;
      this.stopTimer();
      this.issues.fail(
        'auth',
        'Efergy refused the token: no more requests until the configuration changes',
        'error',
      );
      await this.setStatus(false, 'auth');
      return;
    }
    if (err instanceof EfergyRateLimitError) {
      let delay;
      if (err.daily) {
        delay = Math.min(DAILY_LIMIT_PAUSE_MS * 2 ** this.dailyStep, MAX_DAILY_LIMIT_PAUSE_MS);
        this.dailyStep += 1;
      } else {
        const interval = this.config.refreshIntervalMs;
        const backoff = Math.min(interval * 2 ** (this.backoffStep + 1), MAX_BACKOFF_MS);
        delay = Math.min(Math.max(err.retryAfterMs ?? backoff, interval), MAX_DAILY_LIMIT_PAUSE_MS);
        this.backoffStep += 1;
      }
      this.pausedUntil = this.now() + delay;
      this.issues.fail(
        'rate',
        `${err.message}: requests paused for ${Math.round(delay / 60_000)} min`,
      );
      await this.setStatus(false, err.daily ? 'dailyLimit' : 'rateLimited');
      this.schedule();
      return;
    }
    this.issues.fail('api', `${err.message}: new attempt at the next refresh`);
    await this.setStatus(false, 'unreachable');
  }

  async apiWorks() {
    this.backoffStep = 0;
    this.dailyStep = 0;
    this.issues.recover('auth', 'Efergy accepts the token again');
    this.issues.recover('rate', 'Efergy accepts requests again');
    this.issues.recover('api', 'Efergy reachable again');
    await this.setStatus(true);
  }

  async setStatus(connected, reason) {
    const key = connected ? 'ok' : reason;
    if (this.status === key) {
      return;
    }
    this.status = key;
    try {
      if (connected) {
        await this.gladys.setConnectionStatus(true);
      } else {
        await this.gladys.setConnectionStatus(false, CONNECTION_TEXT[reason]);
      }
    } catch (err) {
      // Gladys unreachable: sent again on the next change of status.
      this.status = null;
      logger.debug(`Connection status not sent (${err.message})`);
    }
  }

  // --- Configuration-screen action -----------------------------------------------

  /** "Test the connection": reads the household now, whatever the pace. */
  async testConnection() {
    if (!this.client) {
      return { ok: false, reason: 'missing' };
    }
    if (this.isPaused()) {
      return { ok: false, reason: this.status === 'dailyLimit' ? 'dailyLimit' : 'rateLimited' };
    }
    this.authFailed = false;
    const found = await this.discover();
    if (!found) {
      return { ok: false, reason: this.authFailed ? 'auth' : (this.status ?? 'unreachable') };
    }
    this.schedule();
    return { ok: true, account: this.account };
  }
}

const sensorIds = (account) => account.sensors.map((sensor) => sensor.sid).join(',');
