import { tr } from './messages.js';
// Entity names as Home Assistant 2026.11 builds them ("Name it once"): from the
// entity's own name and its device's, out of the entity and device registries, the
// way Home Assistant's frontend does. An entity with no name of its own (the device's
// main entity) is named after its device. The friendly_name attribute, which Home
// Assistant is phasing out, is only used on older Home Assistant and for entities
// that aren't in the registry (see name() in entity.js).
//
// The same registry reads also give each entity's area, for cards that work by area
// (the Area status card): areaRegistry() below, rebuilt when a registry changes.
import { SvelteMap } from 'svelte/reactivity';
import { conn, send, subscribe, onConnect } from './ha.svelte.js';

const ents = new SvelteMap(); // entity_id → { en, di, np }
const devs = new SvelteMap(); // device id → { name, np, via }
// Areas, and which entities are in each (an entity's own area, else its device's).
let areas = $state.raw({ ready: false, areas: [], byArea: new Map(), hidden: new Set(), error: '' });

// Named by parts from 2026.11; before that the registry's names don't add up the same way.
const byParts = () => {
  const [y, m] = String(conn.haVersion || '').split('.').map(Number);
  return y > 2026 || (y === 2026 && m >= 11);
};

let timer;
async function load() {
  try {
    const [e, d, a] = await Promise.all([send({ type: 'config/entity_registry/list_for_display' }), send({ type: 'config/device_registry/list' }), send({ type: 'config/area_registry/list' })]);
    ents.clear();
    for (const x of e?.entities || []) ents.set(x.ei, { en: x.en, di: x.di, np: x.np });
    devs.clear();
    const devArea = new Map();
    for (const x of d || []) {
      devs.set(x.id, { name: (x.name_by_user || x.name || '').trim(), np: x.next_name_part, via: x.via_device_id });
      if (x.area_id) devArea.set(x.id, x.area_id);
    }
    // list_for_display leaves out disabled entities and flags hidden ones (hb).
    const byArea = new Map(), hidden = new Set();
    for (const x of e?.entities || []) {
      if (x.hb) { hidden.add(x.ei); continue; }
      const area = x.ai || (x.di && devArea.get(x.di));
      if (area) (byArea.get(area) || byArea.set(area, []).get(area)).push(x.ei);
    }
    for (const list of byArea.values()) list.sort();
    areas = { ready: true, areas: (a || []).map((x) => ({ area_id: x.area_id, name: x.name })), byArea, hidden, error: '' };
  } catch (err) {
    console.warn('registries', err);
    if (!areas.ready) areas = { ...areas, error: tr("Could not read Home Assistant areas. Retry or select entities manually.") };
  }
}
/** Areas and the entities in each, as read from Home Assistant (reactive). */
export const areaRegistry = () => areas;
/** Every entity id in Home Assistant's registry (reactive; empty until it's read). */
export const registryIds = () => [...ents.keys()];
/** The other entities on the same device as `id`, from Home Assistant's registry ([] until it's read). */
export function deviceSiblings(id) {
  const d = ents.get(id)?.di;
  return d ? [...ents].filter(([, v]) => v.di === d).map(([k]) => k) : [];
}
export const reloadRegistries = load;
const later = () => { clearTimeout(timer); timer = setTimeout(load, 1500); };
onConnect(load);
// Renames in Home Assistant show up without a reload.
subscribe({ type: 'subscribe_events', event_type: 'entity_registry_updated' }, later);
subscribe({ type: 'subscribe_events', event_type: 'device_registry_updated' }, later);
subscribe({ type: 'subscribe_events', event_type: 'area_registry_updated' }, later);

/** The name Home Assistant shows for an entity, or undefined to fall back on friendly_name. */
export function haName(id) {
  if (!byParts()) return undefined;
  const e = id && ents.get(id);
  if (!e) return undefined;
  const own = e.en || undefined;
  const dev = e.di ? devs.get(e.di) : undefined;
  const device = dev && (e.np === 'device' || !own) ? dev.name : undefined;
  const parent = e.np === 'device' && dev?.np === 'parent_device' && dev.via ? devs.get(dev.via)?.name : undefined;
  return [parent, device, own].filter(Boolean).join(' ') || undefined;
}
