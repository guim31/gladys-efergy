// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `efergy_overview`.
//
// The household at a glance: live power and energy of the day (tiles bound to
// the features, they follow the published states), the costs of the day and
// of the month, the forecast of the month, the monthly budget as a gauge, and
// whether the hub sends readings. Every optional block can be hidden in the
// widget settings (`hide`).
//
// Budget (8 components, 2 texts, 6 tiles, 1 status): one caption, up to six
// tiles, one status list. No button: the integration is read only.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { CURRENCY_SYMBOLS } from './config.js';
import { NAMES } from './devices.js';
import { WIDGET_KEY, formatLocal } from './hub.js';
import { budgetUsed } from './scenes.js';

export const HIDE_OPTIONS = ['costs', 'forecast', 'budget', 'status'];

export const TEXT = {
  pick: {
    en: 'Choose the Efergy household in the settings of this widget.',
    fr: 'Choisissez le foyer Efergy dans les réglages de ce widget.',
    de: 'Wähle in den Einstellungen dieses Widgets den Efergy-Haushalt aus.',
    es: 'Elija el hogar Efergy en la configuración de este widget.',
  },
  unknown: {
    en: 'This device is not the household of the Efergy account any more.',
    fr: 'Cet appareil n’est plus le foyer du compte Efergy.',
    de: 'Dieses Gerät ist nicht mehr der Haushalt des Efergy-Kontos.',
    es: 'Este dispositivo ya no es el hogar de la cuenta Efergy.',
  },
  budget: { en: 'Budget', fr: 'Budget', de: 'Budget', es: 'Presupuesto' },
  forecast: { en: 'Forecast', fr: 'Prévision', de: 'Prognose', es: 'Previsión' },
  hub: { en: 'Hub', fr: 'Hub', de: 'Hub', es: 'Hub' },
  online: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  waiting: { en: 'Waiting', fr: 'En attente', de: 'Ausstehend', es: 'En espera' },
};

const t = (text, language) => text[language] ?? text.en;

const hiddenSet = (value) =>
  new Set((Array.isArray(value) ? value : []).filter((item) => HIDE_OPTIONS.includes(item)));

/**
 * The content of the widget.
 * @param {import('./hub.js').EfergyHub} hub
 * @param {{ settings?: object, language?: string }} request
 */
export async function widgetContent(hub, { settings = {}, language = 'en' } = {}) {
  const lang = ['en', 'fr', 'de', 'es'].includes(language) ? language : 'en';
  if (!settings.device) {
    return { ttl_seconds: 300, components: [{ type: 'text', text: t(TEXT.pick, lang) }] };
  }
  const account = hub.findAccount(settings.device);
  if (!account) {
    return { ttl_seconds: 300, components: [{ type: 'text', text: t(TEXT.unknown, lang) }] };
  }
  const hide = hiddenSet(settings.hide);
  const ids = hub.ids();
  const names = NAMES[lang];
  const symbol = CURRENCY_SYMBOLS[hub.config.currency] ?? '';
  // The name given in Gladys, kept up to date by the SDK.
  const created = (hub.gladys.devices ?? []).find((device) => device.external_id === ids.device);
  const components = [{ type: 'text', variant: 'caption', text: created?.name ?? 'Efergy' }];
  const bound = (key, icon) => ({
    type: 'value',
    label: names[key],
    device_feature: ids.feature(key),
    icon,
  });

  components.push(bound('power', 'zap'), bound('energy_day', 'activity'));
  if (!hide.has('costs')) {
    components.push(bound('cost_day', 'credit-card'), bound('cost_month', 'calendar'));
  }
  if (!hide.has('forecast')) {
    components.push({
      ...bound('forecast_cost_month', 'trending-up'),
      label: t(TEXT.forecast, lang),
    });
  }
  if (!hide.has('budget')) {
    const summary = await hub.totals();
    const values = summary?.values ?? {};
    const used = budgetUsed(values);
    if (used !== null) {
      components.push({
        type: 'gauge',
        label: t(TEXT.budget, lang),
        value: values.cost_month,
        min: 0,
        max: values.budget_month,
        unit: symbol,
        color:
          used >= 100
            ? WIDGET_COLORS.DANGER
            : used >= 80
              ? WIDGET_COLORS.WARNING
              : WIDGET_COLORS.SUCCESS,
      });
    }
  }
  if (!hide.has('status')) {
    const items = [];
    items.push(
      hub.online === null
        ? { label: t(TEXT.hub, lang), value: t(TEXT.waiting, lang), color: WIDGET_COLORS.NEUTRAL }
        : {
            label: t(TEXT.hub, lang),
            value: t(hub.online ? TEXT.online : TEXT.offline, lang),
            color: hub.online ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
          },
    );
    if (hub.live?.readingAt) {
      items.push({
        label: names.last_reading,
        value: formatLocal(hub.live.readingAt),
        icon: 'clock',
      });
    }
    components.push({ type: 'status', items });
  }
  // The totals move every 10 minutes; the bound tiles follow each reading.
  return { ttl_seconds: 120, components };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    get: (hub, request) => widgetContent(hub, request),
  },
};
