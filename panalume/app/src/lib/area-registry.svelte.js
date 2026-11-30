// The Area status card's view of Home Assistant's areas: shared with the entity names
// (lib/names.svelte.js), which reads the registries once and keeps them live, so there's
// no second copy of the registries or of their subscriptions.
import { areaRegistry as current, reloadRegistries } from './names.svelte.js';

export const areaRegistry = {
  get ready() { return current().ready; },
  get areas() { return current().areas; },
  get byArea() { return current().byArea; },
  get hidden() { return current().hidden; },
  get error() { return current().error; },
  get loading() { return false; },
};
export const loadAreaRegistry = () => reloadRegistries();
// Kept so the card and its editor read the same way; the names module is always loaded.
export function useAreaRegistry() {}
