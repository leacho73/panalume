// English source messages are also the fallback dictionary. Only pass app-owned
// messages here. Names from the dashboard or HA belong in parameters.
import { writable, fromStore } from 'svelte/store';
import en from './locales/en.json' with { type: 'json' };
import es from './locales/es.json' with { type: 'json' };

export const languages = { en: 'English', es: 'Español' };
const dictionaries = { en, es };
const storageKey = 'panalume.language';
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const valid = (value) => own(languages, value) ? value : '';
function saved() {
  try { return valid(localStorage.getItem(storageKey)); } catch { return ''; }
}

export function resolveLocale(language, country) {
  try {
    const tag = Intl.getCanonicalLocales(String(language || 'en').replace(/_/g, '-'))[0] || 'en';
    return /^[a-z]{2}$/i.test(country) && !tag.includes('-') ? tag + '-' + country.toUpperCase() : tag;
  } catch { return 'en'; }
}

const preference = writable(saved());
const selected = fromStore(preference);
const detected = writable('en');
const automatic = fromStore(detected);
export const override = () => selected.current;
export const locale = () => override() || automatic.current;
export const language = () => locale().split('-')[0];
export const detectLanguage = (lang, country) => detected.set(resolveLocale(lang, country));

export function setLanguage(value) {
  const next = valid(value);
  preference.set(next);
  try {
    if (next) localStorage.setItem(storageKey, next);
    else localStorage.removeItem(storageKey);
  } catch { /* Storage is optional in embedded browsers. */ }
}

export function fixed(value, digits) {
  if (value == null) return undefined;
  if (!Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function tr(message, params = {}) {
  const dict = dictionaries[language()] || en;
  const fallback = own(en, message) ? en[message] : message;
  let text = (own(dict, message) && dict[message]) || fallback;
  if (typeof text === 'object') {
    const form = new Intl.PluralRules(locale()).select(params.count);
    text = text[form] || text.other || fallback[form] || fallback.other || message;
  }
  if (!text.includes('{')) return text;
  return text.replace(/\{(\w+)\}/g, (token, key) => {
    if (!own(params, key)) return token;
    const value = params[key];
    return typeof value === 'number' ? value.toLocaleString(locale()) : String(value);
  });
}
