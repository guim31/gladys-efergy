// -----------------------------------------------------------------------------
// Parsers of the Engage answers, tolerant: a missing or malformed value is
// null, never NaN, never a throw. Shapes taken from the recorded answers of
// the pyefergy tests (test/fixtures/efergy/README.md).
// -----------------------------------------------------------------------------

const number = (value) => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim().replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

// The household id ends up in Gladys external ids: refuse anything else.
const HID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const SID_PATTERN = /^[0-9]{1,20}$/;

export const isValidHid = (hid) => typeof hid === 'string' && HID_PATTERN.test(hid);

/**
 * getStatus: the household and its hubs.
 * @returns {{ hid: string|null, hubs: { mac: string, online: boolean, type: string, version: string, seenAt: number|null }[] }}
 */
export function parseStatus(body) {
  const hid = isValidHid(body?.hid) ? body.hid : null;
  const hubs = (Array.isArray(body?.listOfMacs) ? body.listOfMacs : [])
    .filter((hub) => hub && typeof hub === 'object')
    .map((hub) => ({
      mac: typeof hub.mac === 'string' ? hub.mac : '',
      online: hub.status === 'on',
      type: typeof hub.type === 'string' ? hub.type : '',
      version: typeof hub.version === 'string' ? hub.version : '',
      seenAt: number(hub.ts) === null ? null : number(hub.ts) * 1000,
    }));
  return { hid, hubs };
}

// The power channels: PWER (consumption), PWER_GAC (generation). The other
// channels (gas, temperature) are not read.
export const POWER_CHANNELS = { PWER: 'consumption', PWER_GAC: 'generation' };

/**
 * getCurrentValuesSummary: the last power of every sensor.
 * @returns {{ sid: string, channel: 'consumption'|'generation', power: number|null, ageMs: number|null }[]}
 */
export function parseSensors(body) {
  if (!Array.isArray(body)) {
    return [];
  }
  const seen = new Set();
  const sensors = [];
  for (const entry of body) {
    const sid = typeof entry?.sid === 'number' ? String(entry.sid) : entry?.sid;
    const channel = POWER_CHANNELS[entry?.cid];
    if (!channel || typeof sid !== 'string' || !SID_PATTERN.test(sid) || seen.has(sid)) {
      continue;
    }
    seen.add(sid);
    const point =
      Array.isArray(entry.data) && entry.data[0] ? Object.values(entry.data[0])[0] : null;
    const age = number(entry.age);
    sensors.push({
      sid,
      channel,
      power: number(point),
      ageMs: age === null ? null : age * 1000,
    });
  }
  return sensors.sort((a, b) => Number(a.sid) - Number(b.sid));
}

/**
 * getInstant: the power of the household (W), and how old it is.
 * `age` is in seconds, computed by Engage (no clock skew from the container).
 */
export function parseInstant(body, now) {
  const power = number(body?.reading);
  const at = number(body?.last_reading_time);
  const age = number(body?.age);
  const ageMs = age !== null ? age * 1000 : at !== null ? Math.max(0, now - at) : null;
  return { power, readingAt: at, ageMs };
}

/** getEnergy, getCost: { sum: "38.21", units: "kWh" | "GBP" }. */
export function parseSum(body) {
  return {
    value: number(body?.sum),
    units: typeof body?.units === 'string' ? body.units : null,
  };
}

/**
 * getForecast?period=month: { month_kwh: { estimate }, month_tariff: { estimate } }
 * (the shape of getEstCombined). A missing estimate is null.
 */
export function parseForecast(body) {
  return {
    energy: number(body?.month_kwh?.estimate),
    cost: number(body?.month_tariff?.estimate),
  };
}

/** getBudget: { status: "ok", monthly_budget: 250 }. 0 or less: no budget set. */
export function parseBudget(body) {
  const monthly = number(body?.monthly_budget);
  return { monthly: monthly !== null && monthly > 0 ? monthly : null };
}
