import { tr } from './messages.js';
import { param, parentHash } from './params.js';
import { toast, validEntityId } from './ha.svelte.js';
// Dashboard config: cards are defined once and placed on layouts. The main
// (tablet) layout is shown everywhere by default: desktop scales it, phone gets
// an automatic single-column reflow. Either can be switched to a custom layout.
// Each layout has a design width (the stage is scaled to fit the screen), an
// optional sidebar, and per-zone placements ('sidebar' or a view id).
import { reflow } from './reflow.js';
import { t, truthy, isTpl, rendered } from './tpl.js';
import { clientId } from './live.js';

export const DEVICES = {
  tablet: { get label() { return tr("Tablet"); }, width: 1280, sidebar: 300, display: 'width' },
  phone: { get label() { return tr("Phone"); }, width: 420, sidebar: 0, mode: 'auto', display: 'width' },
  desktop: { get label() { return tr("Desktop"); }, width: 1600, sidebar: 320, mode: 'same', display: 'actual' },
};
/** How a layout is sized on the screen. */
export const DISPLAYS = { get width() { return tr("Fill the screen width (scroll down)"); }, get screen() { return tr("Fit the whole view on screen (no scrolling — wall tablets)"); }, get actual() { return tr("Actual size, centred (big monitors)"); } };
export const MODES = { get same() { return tr("Same as tablet (scaled to fit)"); }, get auto() { return tr("Automatic (tablet layout in one column)"); }, get custom() { return tr("Its own layout"); } };
/** Short versions for the device picker at the bottom of the editor. */
export const MODE_SHORT = { get same() { return tr("same as tablet"); }, get auto() { return tr("automatic"); }, get custom() { return tr("own layout"); } };
export const GRID = 10;

const GOOGLE_INTER = 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap';

export const DEFAULT_THEME = {
  font: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  fontUrl: '', // Inter is built in (src/inter.css); a Google Fonts link here loads another font
  background: 'radial-gradient(1200px 800px at 10% -10%, #1d2a4a 0%, transparent 60%), radial-gradient(1000px 700px at 110% 110%, #2a1d3d 0%, transparent 55%), #0b0f17',
  text: '#eef2f8',
  muted: 'rgba(238,242,248,.6)',
  accent: '#7aa2ff',
  on: '#ffc861',
  cardBg: 'rgba(255,255,255,.06)',
  cardBorder: '1px solid rgba(255,255,255,.08)',
  cardRadius: 22,
  cardBlur: 18,
  cardShadow: '0 8px 30px rgba(0,0,0,.25)',
  cardPadding: 16,
  cardScale: 100,
  sidebarBg: 'rgba(255,255,255,.03)',
  customCss: '',
};

function uid() {
  return Math.random().toString(36).slice(2, 9);
}

function starter() {
  const views = [{ id: 'home', name: tr('Home'), icon: 'mdi:home' }];
  const cards = {
    clock: { id: 'clock', type: 'clock', props: { seconds: false, date: true }, style: { background: 'transparent', border: 'none', shadow: 'none' } },
    nav: { id: 'nav', type: 'nav', props: { direction: 'vertical' }, style: { background: 'transparent', border: 'none', shadow: 'none' } },
    welcome: { id: 'welcome', type: 'markdown', props: { content: tr('# Welcome\nTap **Edit** (top-right, or press **E**) to add cards, drag them anywhere and resize from the corner.\n\nAny text can be a template, e.g. `{{ states("sun.sun") }}`') }, style: {} },
  };
  const layouts = {};
  for (const [dev, d] of Object.entries(DEVICES)) {
    const side = d.sidebar > 0;
    layouts[dev] = {
      width: d.width,
      sidebar: { enabled: side, side: 'left', width: d.sidebar || 300 },
      zones: {
        sidebar: side ? [{ card: 'clock', x: 20, y: 30, w: d.sidebar - 40, h: 130 }, { card: 'nav', x: 20, y: 180, w: d.sidebar - 40, h: 200 }] : [],
        home: [
          ...(side ? [] : [{ card: 'clock', x: 20, y: 20, w: d.width - 40, h: 120 }]),
          { card: 'welcome', x: 20, y: side ? 20 : 160, w: Math.min(560, d.width - 40), h: 200 },
        ],
      },
    };
  }
  return { version: 1, theme: { ...DEFAULT_THEME }, views, cards, layouts };
}

export function detectDevice() {
  const q = param('device');
  if (q && DEVICES[q]) return q;
  const saved = screenDevice();
  if (saved && DEVICES[saved]) return saved;
  const w = Math.min(innerWidth, window.screen.width || innerWidth);
  if (w < 700) return 'phone';
  // Touch-only screens are tablets whatever their reported width (high-DPI
  // tablets can report 1400+ CSS px). Anything with a mouse is a desktop.
  const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  if (touchOnly || (matchMedia('(pointer: coarse)').matches && w <= 1400)) return 'tablet';
  return 'desktop';
}

export const app = $state({
  // False for Home Assistant users who aren't admins: they can use the dashboard but not edit it.
  canEdit: true,
  config: null,
  device: detectDevice(),
  view: (location.hash.slice(1) || 'home'),
  editing: false,
  selected: null, // { zone, index } — the primary selected card
  multi: [], // extra indices selected (shift/ctrl-click or drag-select)
  single: false, // edit one card of a group on its own
  popup: null, // { cardId } | { entity }
  dirty: false,
  saving: false,
  panel: null, // 'card' | 'theme' | 'views' | 'add'
  // Which edge the editor panel docks to: 'left' | 'right' | 'bottom', or '' for automatic (right, or bottom on narrow screens).
  panelSide: (() => { try { const s = localStorage.getItem('hd-panel-side'); return ['left', 'right', 'bottom'].includes(s) ? s : ''; } catch { return ''; } })(),
});

/** Dock the editor panel to the left, right or bottom edge (remembered on this device). */
export function setPanelSide(side) {
  app.panelSide = ['left', 'right', 'bottom'].includes(side) ? side : '';
  try { localStorage.setItem('hd-panel-side', app.panelSide); } catch {}
}

/** A card its "Visible when" template currently hides. */
export const cardHidden = (c) => !!c?.visible && !truthy(t(c.visible, { entity_id: c.props?.entity }));

/** This device lays the dashboard out right down to the bottom screen edge,
 *  under the iPad / iPhone home bar, instead of keeping clear of it (Layout tab).
 *  Never while editing: the toolbar docks along the bottom then. */
export const fillsBottom = () => !!app.config?.layouts[app.device]?.fill_bottom && !app.editing;

/** The layout a device actually shows (main, a reflow of main, or its own). */
export function layout(dev = app.device) {
  const ls = app.config.layouts;
  const l = ls[dev];
  if (dev === 'tablet' || l.mode === 'custom') return l;
  if (l.mode === 'same') return ls.tablet;
  // Outside editing, hidden cards are left out of the automatic phone layout, so
  // the rest close up (and small cards re-pair) instead of leaving gaps.
  return reflow(ls.tablet, l.width, app.config.views, app.config.cards, app.editing ? null : (p) => cardHidden(app.config.cards[p.card]), !!l.pin_nav);
}

/** Which stored layout edits on this device go to. */
export const editTarget = (dev = app.device) => (dev === 'tablet' || app.config.layouts[dev].mode === 'custom' ? dev : app.config.layouts[dev].mode === 'same' ? 'tablet' : null);

/** An automatic layout becomes custom the moment it's edited. */
export function ensureEditable() {
  if (editTarget() !== null) return;
  const l = app.config.layouts[app.device];
  const r = layout();
  app.config.layouts[app.device] = { ...r, width: l.width, mode: 'custom', display: l.display };
  toast(tr("{value1} layout is now custom — switch back to automatic in Layout", { value1: DEVICES[app.device].label }));
}

export function setMode(dev, mode) {
  const l = app.config.layouts[dev];
  if (mode === 'custom' && l.mode !== 'custom') {
    const r = $state.snapshot(layout(dev));
    app.config.layouts[dev] = { ...r, width: l.mode === 'same' ? r.width : l.width, mode: 'custom', display: l.display };
  } else {
    app.config.layouts[dev] = { width: DEVICES[dev].width, mode, display: l.display, sidebar: { enabled: false, side: 'left', width: 300 }, zones: { sidebar: [] } };
  }
  app.selected = null;
  changed();
}

export async function load() {
  let cfg = null;
  try {
    cfg = await fetch('api/config', { cache: 'no-store' }).then((r) => r.json());
  } catch {}
  init(cfg ?? starter());
}

/** Another screen saved: pick up its layout unless we're editing here. */
export async function reloadFromServer() {
  if (app.editing || app.dirty) return;
  try {
    const cfg = await fetch('api/config', { cache: 'no-store' }).then((r) => r.json());
    if (cfg && !app.editing && !app.dirty) init(cfg);
  } catch {}
}

export function importConfig(cfg) {
  init(cfg);
  changed();
}

let firstInit = true;
let homeView = null;
/** This screen's own view: ?view= if given, else the first view. */
// This screen's own home view, kept in this browser only (e.g. the kitchen tablet
// and the living-room tablet each going to their own view, in kiosk apps that
// can't add ?view= to the address).
export function screenHome() {
  try { return localStorage.getItem('hd-home-view') || ''; } catch { return ''; }
}
export function setScreenHome(id) {
  try { id ? localStorage.setItem('hd-home-view', id) : localStorage.removeItem('hd-home-view'); } catch {}
}
// Views this screen leaves out (Layout tab), kept in this browser only.
const leftOut = $state({ hidden: (() => { try { return JSON.parse(localStorage.getItem('hd-hidden-views') || '[]'); } catch { return []; } })() });
export const screenHidden = () => leftOut.hidden;
export function setScreenHidden(ids) {
  leftOut.hidden = ids;
  try { ids.length ? localStorage.setItem('hd-hidden-views', JSON.stringify(ids)) : localStorage.removeItem('hd-hidden-views'); } catch {}
}
// Whether a view is offered on this screen: not left out here, and its "Shown when"
// template (Views panel; it can use user / user_name) true. Undefined while that
// template is still on its way, which counts as hidden in menus. In edit mode every
// view is offered. This tidies what each screen offers; it isn't a lock.
export function viewOn(v) {
  if (app.editing) return true;
  if (!v || leftOut.hidden.includes(v.id)) return false;
  if (!v.visible) return true;
  const r = isTpl(v.visible) ? rendered(v.visible) : v.visible;
  return r === undefined ? undefined : !String(r).startsWith('⚠') && truthy(r);
}
export const shownViews = () => app.config.views.filter((v) => viewOn(v));
// The view this screen opens on and goes back to: ?view= in the address first, then
// this screen's own setting, then this device's Home view (Layout tab), then the first
// view; skipping views not offered on this screen.
export const startView = () => {
  const ok = (id) => !!id && viewOn(app.config.views.find((v) => v.id === id)) !== false;
  const own = app.config.layouts[app.device]?.home_view;
  return [homeView, screenHome(), own].find(ok) ?? shownViews()[0]?.id ?? app.config.views[0]?.id;
};
function init(cfg) {
  for (const [dev, d] of Object.entries(DEVICES)) {
    cfg.layouts[dev] ??= { width: d.width, sidebar: { enabled: false, side: 'left', width: 300 }, zones: { sidebar: [] } };
    cfg.layouts[dev].zones.sidebar ??= [];
    if (dev !== 'tablet') cfg.layouts[dev].mode ??= d.mode;
    cfg.layouts[dev].display ??= d.display;
  }
  cfg.theme = { ...DEFAULT_THEME, ...cfg.theme };
  // Inter used to load from Google Fonts by default; it's built in now.
  if (cfg.theme.fontUrl === GOOGLE_INTER) cfg.theme.fontUrl = '';
  for (const c of Object.values(cfg.cards)) normalise(c);
  app.config = cfg;
  lastSaved = JSON.stringify(cfg);
  // ?view= (a view's id or name) picks the starting view, e.g. upstairs tablets.
  if (firstInit) {
    const want = (param('view') || '').toLowerCase();
    const v = want && cfg.views.find((x) => x.id.toLowerCase() === want || String(x.name || '').toLowerCase() === want);
    homeView = v?.id ?? null;
    const own = [screenHome(), cfg.layouts[app.device]?.home_view].find((id) => id && cfg.views.some((x) => x.id === id));
    // A view named in Home Assistant's address (…/panalume#energy, e.g. a bookmark) opens that
    // view this time; the home view (for going back) stays as it is.
    const linked = (parentHash() || '').toLowerCase();
    const l = linked && cfg.views.find((x) => x.id.toLowerCase() === linked || String(x.name || '').toLowerCase() === linked);
    if (v) app.view = v.id;
    else if (l) app.view = l.id;
    else if (own) app.view = own;
  }
  firstInit = false;
  if (!cfg.views.some((v) => v.id === app.view)) app.view = cfg.views[0]?.id;
}

function normalise(c) {
  c.props ??= {};
  c.style ??= {};
  c.tap ??= {};
  c.hold ??= {};
  c.double_tap ??= {};
  // Cameras imported from ha-fusion were saved as "more-info"; they now open full screen.
  if (c.type === 'camera' && c.tap.action === 'more-info' && !c.tap.entity) delete c.tap.action;
  return c;
}

let saveTimer;
let lastSaved = '';
const undoStack = [];
export const undo = $state({ count: 0 });
export function changed() {
  if (app.config && editTarget() === 'phone') closeGaps(app.config.layouts.phone);
  app.dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 800);
}

export async function save() {
  clearTimeout(saveTimer);
  if (!app.canEdit) return;
  app.saving = true;
  const body = JSON.stringify($state.snapshot(app.config));
  try {
    const r = await fetch('api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Client': clientId }, body });
    if (!r.ok) throw new Error(tr("save failed"));
    if (lastSaved && lastSaved !== body) undoStack.push(lastSaved);
    if (undoStack.length > 50) undoStack.shift();
    undo.count = undoStack.length;
    lastSaved = body;
    app.dirty = false;
  } finally {
    app.saving = false;
  }
}

export async function undoLast() {
  if (app.dirty) await save();
  const prev = undoStack.pop();
  undo.count = undoStack.length;
  if (!prev) return;
  app.selected = null;
  app.config = JSON.parse(prev);
  lastSaved = prev;
  await fetch('api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Client': clientId }, body: prev });
}

// The layout this screen uses, chosen in the Layout tab and kept in this browser only
// ('' = work it out from the screen). For tablets detected as desktops, in kiosk apps
// that can't add ?device= to the address.
export function screenDevice() {
  try { return localStorage.getItem('hd-device') || ''; } catch { return ''; }
}
export function setScreenDevice(d) {
  try { d ? localStorage.setItem('hd-device', d) : localStorage.removeItem('hd-device'); } catch {}
  app.device = detectDevice();
  app.selected = null;
  app.multi = [];
}

// Views visited on this screen, newest last, for a Back button.
const visited = [];
/** A view's name for menus and messages; a view without one (icons or pictures only)
 *  gets "View 2" and so on, by its place in the list. */
export function viewName(v) {
  const n = typeof v?.name === 'string' ? v.name.trim() : '';
  return n || tr("View {value1}", { value1: app.config.views.indexOf(v) + 1 });
}

export function setView(id) {
  if (app.view && app.view !== id) {
    visited.push(app.view);
    if (visited.length > 20) visited.shift();
  }
  app.view = id;
  app.selected = null;
  app.multi = [];
  history.replaceState(null, '', '#' + id);
}

export function viewBack() {
  let id;
  while ((id = visited.pop()) && !app.config.views.some((v) => v.id === id));
  if (!id) return;
  setView(id);
  visited.pop(); // setView put the view we left on the list; Back again goes further back
}

export function zoneList(zone, l = layout()) {
  // Read back after creating it: the stored list is the state's own copy, not the [] put in.
  l.zones[zone] ??= [];
  return l.zones[zone];
}

/** Stored layouts that hold their own placements (main + any custom ones). */
const storedLayouts = () => Object.entries(app.config.layouts).filter(([dev, l]) => dev === 'tablet' || l.mode === 'custom').map(([, l]) => l);

export function selectedPlacement() {
  const s = app.selected;
  if (!s) return null;
  return layout().zones[s.zone]?.[s.index] || null;
}

export function selectedCard() {
  const p = selectedPlacement();
  return p ? app.config.cards[p.card] : null;
}

// New cards go on every stored layout (at the bottom), so they show on all devices,
// unless the Layout tab says "only the layout you're editing".
function placeEverywhere(cardId, zone, size) {
  ensureEditable();
  const here = layout();
  for (const l of app.config.new_cards === 'this' ? [here] : new Set([here, ...storedLayouts()])) {
    const z = zone === 'sidebar' && !l.sidebar.enabled ? app.view : zone;
    const list = zoneList(z, l);
    const y = list.reduce((m, p) => Math.max(m, p.y + p.h), 0) + GRID * 2;
    const w = Math.min(size.w, zoneWidth(z, l) - GRID * 4);
    list.push({ card: cardId, x: GRID * 2, y, w, h: size.h });
  }
  const list = zoneList(zone, here);
  app.selected = { zone, index: list.length - 1 };
  app.multi = [];
}

export function addCard(type, meta, zone = app.view) {
  const id = uid();
  // Auto-filled entity IDs that aren't valid (e.g. a device that isn't there) are left blank.
  const auto = Object.fromEntries(Object.entries(meta.autofill?.({ cards: app.config.cards }) || {}).map(([k, v]) => [k, typeof v === 'string' && /^[a-z_]+\./.test(v) && !validEntityId(v) ? '' : v]));
  app.config.cards[id] = normalise({ id, type, props: { ...structuredClone(meta.defaults || {}), ...auto } });
  placeEverywhere(id, zone, { w: meta.size?.w || 200, h: meta.size?.h || 120 });
  app.panel = 'card';
  changed();
  return id;
}

export function placeExisting(cardId, zone = app.view) {
  ensureEditable();
  const list = zoneList(zone);
  const y = list.reduce((m, p) => Math.max(m, p.y + p.h), 0) + GRID * 2;
  list.push({ card: cardId, x: GRID * 2, y, w: 240, h: 140 });
  app.selected = { zone, index: list.length - 1 };
  changed();
}

// The sidebar sits beside the views (left / right) or as a bar across the top of them.
/** The sidebar (or top bar) shows on this view: it's switched on, and the view on screen
 *  doesn't hide it (Views → Hide the sidebar on this view, e.g. room views with just a Back button). */
export const sidebarOn = (l) => !!l.sidebar.enabled && !app.config?.views.find((v) => v.id === app.view)?.no_sidebar;
/** How much width the sidebar takes from the views: 0 when it's off or across the top. */
export const sideWidth = (l) => (sidebarOn(l) && l.sidebar.side !== 'top' ? Number(l.sidebar.width) || 0 : 0);
/** How tall the bar across the top is (0 unless the sidebar is set to Top). */
export const topHeight = (l) => (sidebarOn(l) && l.sidebar.side === 'top' ? Math.max(40, Number(l.sidebar.height) || 100) : 0);

export function zoneWidth(zone, l = layout()) {
  if (zone === 'sidebar') return l.sidebar.side === 'top' ? (sidebarOn(l) ? l.width : 0) : (sidebarOn(l) ? l.sidebar.width : 0);
  return l.width - sideWidth(l);
}

/** Indices (in the selected zone) of everything that moves together. */
export function selectionSet() {
  const s = app.selected;
  if (!s) return [];
  if (app.multi.length > 1) return [...app.multi];
  const list = layout().zones[s.zone] || [];
  const g = list[s.index]?.group;
  if (!g || app.single) return [s.index];
  return list.map((p, i) => (p.group === g ? i : -1)).filter((i) => i >= 0);
}

/** Unplace removes from this layout only; delete removes the card everywhere. */
export function removeSelected(deleteCard = false) {
  const s = app.selected;
  if (!s) return;
  ensureEditable();
  const list = zoneList(s.zone);
  const idx = selectionSet().sort((a, b) => b - a);
  const ids = idx.map((i) => list[i].card);
  for (const i of idx) list.splice(i, 1);
  app.selected = null;
  app.multi = [];
  if (deleteCard) {
    for (const l of Object.values(app.config.layouts)) for (const [z, zl] of Object.entries(l.zones)) l.zones[z] = zl.filter((p) => !ids.includes(p.card));
    for (const id of ids) delete app.config.cards[id];
  }
  changed();
}

// "Close gaps" on the selected card's group: outside edit mode, when a card in the
// group is hidden by its "Visible when", the group's cards below it move up. Kept on
// each of the group's placements.
export function groupCloses() {
  const p = selectedPlacement();
  return !!p?.group && !!p.close;
}
export function setGroupCloses(on) {
  const p = selectedPlacement();
  if (!p?.group) return;
  ensureEditable();
  for (const q of zoneList(app.selected.zone)) if (q.group === p.group) { if (on) q.close = true; else delete q.close; }
  changed();
}

export function groupSelected() {
  ensureEditable();
  const list = zoneList(app.selected.zone);
  const g = uid();
  for (const i of selectionSet()) list[i].group = g;
  app.multi = [];
  app.single = false;
  changed();
}

export function ungroupSelected() {
  ensureEditable();
  const list = zoneList(app.selected.zone);
  for (const i of selectionSet()) { delete list[i].group; delete list[i].close; }
  app.multi = [];
  changed();
}

export function duplicateSelected() {
  ensureEditable();
  const p = selectedPlacement();
  const card = selectedCard();
  if (!p || !card) return;
  const id = uid();
  app.config.cards[id] = { ...$state.snapshot(card), id };
  const list = zoneList(app.selected.zone);
  list.push({ ...$state.snapshot(p), card: id, x: p.x + GRID * 2, y: p.y + GRID * 2 });
  app.selected = { zone: app.selected.zone, index: list.length - 1 };
  changed();
}

/** Copy the selected card(s) to another view, on every layout they're on:
 *  at the same spot if it's free there, otherwise below what's already there. */
/** Devices with their own stored layout, other than the one being edited (for "Copy to layout"). */
export function otherLayouts() {
  const here = editTarget();
  return Object.keys(app.config.layouts).filter((d) => d !== here && (d === 'tablet' || app.config.layouts[d].mode === 'custom'));
}

/** Put the selected card(s) on another device's layout too, in the same view, in about the
 * same place (scaled to that layout's width), or below its cards if that spot is taken. */
/** Put the selected card(s) on another device's layout: the same card (so editing it
 *  changes it on both), or with `separate`, a copy of its own. */
export function copyToLayout(dev, separate = false) {
  const zone = app.selected?.zone;
  const dst = app.config.layouts[dev];
  if (!zone || !dst) return;
  const src = zoneList(zone);
  const list = zoneList(zone, dst);
  const ps = selectionSet().map((i) => src[i]).filter((p) => separate || !list.some((q) => q.card === p.card));
  if (!ps.length) return toast(tr("Already on the {value1} layout", { value1: DEVICES[dev].label.toLowerCase() }));
  // A separate copy is a new card with the same settings.
  const newId = new Map(separate ? ps.map((p) => [p.card, uid()]) : []);
  for (const [old, id] of newId) app.config.cards[id] = { ...$state.snapshot(app.config.cards[old]), id };
  const k = zoneWidth(zone, dst) / (zoneWidth(zone) || 1);
  const W = zoneWidth(zone, dst);
  const copies = ps.map((p) => {
    const w = Math.min(Math.max(GRID * 4, Math.round((p.w * k) / GRID) * GRID), W - GRID * 4);
    return { ...$state.snapshot(p), card: newId.get(p.card) || p.card, x: Math.max(GRID * 2, Math.min(Math.round((p.x * k) / GRID) * GRID, W - w - GRID * 2)), w };
  });
  const group = ps.length > 1 ? uid() : null;
  for (const q of copies) { if (group) q.group = group; else delete q.group; }
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  if (copies.some((q) => list.some((r) => hit(q, r)))) {
    const x0 = Math.min(...copies.map((q) => q.x)), y0 = Math.min(...copies.map((q) => q.y));
    const bottom = list.reduce((m, r) => Math.max(m, r.y + r.h), 0);
    for (const q of copies) { q.x = q.x - x0 + GRID * 2; q.y = q.y - y0 + bottom + GRID * 2; }
  }
  list.push(...copies);
  changed();
  const target = DEVICES[dev].label;
  toast(separate ? tr("Copied {count} cards to {target}", { count: copies.length, target })
    : tr("Linked {count} cards to {target}", { count: copies.length, target }));
}

export function copyToView(view) {
  ensureEditable();
  const zone = app.selected?.zone;
  if (!zone) return;
  const src = zoneList(zone);
  const ids = new Map(selectionSet().map((i) => [src[i].card, uid()]));
  for (const [old, id] of ids) app.config.cards[id] = { ...$state.snapshot(app.config.cards[old]), id };
  const group = ids.size > 1 ? uid() : null;
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const l of new Set([layout(), ...storedLayouts()])) {
    const ps = Object.values(l.zones).flat().filter((p) => ids.has(p.card));
    if (!ps.length) continue;
    const dst = zoneList(view, l);
    const copies = ps.map((p) => {
      const q = { ...$state.snapshot(p), card: ids.get(p.card) };
      if (group) q.group = group; else delete q.group;
      return q;
    });
    const w = zoneWidth(view, l);
    if (copies.some((q) => q.x + q.w > w || dst.some((r) => hit(q, r)))) {
      const x0 = Math.min(...copies.map((q) => q.x)), y0 = Math.min(...copies.map((q) => q.y));
      const bottom = dst.reduce((m, r) => Math.max(m, r.y + r.h), 0);
      for (const q of copies) { q.x = q.x - x0 + GRID * 2; q.y = q.y - y0 + bottom + GRID * 2; }
    }
    dst.push(...copies);
  }
  changed();
  const name = viewName(app.config.views.find((v) => v.id === view)) || view;
  toast(tr("Copied {count} cards to {target}", { count: ids.size, target: name }));
}

/** Move the selected card(s) to another view, on every layout they're on: the same
 *  card, just somewhere else; at the same spot if it's free, otherwise below. */
export function moveToView(view) {
  ensureEditable();
  const zone = app.selected?.zone;
  if (!zone || zone === view) return;
  const src = zoneList(zone);
  const ids = new Set(selectionSet().map((i) => src[i]?.card).filter(Boolean));
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const l of new Set([layout(), ...storedLayouts()])) {
    const from = l.zones[zone] || [];
    const ps = from.filter((p) => ids.has(p.card));
    if (!ps.length) continue;
    l.zones[zone] = from.filter((p) => !ids.has(p.card));
    const dst = zoneList(view, l);
    const moved = ps.map((p) => $state.snapshot(p));
    const w = zoneWidth(view, l);
    if (moved.some((q) => q.x + q.w > w || dst.some((r) => hit(q, r)))) {
      const x0 = Math.min(...moved.map((q) => q.x)), y0 = Math.min(...moved.map((q) => q.y));
      const bottom = dst.reduce((m, r) => Math.max(m, r.y + r.h), 0);
      for (const q of moved) { q.x = q.x - x0 + GRID * 2; q.y = q.y - y0 + bottom + GRID * 2; }
    }
    dst.push(...moved);
  }
  app.selected = null;
  app.multi = [];
  changed();
  toast(tr("Moved {count} cards to {target}", { count: ids.size, target: viewName(app.config.views.find((v) => v.id === view)) || view }));
}

export function isPlacedAnywhere(cardId) {
  for (const l of Object.values(app.config.layouts)) for (const z of Object.values(l.zones)) if (z.some((p) => p.card === cardId)) return true;
  return false;
}

export function copyLayout(from) {
  ensureEditable();
  const src = $state.snapshot(layout(from));
  const dst = layout();
  const scale = dst.width / src.width;
  dst.sidebar = { ...src.sidebar };
  dst.zones = {};
  for (const [z, list] of Object.entries(src.zones)) {
    const s = z === 'sidebar' ? 1 : scale;
    dst.zones[z] = list.map((p) => ({ ...p, x: Math.round((p.x * s) / GRID) * GRID, w: Math.round((p.w * s) / GRID) * GRID }));
  }
  app.selected = null;
  changed();
}

export function addView(name) {
  const id = uid();
  app.config.views.push({ id, name, icon: 'mdi:view-dashboard' });
  setView(id);
  changed();
}

/** A new view filled with ready-made cards ([{ type, props, w, h }], e.g. from an area):
 * each stored layout gets them in rows that fit its own width. */
export function addFilledView(name, icon, items) {
  ensureEditable();
  const id = uid();
  app.config.views.push({ id, name, icon: icon || 'mdi:view-dashboard' });
  const ids = items.map((it) => { const c = uid(); app.config.cards[c] = normalise({ id: c, type: it.type, props: it.props }); return c; });
  const gap = GRID * 2;
  for (const l of new Set([layout(), ...storedLayouts()])) {
    const W = zoneWidth(id, l), list = zoneList(id, l);
    let x = gap, y = gap, rowH = 0;
    items.forEach((it, i) => {
      const w = Math.min(it.w, W - gap * 2);
      if (x > gap && x + w > W - gap) { x = gap; y += rowH + gap; rowH = 0; }
      list.push({ card: ids[i], x, y, w, h: it.h });
      x += w + gap; rowH = Math.max(rowH, it.h);
    });
  }
  setView(id);
  changed();
  return id;
}

/** Turn a card into another type (e.g. a button into a slider), keeping its entity,
 * name, icon, style, actions and where it sits. */
export function changeType(card, type, meta) {
  const keep = Object.fromEntries(['entity', 'name', 'icon'].filter((k) => card.props[k] != null && card.props[k] !== '' && meta.fields?.some((f) => f.key === k)).map((k) => [k, card.props[k]]));
  card.type = type;
  card.props = { ...structuredClone(meta.defaults || {}), ...keep };
  changed();
}

export function removeView(id) {
  if (app.config.views.length < 2) return;
  app.config.views = app.config.views.filter((v) => v.id !== id);
  for (const l of Object.values(app.config.layouts)) delete l.zones[id];
  if (app.view === id) setView(app.config.views[0].id);
  changed();
}

// Changing the design width or the sidebar changes how wide the main area and
// the sidebar are. Cards that would spill off the edge (or that filled the old
// width) are scaled across to fit, so equal gaps stay equal. Scaling is always
// from where things were when the edit began (until it pauses for 2 s), so
// typing "350" (via 3 and 35) doesn't drift.
let fitBase = null, fitTimer;
// How wide a zone is, for that view itself rather than the one on screen (#255): a view that
// hides the sidebar gets the full width, and the sidebar is as wide as it's set to be.
const zw = (z, l) => {
  const side = l.sidebar.enabled ? (l.sidebar.side === 'top' ? l.width : Number(l.sidebar.width) || 0) : 0;
  if (z === 'sidebar') return side;
  const hides = !!app.config?.views.find((v) => v.id === z)?.no_sidebar;
  return l.width - (l.sidebar.enabled && l.sidebar.side !== 'top' && !hides ? side : 0);
};
function refit(list, from, to) {
  const right = list.reduce((m, p) => Math.max(m, p.x + p.w), 0);
  const k = right > from ? (right > to ? to / (right + Math.max(0, Math.min(...list.map((p) => p.x)))) : 1)
    : right > to || right >= from - GRID * 3 ? to / from : 1;
  return list.map((p) => {
    const x = Math.round(p.x * k);
    return { ...p, x, w: Math.max(GRID * 4, Math.round((p.x + p.w) * k) - x) };
  });
}
export function setMainWidth(apply) {
  const l = layout();
  // Start afresh after a pause, but not while the box is empty or half typed.
  clearTimeout(fitTimer);
  const settle = () => (fitTimer = setTimeout(() => (zw('main', l) > 100 && (!l.sidebar.enabled || zw('sidebar', l) > 100) ? (fitBase = null) : settle()), 2000));
  settle();
  if (fitBase?.l !== l) fitBase = { l, from: Object.fromEntries(Object.keys(l.zones).map((z) => [z, zw(z, l)])), zones: $state.snapshot(l.zones) };
  apply(l);
  for (const [z, list] of Object.entries(fitBase.zones)) {
    const from = fitBase.from[z], to = zw(z, l);
    if (l.zones[z] && from > 100 && to > 100) l.zones[z] = refit(list, from, to);
  }
  changed();
}

/** Move the sidebar to the left, right or top. Going to the top lays its cards out in a row
 *  across the bar (cards that don't fit go to the bottom of this view); coming back stacks them
 *  in a column again. The views are widened or narrowed to match, like changing the width. */
export function setSidebarSide(side) {
  const l = layout();
  const was = l.sidebar.side || 'left';
  if (side === was) return;
  ensureEditable();
  if (side !== 'top' && was !== 'top') { l.sidebar.side = side; changed(); return; }
  const before = Object.fromEntries(app.config.views.map((v) => [v.id, zw(v.id, l)]));
  l.sidebar.side = side;
  if (side === 'top') l.sidebar.height ??= 100;
  for (const v of app.config.views) { const after = zw(v.id, l); if (l.zones[v.id]?.length && before[v.id] > 100 && after > 100 && after !== before[v.id]) l.zones[v.id] = refit(l.zones[v.id], before[v.id], after); }
  const G = GRID * 2;
  const cards = [...(l.zones.sidebar || [])].sort((a, b) => a.y - b.y || a.x - b.x);
  if (side === 'top') {
    const h = topHeight(l) - G;
    const keep = [], spill = [];
    let x = G;
    for (const p of cards) {
      const w = Math.min(p.w, 360);
      if (x + w <= l.width - G) { keep.push({ ...p, x, y: GRID, w, h }); x += w + G; } else spill.push(p);
    }
    l.zones.sidebar = keep;
    if (spill.length) {
      const dst = zoneList(app.view, l);
      let y = dst.reduce((m, p) => Math.max(m, p.y + p.h), 0) + G;
      for (const p of spill) { dst.push({ ...p, x: G, y }); y += p.h + G; }
      toast(spill.length === 1 ? tr("One sidebar card didn't fit the bar, so it's at the bottom of this view") : tr("{value1} sidebar cards didn't fit the bar, so they're at the bottom of this view", { value1: spill.length }));
    }
  } else {
    let y = GRID * 3;
    const w = Math.max(GRID * 4, l.sidebar.width - G * 2);
    l.zones.sidebar = cards.map((p) => { const q = { ...p, x: G, y, w, h: Math.max(p.h, GRID * 8) }; y += q.h + G; return q; });
  }
  changed();
}

const overlaps = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 4;
/** The gap most cards in a list sit apart by. */
export function usualGap(list) {
  const n = new Map();
  for (const a of list) for (const b of list) {
    if (a === b) continue;
    const gx = b.x - (a.x + a.w), gy = b.y - (a.y + a.h);
    if (gx >= 4 && gx <= 48 && overlaps(a.y, a.y + a.h, b.y, b.y + b.h)) n.set(Math.round(gx), (n.get(Math.round(gx)) || 0) + 1);
    if (gy >= 4 && gy <= 48 && overlaps(a.x, a.x + a.w, b.x, b.x + b.w)) n.set(Math.round(gy), (n.get(Math.round(gy)) || 0) + 1);
  }
  let best = 20, c = 0;
  for (const [g, k] of n) if (k > c || (k === c && g < best)) { best = g; c = k; }
  return best;
}

/** Phone: an empty band across the whole screen (e.g. where a card was deleted)
 *  shrinks to the usual gap, so everything below moves up. Side-by-side cards keep their rows. */
export function closeGaps(l) {
  for (const list of Object.values(l.zones)) {
    if (list.length < 2) continue;
    const G = usualGap(list);
    const order = [...list].sort((a, b) => a.y - b.y);
    let bottom = order[0].y + order[0].h, shift = 0;
    const ys = new Map();
    for (const p of order) {
      if (p.y > bottom + G) shift += p.y - (bottom + G);
      bottom = Math.max(bottom, p.y + p.h);
      ys.set(p, p.y - shift);
    }
    for (const [p, y] of ys) if (p.y !== y) p.y = y;
  }
}

/** Scale any view (or the sidebar) whose cards run past its right edge back inside it. */
export function fitOverflow(l) {
  let any = false;
  for (const [z, list] of Object.entries(l.zones)) {
    const w = zw(z, l);
    if (w < 100) continue;
    const right = list.reduce((m, p) => Math.max(m, p.x + p.w), 0);
    if (right <= w) continue;
    const k = w / (right + Math.max(0, Math.min(...list.map((p) => p.x)))); // right margin = left margin
    // Only a nudge: cards a little past the edge come back inside. A big squeeze means something
    // else is off (a card far out to the side, a sidebar nearly as wide as the screen…), and
    // shrinking every card to a sliver would be worse than leaving them where they are.
    if (k < 0.6) continue;
    for (const p of list) {
      const x = Math.round(p.x * k);
      p.w = Math.max(GRID * 4, Math.round((p.x + p.w) * k) - x);
      p.x = x;
    }
    any = true;
  }
  if (any) changed();
}
