import { entityTranslations } from './ha-translations.js';
import { send } from './ha.svelte.js';
import { detectLanguage } from './messages.js';

let words = $state.raw(entityTranslations());
let request = 0;

// The ingress websocket can belong to the supervisor. Read the actual user's
// frontend preference from the same-origin HA shell before the system default.
let system = {};
export function detectUserLanguage(config = system) {
  system = config;
  let lang;
  try {
    const hass = window.parent.document.querySelector('home-assistant')?.hass;
    lang = hass?.locale?.language || hass?.language;
  } catch { /* Cross-origin embedding. */ }
  if (!lang) {
    try {
      const stored = localStorage.getItem('selectedLanguage');
      lang = stored?.startsWith('"') ? JSON.parse(stored) : stored;
    } catch { /* No local storage in some webviews. */ }
  }
  detectLanguage(lang || config.language, config.country);
}

export async function loadTranslations(language) {
  const id = ++request;
  words = entityTranslations();
  try {
    const result = await send({ type: 'frontend/get_translations', language, category: 'entity_component' });
    if (id === request) words = entityTranslations(result?.resources || {});
  } catch { /* Older HA versions may not supply these resources. */ }
}

export const stateWord = (domain, deviceClass, state) => words.state(domain, deviceClass, state);
export const attrName = (domain, attr, deviceClass) => words.attribute(domain, attr, deviceClass);
export const attrWord = (domain, attr, value, deviceClass) => words.value(domain, attr, value, deviceClass);
