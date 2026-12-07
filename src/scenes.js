// -----------------------------------------------------------------------------
// Scene action (manifest `scene_actions`, Gladys 5.1+): `energy_report`.
//
// Reads the totals of the household (a minute old at most) and hands them to
// the next steps of the scene: numbers to test with "Continue only if" (the
// share of the monthly budget spent, the forecast of the month), and a
// ready-made sentence for a message. A scene action does not receive the
// user's language: the sentence follows the `language` of the configuration.
// -----------------------------------------------------------------------------

export const SCENE_TEXT = {
  en: {
    today: (energy, cost) =>
      cost === null ? `Today: ${energy} kWh.` : `Today: ${energy} kWh (${cost}).`,
    month: (energy, cost) =>
      cost === null ? `This month: ${energy} kWh.` : `This month: ${energy} kWh (${cost}).`,
    forecast: (cost) => `Month forecast: ${cost}.`,
    budget: (percent) => `${percent} % of the budget spent.`,
    unknown: 'This device is not the household of the Efergy account.',
    unavailable: 'The Efergy totals are not available right now.',
  },
  fr: {
    today: (energy, cost) =>
      cost === null ? `Aujourd’hui : ${energy} kWh.` : `Aujourd’hui : ${energy} kWh (${cost}).`,
    month: (energy, cost) =>
      cost === null ? `Ce mois-ci : ${energy} kWh.` : `Ce mois-ci : ${energy} kWh (${cost}).`,
    forecast: (cost) => `Prévision du mois : ${cost}.`,
    budget: (percent) => `${percent} % du budget dépensé.`,
    unknown: 'Cet appareil n’est pas le foyer du compte Efergy.',
    unavailable: 'Les totaux Efergy ne sont pas disponibles pour le moment.',
  },
  de: {
    today: (energy, cost) =>
      cost === null ? `Heute: ${energy} kWh.` : `Heute: ${energy} kWh (${cost}).`,
    month: (energy, cost) =>
      cost === null ? `Diesen Monat: ${energy} kWh.` : `Diesen Monat: ${energy} kWh (${cost}).`,
    forecast: (cost) => `Monatsprognose: ${cost}.`,
    budget: (percent) => `${percent} % des Budgets verbraucht.`,
    unknown: 'Dieses Gerät ist nicht der Haushalt des Efergy-Kontos.',
    unavailable: 'Die Efergy-Summen sind gerade nicht verfügbar.',
  },
  es: {
    today: (energy, cost) =>
      cost === null ? `Hoy: ${energy} kWh.` : `Hoy: ${energy} kWh (${cost}).`,
    month: (energy, cost) =>
      cost === null ? `Este mes: ${energy} kWh.` : `Este mes: ${energy} kWh (${cost}).`,
    forecast: (cost) => `Previsión del mes: ${cost}.`,
    budget: (percent) => `${percent} % del presupuesto gastado.`,
    unknown: 'Este dispositivo no es el hogar de la cuenta Efergy.',
    unavailable: 'Los totales de Efergy no están disponibles en este momento.',
  },
};

const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

export function formatNumber(value, language) {
  return new Intl.NumberFormat(LOCALES[language] ?? 'en-GB', {
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatMoney(value, currency, language) {
  return new Intl.NumberFormat(LOCALES[language] ?? 'en-GB', {
    style: 'currency',
    currency,
  }).format(value);
}

/** The share of the monthly budget spent, in %, or null without budget. */
export function budgetUsed(values) {
  const { cost_month: cost, budget_month: budget } = values;
  if (typeof cost !== 'number' || typeof budget !== 'number' || budget <= 0) {
    return null;
  }
  return Math.round((cost / budget) * 1000) / 10;
}

/** The sentence of the totals, in one language. */
export function summarySentence(values, { language, currency }) {
  const text = SCENE_TEXT[language] ?? SCENE_TEXT.en;
  const money = (value) =>
    typeof value === 'number' ? formatMoney(value, currency, language) : null;
  const parts = [];
  if (typeof values.energy_day === 'number') {
    parts.push(text.today(formatNumber(values.energy_day, language), money(values.cost_day)));
  }
  if (typeof values.energy_month === 'number') {
    parts.push(text.month(formatNumber(values.energy_month, language), money(values.cost_month)));
  }
  if (typeof values.forecast_cost_month === 'number') {
    parts.push(text.forecast(money(values.forecast_cost_month)));
  }
  const used = budgetUsed(values);
  if (used !== null) {
    parts.push(text.budget(formatNumber(used, language)));
  }
  return parts.join(' ');
}

/**
 * @param {import('./hub.js').EfergyHub} hub
 * @param {{ fields: { device?: string } }} request
 */
export async function energyReport(hub, { fields }) {
  const language = hub.config?.language ?? 'fr';
  const text = SCENE_TEXT[language] ?? SCENE_TEXT.en;
  if (!hub.findAccount(fields?.device)) {
    throw new Error(text.unknown);
  }
  // A scene wants current figures: totals a minute old at most.
  const summary = await hub.totals({ maxAgeMs: 60_000 });
  const values = summary?.values ?? {};
  if (typeof values.energy_day !== 'number' && typeof values.energy_month !== 'number') {
    throw new Error(text.unavailable);
  }
  const outputs = {
    energy_today_kwh: values.energy_day,
    cost_today: values.cost_day,
    energy_month_kwh: values.energy_month,
    cost_month: values.cost_month,
    forecast_cost_month: values.forecast_cost_month,
    budget_used_percent: budgetUsed(values),
    power_w: hub.online ? hub.live?.power : null,
  };
  return {
    ...Object.fromEntries(
      Object.entries(outputs).filter(
        ([, value]) => typeof value === 'number' && Number.isFinite(value),
      ),
    ),
    summary: summarySentence(values, { language, currency: hub.config.currency }),
  };
}

export const SCENE_ACTIONS = {
  energy_report: (hub, request) => energyReport(hub, request),
};
