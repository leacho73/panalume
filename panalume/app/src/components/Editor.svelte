<script>
  import Language from './Language.svelte';
  import { tr } from '../lib/messages.js';
  import { param } from '../lib/params.js';
  import Icon from './Icon.svelte';
  import Field from './Field.svelte';
  import DefaultPage from './DefaultPage.svelte';
  import { screenName, setScreenName } from '../lib/notify.svelte.js';
  import { cards, categories } from '../lib/registry.js';
  import {
    app, layout, DEVICES, DEFAULT_THEME, changed, addCard, selectedCard, selectedPlacement, removeSelected,
    duplicateSelected, moveToView, viewName, sidebarOn, copyToView, copyLayout, importConfig, selectionSet, groupSelected, ungroupSelected, ensureEditable, setMode, MODES, DISPLAYS, zoneList, addView, removeView, setView, isPlacedAnywhere, placeExisting, zoneWidth, setMainWidth, screenHome, setScreenHome, screenHidden, setScreenHidden, screenDevice, setScreenDevice, groupCloses, setGroupCloses, setSidebarSide, addFilledView, changeType, otherLayouts, copyToLayout,
  } from '../lib/config.svelte.js';
  import { areas, areaCards } from '../lib/area.js';
  // Settings kept on this screen only (not in the shared layout).
  const screenOpts = $state({ home: screenHome(), device: screenDevice(), hidden: screenHidden(), name: screenName() });

  import { fromFusion } from '../lib/fusion.js';
  import { toast } from '../lib/ha.svelte.js';
  import { devices, switchDevice } from '../lib/device.js';
  let { side = 'right', width = 360 } = $props(); // which edge it's docked to (App.svelte decides)
  let importing = $state(false);
  async function importFusion() {
    if (!confirm(tr("Replace this dashboard with one built from ha-fusion?"))) return;
    importing = true;
    try {
      const r = await fetch('api/fusion');
      const db = await r.json();
      if (!r.ok) throw new Error(db.error || tr("Could not read ha-fusion"));
      importConfig(fromFusion(db));
      app.view = app.config.views[0].id;
      toast(tr("Imported from ha-fusion"));
    } catch (e) {
      toast(e.message);
    } finally {
      importing = false;
    }
  }

  const card = $derived(selectedCard());
  const place = $derived(selectedPlacement());
  const def = $derived(card && cards[card.type]);
  // Other card types that can show this card's entity (e.g. a button → a slider).
  const swaps = $derived.by(() => {
    const id = card?.props?.entity;
    if (!id || typeof id !== 'string' || !id.includes('.')) return [];
    const d = id.split('.')[0];
    return Object.values(cards).map((c) => c.meta)
      .filter((m) => m.type !== card.type && m.fields?.some((f) => f.key === 'entity' && f.type === 'entity' && (!f.domain || [].concat(f.domain).includes(d))))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  // Home Assistant's areas, for "Add a view for an area".
  let areaList = $state(null);
  $effect(() => { if (app.panel === 'views' && !areaList) areas().then((l) => (areaList = l)).catch(() => (areaList = [])); });
  async function addAreaView(id) {
    const a = areaList?.find((x) => x.area_id === id);
    if (!a) return;
    const items = await areaCards(id).catch(() => []);
    if (!items.length) return toast(tr("Nothing in {value1} to add", { value1: a.name }));
    addFilledView(a.name, a.icon, items);
    toast(tr("Added {area} with {count} cards", { area: a.name, count: items.length }));
  }
  let addTo = $state('main');
  let section = $state('content');

  const STYLE = $derived([
    { key: 'background', label: tr("Background"), type: 'color', placeholder: tr('rgba(...) / gradient / template') },
    { key: 'backgroundImage', label: tr("Background image URL"), type: 'text' },
    { key: 'color', label: tr("Text colour"), type: 'color' },
    { key: 'accent', label: tr("Accent colour"), type: 'color', hint: tr("Sliders, dials, graphs and selected buttons on this card.") },
    { key: 'radius', label: tr("Corner radius"), type: 'text', placeholder: '22' },
    { key: 'padding', label: tr("Padding"), type: 'text', placeholder: '16' },
    { key: 'border', label: tr("Border"), type: 'text', placeholder: '1px solid rgba(255,255,255,.1)' },
    { key: 'shadow', label: tr("Shadow"), type: 'text', placeholder: '0 8px 30px rgba(0,0,0,.3)' },
    { key: 'blur', label: tr("Glass blur"), type: 'text', placeholder: '18', hint: tr("How much the background blurs behind this card (frosted glass).") },
    { key: 'opacity', label: tr("Opacity"), type: 'text', placeholder: '1' },
    { key: 'font', label: tr("Font family"), type: 'text' },
    { key: 'fontSize', label: tr("Font size"), type: 'text', placeholder: '16' },
    { key: 'fontWeight', label: tr("Font weight"), type: 'select', options: ['', '300', '400', '500', '600', '700'] },
    { key: 'align', label: tr("Text align"), type: 'select', options: ['', 'left', 'center', 'right'] },
    { key: 'scale', label: tr("Content size % (text, buttons, everything — also the −/+ under the card)"), type: 'number' },
    { key: 'css', label: tr("Custom CSS"), type: 'textarea', hint: tr("Declarations style the card, e.g. border-radius: 30px. Rules style parts inside it, e.g. & .name { white-space: normal }.") },
  ]);
  const deviceName = $derived(app.device === 'tablet' ? tr('tablets') : app.device === 'phone' ? tr('phones') : tr('desktops'));
  const ACTIONS = ['default', 'toggle', 'more-info', 'fullscreen', 'popup', 'navigate', 'back', 'home', 'ha-page', 'service', 'url', 'none'];
  const actFields = (a) => [
    { key: 'action', label: tr("Action"), type: 'select', options: ACTIONS },
    ...(a?.action === 'more-info' || a?.action === 'toggle' || a?.action === 'fullscreen' ? [{ key: 'entity', label: tr("Entity (blank: the card’s own)"), type: 'entity' }] : []),
    ...(a?.action === 'popup' ? [{ key: 'title', label: tr("Pop-up title"), type: 'text' }, { key: 'cards', label: tr("Cards in pop-up"), type: 'cards' }] : []),
    ...(a?.action === 'navigate' ? [{ key: 'view', label: tr("View"), type: 'select', options: app.config.views.map((v) => ({ value: v.id, label: viewName(v) })) }] : []),
    ...(a?.action === 'service' ? [{ key: 'service', label: tr("Service (domain.service)"), type: 'text', placeholder: 'light.turn_on' }, { key: 'data', label: tr("Data (JSON, template ok)"), type: 'textarea', hint: tr("e.g. {\"brightness_pct\": 50}. For a script, call it directly (script.my_script) and put its fields here, with no \"data\" wrapper.") }] : []),
    ...(a?.action === 'ha-page' ? [{ key: 'path', label: tr("Home Assistant page"), type: 'text', placeholder: '/config/devices/dashboard', hint: tr("The part of the address after the Home Assistant host, e.g. /lovelace/energy or /history. Template ok. Where Panalume isn't opened through Home Assistant (direct port, Docker), use the full address instead.") }] : []),
    ...(a?.action === 'url' ? [{ key: 'url', label: tr("URL"), type: 'text' }] : []),
  ];
  // Double tap does nothing unless it's set; a card with one waits a moment after a tap
  // in case a second one follows (#224).
  const dblFields = (a) => actFields(a).map((f) => (f.key === 'action' ? { ...f, options: ['none', ...ACTIONS.filter((x) => x !== 'default' && x !== 'none')], hint: tr("With a double tap set, a single tap waits a quarter of a second in case a second tap follows.") } : f));
  // Copy and paste a card's look (its Style tab), remembered on this screen; and saved
  // styles that cards can use, so changing one changes them all (#177).
  let styleClip = $state((() => { try { return JSON.parse(localStorage.getItem('hd-style-clip') || 'null'); } catch { return null; } })());
  function copyStyle(c) {
    styleClip = $state.snapshot(c.style || {});
    try { localStorage.setItem('hd-style-clip', JSON.stringify(styleClip)); } catch {}
    toast(tr("Style copied"));
  }
  function pasteStyle(list) {
    if (!styleClip) return;
    for (const c of list) c.style = structuredClone($state.snapshot(styleClip));
    changed();
    toast(list.length > 1 ? tr("Style pasted on {value1} cards", { value1: list.length }) : tr("Style pasted"));
  }
  const selectedCards = () => { const l = zoneList(app.selected.zone); return selectionSet().map((i) => app.config.cards[l[i]?.card]).filter(Boolean); };
  function saveStyle(c) {
    const n = prompt(tr("A name for this style, e.g. Glass or Room heading"), '');
    if (!n?.trim()) return;
    const { use, ...own } = $state.snapshot(c.style || {});
    app.config.styles ??= {};
    app.config.styles[n.trim()] = { ...(use ? $state.snapshot(app.config.styles[use] || {}) : {}), ...own };
    c.style = { use: n.trim() };
    changed();
  }
  const styleNames = $derived(Object.keys(app.config.styles || {}).sort());
  let editingStyle = $state('');

  // What the card buttons do, under them (#171). Fixed text, no user input.
  const CARD_ACTIONS_HINT = $derived(tr("Duplicate and Copy to view make separate cards. Copy to layout can put the same card on another device (edit it once, both change) or a separate copy. Move to view moves it on every device. Remove from this device takes it off this view here only; Delete everywhere removes it from every view, device and pop-up."));
  const THEME = $derived([
    { key: 'background', label: tr("Page background (css)"), type: 'textarea' },
    { key: 'sidebarBg', label: tr("Sidebar background"), type: 'color' },
    { key: 'text', label: tr("Text"), type: 'color' },
    { key: 'muted', label: tr("Secondary text"), type: 'color', hint: tr("Smaller text such as names, units and labels.") },
    { key: 'accent', label: tr("Accent colour"), type: 'color', hint: tr("Sliders, dials, graphs, links and selected buttons.") },
    { key: 'on', label: tr("“On” colour"), type: 'color', hint: tr("Icons and toggles of things that are on, like switches. Lights use their own colour.") },
    { key: 'cardBg', label: tr("Card background"), type: 'color' },
    { key: 'cardBorder', label: tr("Card border"), type: 'text' },
    { key: 'cardShadow', label: tr("Card shadow"), type: 'text' },
    { key: 'cardRadius', label: tr("Card radius"), type: 'number' },
    { key: 'cardPadding', label: tr("Card padding"), type: 'number' },
    { key: 'cardScale', label: tr("Card content size %"), type: 'number', hint: tr("Makes everything inside every card bigger or smaller.") },
    { key: 'cardBlur', label: tr("Card glass blur"), type: 'number', hint: tr("How much the page background blurs behind cards (frosted glass). 0 turns it off, which is fastest on older tablets.") },
    { key: 'font', label: tr("Font family"), type: 'text' },
    { key: 'fontUrl', label: tr("Font stylesheet URL (e.g. Google Fonts)"), type: 'text' },
    { key: 'customCss', label: tr("Custom CSS (global)"), type: 'textarea' },
  ]);

  const unplaced = $derived(Object.values(app.config.cards).filter((c) => !Object.values(layout().zones).some((z) => z.some((p) => p.card === c.id))));
  const label = (c) => `${cards[c.type]?.meta.name || c.type}${c.props?.name ? ' · ' + c.props.name : c.props?.entity ? ' · ' + c.props.entity : c.props?.title ? ' · ' + c.props.title : ''}`;
  const num = (k, v) => { ensureEditable(); const p = selectedPlacement(); p[k] = Math.max(k === 'w' || k === 'h' ? 20 : 0, Number(v) || 0); changed(); };
  // The Size boxes: while typing, only a size the card can have is used, so the box can be
  // cleared and retyped (#243). On leaving it, a number that's too small becomes the smallest
  // and an empty box goes back to the card's size.
  let sizing = '';
  const sizeOf = () => `${app.view}|${app.selected?.zone}|${app.selected?.index}`;
  const typeSize = (k, v) => { if (v !== '' && Number(v) >= (k === 'w' || k === 'h' ? 20 : 0)) num(k, v); };
  function leaveSize(k, el) {
    if (sizing !== sizeOf()) return; // another card was picked meanwhile
    if (el.value !== '' && Number(el.value) !== selectedPlacement()?.[k]) num(k, el.value);
    el.value = selectedPlacement()?.[k] ?? '';
  }
  const multiCount = $derived(selectionSet().length);
  function align(k) {
    ensureEditable();
    const list = zoneList(app.selected.zone);
    const idx = selectionSet();
    const ref = list[app.selected.index];
    for (const i of idx) {
      if (k === 'left') list[i].x = Math.min(...idx.map((j) => list[j].x));
      if (k === 'top') list[i].y = Math.min(...idx.map((j) => list[j].y));
      if (k === 'width') list[i].w = ref.w;
      if (k === 'height') list[i].h = ref.h;
    }
    if (k === 'hspace' || k === 'vspace') space(list, idx, k === 'hspace');
    changed();
  }
  // Equal gaps between the selected cards, keeping their sizes. The nearest thing
  // on each side (another card beside them, or the edge of the view / sidebar)
  // gets the same gap too, if it's close.
  function space(list, idx, horiz) {
    const [pos, size, cpos, csize] = horiz ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w'];
    // Cards stacked over each other (overlapping side to side) move as one column
    // (rows, for ↕), so different shapes and sizes keep their arrangement.
    const cols = [];
    for (const p of idx.map((i) => list[i]).sort((a, b) => a[pos] - b[pos])) {
      const c = cols.at(-1);
      if (c && p[pos] < c.end - 4) { c.cards.push(p); c.end = Math.max(c.end, p[pos] + p[size]); }
      else cols.push({ start: p[pos], end: p[pos] + p[size], cards: [p] });
    }
    let start = cols[0].start, end = Math.max(...cols.map((c) => c.end));
    const sum = cols.reduce((n, c) => n + c.end - c.start, 0);
    const near = Math.max(48, (2 * Math.max(0, end - start - sum)) / Math.max(1, cols.length - 1));
    // Other cards level with the selection.
    const sel = idx.map((i) => list[i]);
    const c0 = Math.min(...sel.map((p) => p[cpos])), c1 = Math.max(...sel.map((p) => p[cpos] + p[csize]));
    const others = list.filter((q, i) => !idx.includes(i) && Math.min(q[cpos] + q[csize], c1) - Math.max(q[cpos], c0) > 4);
    let before = 0, after = horiz ? zoneWidth(app.selected.zone === 'sidebar' ? 'sidebar' : 'main') : Infinity;
    for (const q of others) {
      if (q[pos] + q[size] <= start) before = Math.max(before, q[pos] + q[size]);
      if (q[pos] >= end) after = Math.min(after, q[pos]);
    }
    const lead = start - before <= near, trail = after - end <= near;
    if (lead) start = before;
    if (trail) end = after;
    const n = cols.length - 1 + (lead ? 1 : 0) + (trail ? 1 : 0);
    if (n < 1) return;
    const gap = Math.max(0, (end - start - sum) / n);
    let at = start + (lead ? gap : 0);
    for (const c of cols) {
      const d = Math.round(at) - c.start;
      for (const p of c.cards) p[pos] += d;
      at += c.end - c.start + gap;
    }
  }
  // Card sections that can be shown / hidden.
  const sections = $derived(def?.meta.sections || []);
  function toggleSection(k) {
    card.props.hide ??= {};
    card.props.hide[k] = !card.props.hide[k];
    changed();
  }
  // With several cards selected: their card types, each with the cards of that
  // type, so a section can be shown / hidden on all of them at once.
  const multiTypes = $derived.by(() => {
    if (multiCount < 2 || !app.selected) return [];
    const list = zoneList(app.selected.zone);
    const by = new Map();
    for (const i of selectionSet()) {
      const c = app.config.cards[list[i]?.card];
      const m = cards[c?.type]?.meta;
      if (!m || !(m.sections?.length || m.fields?.some((f) => f.type === 'bool'))) continue;
      if (!by.has(c.type)) by.set(c.type, []);
      by.get(c.type).push(c);
    }
    return [...by].map(([type, list]) => ({ type, meta: cards[type].meta, list }));
  });
  const allHidden = (list, k) => list.every((c) => c.props.hide?.[k]);
  // On / off settings (e.g. "Show state") can be set on all of them too.
  const boolOf = (c, f) => c.props[f.key] ?? cards[c.type].meta.defaults?.[f.key] ?? false;
  function toggleBoolAll(list, f) {
    const v = !list.every((c) => boolOf(c, f));
    for (const c of list) c.props[f.key] = v;
    changed();
  }
  function toggleSectionAll(list, k) {
    const hide = !allHidden(list, k);
    for (const c of list) { c.props.hide ??= {}; c.props.hide[k] = hide; }
    changed();
  }
</script>

<aside class="ed" class:left={side === 'left'} class:right={side === 'right'} class:bottom={side === 'bottom'} style:--pw="{width}px">
  <div class="tabs">
    {#each [['add', 'mdi:plus', tr("Add")], ['card', 'mdi:card-bulleted-settings-outline', tr("Card")], ['layout', 'mdi:devices', tr("Layout")], ['views', 'mdi:view-dashboard-outline', tr("Views")], ['theme', 'mdi:palette-outline', tr("Theme")]] as [k, ic, l]}
      <button class:on={app.panel === k} onclick={() => (app.panel = k)}><Icon icon={ic} size="1.2em" /><span>{l}</span></button>
    {/each}
  </div>

  <div class="body">
    {#if app.panel === 'add'}
      <div class="row seg">
        <button class:on={addTo === 'main'} onclick={() => (addTo = 'main')}>{tr("Main area")}</button>
        <button class:on={addTo === 'sidebar'} disabled={!sidebarOn(layout())} onclick={() => (addTo = 'sidebar')}>{tr("Sidebar")}</button>
      </div>
      {#each categories as cat}
        {@const list = Object.values(cards).filter((c) => c.meta.category === cat)}
        {#if list.length}
          <h4>{tr(cat)}</h4>
          <div class="types">
            {#each list as c}
              <button onclick={() => addCard(c.meta.type, c.meta, addTo === 'sidebar' && sidebarOn(layout()) ? 'sidebar' : app.view)}>
                <Icon icon={c.meta.icon} size="1.5em" /><span>{c.meta.name}</span>
              </button>
            {/each}
          </div>
        {/if}
      {/each}
      {#if unplaced.length}
        <h4>{tr("Existing cards not on this device")}</h4>
        {#each unplaced as c}
          <div class="line"><span>{label(c)}</span><button class="sm" onclick={() => placeExisting(c.id, addTo === 'sidebar' && sidebarOn(layout()) ? 'sidebar' : app.view)}>{tr("Place")}</button></div>
        {/each}
      {/if}
    {:else if app.panel === 'card'}
      {#if multiCount > 1 && app.single === false && app.multi.length > 1}
        <div class="title"><Icon icon="mdi:select-group" size="1.3em" /> {multiCount} {tr("cards selected")}</div>
        <div class="row">
          <button class="sm" onclick={groupSelected}><Icon icon="mdi:group" size="1em" /> {tr("Group (Ctrl+G)")}</button>
          <button class="sm" onclick={ungroupSelected}><Icon icon="mdi:ungroup" size="1em" /> {tr("Ungroup")}</button>
        </div>
        {#if styleClip}<div class="row"><button class="sm" onclick={() => pasteStyle(selectedCards())}><Icon icon="mdi:content-paste" size="1em" /> {tr("Paste style on all")} {multiCount}</button></div>{/if}
        <h4>{tr("Align & size")}</h4>
        <div class="row">
          {#each [['left', 'mdi:align-horizontal-left'], ['top', 'mdi:align-vertical-top'], ['width', 'mdi:arrow-expand-horizontal'], ['height', 'mdi:arrow-expand-vertical']] as [k, ic]}
            <button class="sm" onclick={() => align(k)} title={k === 'width' || k === 'height' ? tr("Same {k}", { k: tr(k) }) : tr("Align {k}", { k: tr(k) })}><Icon icon={ic} size="1.1em" /> {k === 'width' || k === 'height' ? tr("Same {k}", { k: tr(k) }) : tr("Align {k}", { k: tr(k) })}</button>
          {/each}
          <button class="sm" onclick={() => align('hspace')} title={tr("Equal gaps side to side, including to the card or edge just beyond each end")}><Icon icon="mdi:distribute-horizontal-center" size="1.1em" /> {tr("Space evenly ↔")}</button>
          <button class="sm" onclick={() => align('vspace')} title={tr("Equal gaps top to bottom, including to the card just above and below")}><Icon icon="mdi:distribute-vertical-center" size="1.1em" /> {tr("Space evenly ↕")}</button>
        </div>
        {#each multiTypes as g (g.type)}
          <h4>{tr("{count} cards: {type}", { count: g.list.length, type: g.meta.name })}</h4>
          <div class="secs">
            {#each g.meta.fields.filter((f) => f.type === 'bool') as f (f.key)}
              {@const on = g.list.every((c) => boolOf(c, f))}
              {@const some = !on && g.list.some((c) => boolOf(c, f))}
              <button class:off={!on && !some} class:some onclick={() => toggleBoolAll(g.list, f)}><Icon icon={on ? 'mdi:check' : some ? 'mdi:minus' : 'mdi:close'} size="1em" /> {f.label}</button>
            {/each}
            {#each g.meta.sections || [] as sct}
              {@const off = allHidden(g.list, sct.key)}
              {@const some = !off && g.list.some((c) => c.props.hide?.[sct.key])}
              <button class:off class:some onclick={() => toggleSectionAll(g.list, sct.key)} title={some ? tr("Hidden on some of them: tap to hide on all") : ''}><Icon icon={off ? 'mdi:eye-off-outline' : some ? 'mdi:eye-minus-outline' : 'mdi:eye'} size="1em" /> {sct.label}</button>
            {/each}
          </div>
        {/each}
        <p class="hint">{tr("Drag any selected card to move them all. Shift/Ctrl-click to add or remove cards; drag a box on empty space to select.")}</p>
        <div class="row danger">
          <select class="sm" value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) copyToView(v); }} title={tr("A separate copy on another view: editing one doesn't change the other")}><option value="">{tr("Copy to view…")}</option>{#each app.config.views as v (v.id)}<option value={v.id}>{viewName(v)}{v.id === app.view ? " " + tr("(this view)") : ''}</option>{/each}</select>
          <select class="sm" value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) moveToView(v); }} title={tr("Move it to another view, on every device's layout")}><option value="">{tr("Move to view…")}</option>{#each app.config.views.filter((v) => v.id !== app.selected?.zone) as v (v.id)}<option value={v.id}>{viewName(v)}</option>{/each}</select>
          {#if otherLayouts().length}<select class="sm" value="" onchange={(e) => { const [d, how] = e.currentTarget.value.split('|'); e.currentTarget.value = ''; if (d) copyToLayout(d, how === 'copy'); }} title={tr("Put it on another device's layout")}><option value="">{tr("Copy to layout…")}</option>{#each otherLayouts() as d (d)}<option value={d}>{DEVICES[d].label}{tr(": the same card (changes in step)")}</option><option value="{d}|copy">{DEVICES[d].label}{tr(": a separate copy")}</option>{/each}</select>{/if}
          <button class="sm" onclick={() => removeSelected(false)} title={tr("Takes them off this device's layout only. They stay on other layouts and in pop-ups.")}><Icon icon="mdi:eye-off-outline" size="1em" /> {tr("Remove from this device")}</button>
          <button class="sm red" onclick={() => confirm(tr("Delete {multiCount} cards from every layout?", { multiCount })) && removeSelected(true)} title={tr("Deletes them from every view, every device and every pop-up")}><Icon icon="mdi:delete-outline" size="1em" /> {tr("Delete everywhere")}</button>
        </div>
        <p class="hint">{CARD_ACTIONS_HINT}</p>
      {:else if !card}
        <p class="hint">{tr("Select a card to edit it, or use")} <b>{tr("Add")}</b> {tr("to create one. Drag cards to move them; drag any edge or corner to resize. Hold Shift for pixel-precise moves. Arrow keys nudge, Delete removes, Ctrl+D duplicates.")}</p>
      {:else}
        <div class="title"><Icon icon={def?.meta.icon} size="1.3em" /> {def?.meta.name || card.type}</div>
        {#if place?.group}
          <div class="grp">
            <Icon icon="mdi:group" size="1.1em" />
            <span>{app.single ? tr("Editing one card of a group") : tr("In a group of {multiCount} — moves together. Double-tap a card to move it alone.", { multiCount })}</span>
            {#if app.single}<button class="sm" onclick={() => (app.single = false)}>{tr("Whole group")}</button>{/if}
            <button class="sm" onclick={ungroupSelected}>{tr("Ungroup")}</button>
          </div>
          <div class="fields">
            <Field obj={{ close: groupCloses() }} f={{ key: 'close', label: tr("Close gaps when a card in this group is hidden"), type: 'bool', hint: tr("Outside edit mode, the group's cards below a hidden one (Visible when) move up. Cards outside the group stay where they are.") }} onset={(v) => setGroupCloses(v)} />
          </div>
        {/if}
        <div class="seg row">
          {#each [['content', tr("Content")], ['style', tr("Style")], ['actions', tr("Actions")], ['position', tr("Size")]] as [k, l]}
            <button class:on={section === k} onclick={() => (section = k)}>{l}</button>
          {/each}
        </div>
        {#if section === 'content'}
          {#if swaps.length}
            <label class="devsw"><span>{tr("Card type")}</span>
              <select value="" onchange={(ev) => { const m = cards[ev.currentTarget.value]?.meta; ev.currentTarget.value = ''; if (!m) return; changeType(card, m.type, m); toast(tr("Changed to {value1}", { value1: m.name })); }}>
                <option value="">{def?.meta.name} {tr("— change to…")}</option>
                {#each swaps as m (m.type)}<option value={m.type}>{m.name}</option>{/each}
              </select>
            </label>
          {/if}
          {#if sections.length}
            <div class="secs">
              <span class="lbl">{tr("Show")}</span>
              {#each sections as sct}
                <button class:off={card.props.hide?.[sct.key]} onclick={() => toggleSection(sct.key)}><Icon icon={card.props.hide?.[sct.key] ? 'mdi:eye-off-outline' : 'mdi:eye'} size="1em" /> {sct.label}</button>
              {/each}
            </div>
          {/if}
          {@const own = def?.meta.devices?.(card.props)}
          {@const dev = own ? null : devices(card.props, def?.meta.fields || [])}
          {#if own}
            <!-- The card knows its own devices (e.g. cars of different makes): switching refills it. -->
            <label class="devsw"><span>{tr("Device")}</span>
              <select value="" onchange={(ev) => { const o = own.others.find((x) => x.id === ev.currentTarget.value); ev.currentTarget.value = ''; if (!o) return; const keepName = card.props.name && card.props.name !== own.current; for (const f of def.meta.fields) if (f.type === 'entity') card.props[f.key] = ''; Object.assign(card.props, o.props, keepName ? { name: card.props.name } : {}); changed(); toast(tr("Switched to {value1}", { value1: o.name })); }}>
                <option value="">{own.current || tr("Pick one…")}</option>
                {#each own.others as o (o.id)}<option value={o.id}>{tr("Switch to")} {o.name}</option>{/each}
              </select>
            </label>
          {:else if dev}
            <label class="devsw"><span>{tr("Device")}</span>
              <select value="" onchange={(ev) => { const to = ev.currentTarget.value; if (!to) return; const was = dev.name, nn = dev.others.find((o) => o.prefix === to)?.name; const n = switchDevice(card.props, def.meta.fields, dev.prefix, to); if (nn && card.props.name === was) card.props.name = nn; changed(); toast(n ? tr("Switched — {count} settings had no match on that device", { count: n }) : tr("Switched every entity to the other device")); ev.currentTarget.value = ''; }}>
                <option value="">{dev.name}</option>
                {#each dev.others as o (o.prefix)}<option value={o.prefix}>{tr("Switch to")} {o.name}</option>{/each}
              </select>
            </label>
          {/if}
          <div class="fields">{#each def?.meta.fields || [] as f (f.key)}<Field obj={card.props} {f} hide={f.section && card.props.hide?.[f.section]} ontoggle={f.section ? () => toggleSection(f.section) : null} />{/each}</div>
          <Field obj={card} f={{ key: 'visible', label: tr("Visible when (template, blank = always)"), type: 'text', placeholder: "{{ is_state('sun.sun','below_horizon') }}" }} />
        {:else if section === 'style'}
          <div class="row">
            <button class="sm" onclick={() => copyStyle(card)}><Icon icon="mdi:content-copy" size="1em" /> {tr("Copy style")}</button>
            <button class="sm" disabled={!styleClip} onclick={() => pasteStyle([card])}><Icon icon="mdi:content-paste" size="1em" /> {tr("Paste style")}</button>
            <button class="sm" onclick={() => saveStyle(card)}><Icon icon="mdi:palette-swatch-outline" size="1em" /> {tr("Save as a saved style…")}</button>
          </div>
          {#if styleNames.length}<div class="fields"><Field obj={card.style} f={{ key: 'use', label: tr("Use a saved style"), type: 'select', options: [{ value: '', label: tr("None") }, ...styleNames.map((n) => ({ value: n, label: n }))], hint: tr("Picking one starts the card afresh from that style; anything you then set below wins over it. Edit saved styles in the Theme tab.") }} onset={(v) => { card.style = v ? { use: v } : { ...card.style, use: '' }; changed(); }} /></div>{/if}
          <div class="fields">{#each STYLE as f (f.key)}<Field obj={card.style} {f} />{/each}</div>
          <button class="sm" onclick={() => { card.style = {}; changed(); }}>{tr("Reset style")}</button>
        {:else if section === 'actions'}
          <h4>{tr("Tap")}</h4>
          <div class="fields">{#each actFields(card.tap) as f (f.key)}<Field obj={card.tap} {f} />{/each}</div>
          <h4>{tr("Hold")}</h4>
          <div class="fields">{#each actFields(card.hold) as f (f.key)}<Field obj={card.hold} {f} />{/each}</div>
          <h4>{tr("Double tap")}</h4>
          {#if card.double_tap}<div class="fields">{#each dblFields(card.double_tap) as f (f.key)}<Field obj={card.double_tap} {f} />{/each}</div>{/if}
          <Field obj={card} f={{ key: 'popupHeight', label: tr("Height when shown inside a pop-up"), type: 'number' }} />
        {:else}
          <div class="grid4">
            {#each [['x', 'X'], ['y', 'Y'], ['w', tr("Width")], ['h', tr("Height")]] as [k, l]}
              <label>{l}<input type="number" step="10" value={place[k]} onfocus={() => (sizing = sizeOf())} oninput={(e) => typeSize(k, e.currentTarget.value)} onblur={(e) => leaveSize(k, e.currentTarget)} /></label>
            {/each}
          </div>
          <div class="row">
            <button class="sm" onclick={() => { place.x = 0; place.w = zoneWidth(app.selected.zone); changed(); }}>{tr("Full width")}</button>
            <button class="sm" onclick={() => { place.z = (place.z || 0) + 1; changed(); }}>{tr("Bring forward")}</button>
            <button class="sm" onclick={() => { place.z = (place.z || 0) - 1; changed(); }}>{tr("Send back")}</button>
          </div>
        {/if}
        <div class="row danger">
          <button class="sm" onclick={duplicateSelected} title={tr("A separate copy next to this one, on this view")}><Icon icon="mdi:content-copy" size="1em" /> {tr("Duplicate here")}</button>
          <select class="sm" value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) copyToView(v); }} title={tr("A separate copy on another view: editing one doesn't change the other")}><option value="">{tr("Copy to view…")}</option>{#each app.config.views as v (v.id)}<option value={v.id}>{viewName(v)}{v.id === app.view ? " " + tr("(this view)") : ''}</option>{/each}</select>
          <select class="sm" value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) moveToView(v); }} title={tr("Move it to another view, on every device's layout")}><option value="">{tr("Move to view…")}</option>{#each app.config.views.filter((v) => v.id !== app.selected?.zone) as v (v.id)}<option value={v.id}>{viewName(v)}</option>{/each}</select>
          {#if otherLayouts().length}<select class="sm" value="" onchange={(e) => { const [d, how] = e.currentTarget.value.split('|'); e.currentTarget.value = ''; if (d) copyToLayout(d, how === 'copy'); }} title={tr("Put it on another device's layout")}><option value="">{tr("Copy to layout…")}</option>{#each otherLayouts() as d (d)}<option value={d}>{DEVICES[d].label}{tr(": the same card (changes in step)")}</option><option value="{d}|copy">{DEVICES[d].label}{tr(": a separate copy")}</option>{/each}</select>{/if}
          <button class="sm" onclick={() => removeSelected(false)} title={tr("Takes it off this device's layout only. It stays on other layouts and in pop-ups.")}><Icon icon="mdi:eye-off-outline" size="1em" /> {tr("Remove from this device")}</button>
          <button class="sm red" onclick={() => (multiCount < 2 || confirm(tr("Delete all {multiCount} cards in this group?", { multiCount }))) && removeSelected(true)}><Icon icon="mdi:delete-outline" size="1em" /> {tr("Delete")}{multiCount > 1 ? " " + tr("group ({multiCount})", { multiCount }) : ''} {tr("everywhere")}</button>
        </div>
        <p class="hint">{CARD_ACTIONS_HINT}</p>
      {/if}
    {:else if app.panel === 'layout'}
      <Language />
      <h4>{tr("Devices")}</h4>
      <p class="hint">{tr("This screen:")} {innerWidth}×{innerHeight}{tr(", showing")} <b>{DEVICES[app.device].label}</b>{param('device') ? " " + tr("(set by ?device= in the address)") : ''}.</p>
      <div class="row seg">
        {#each Object.entries(DEVICES) as [k, d]}<button class:on={app.device === k} onclick={() => { app.device = k; app.selected = null; app.multi = []; }}>{d.label}</button>{/each}
      </div>
      <div class="fields">
        <Field obj={screenOpts} f={{ key: 'device', label: tr("Layout on this screen"), type: 'select', options: [{ value: '', label: tr("Automatic") }, ...Object.entries(DEVICES).map(([value, d]) => ({ value, label: d.label }))], hint: tr("Saved on this screen, e.g. a big tablet that shows the desktop layout. ?device= in the address does the same and wins.") }} onset={(v) => { screenOpts.device = v; setScreenDevice(v); }} />
      </div>
      {#if app.device === 'tablet'}
        <p class="hint">{tr("The")} <b>{tr("tablet layout")}</b> {tr("is the main one: phones and desktops show it too unless you give them their own. Pin a screen to a device with")} <code>?device=phone</code> / <code>desktop</code> {tr("in the URL.")}</p>
      {:else}
        <div class="fields">
          <Field obj={{ mode: app.config.layouts[app.device].mode }} f={{ key: 'mode', label: tr("{value1} shows", { value1: DEVICES[app.device].label }), type: 'select', options: Object.entries(MODES).map(([value, label]) => ({ value, label })) }} onset={(v) => (v === 'custom' || confirm(tr("Discard this device's own layout?"))) && setMode(app.device, v)} />
        </div>
        {#if app.config.layouts[app.device].mode === 'auto'}<div class="fields"><Field obj={app.config.layouts[app.device]} f={{ key: 'pin_nav', label: tr("Keep the navigation at the top while scrolling"), type: 'bool', hint: tr("The Navigation card from the sidebar stays in a bar across the top, instead of scrolling away with each view.") }} /></div>{/if}
        <p class="hint">{app.config.layouts[app.device].mode === 'custom' ? tr("This device has its own layout. Cards added anywhere are still added here too.") : tr("Edits here change the tablet layout") + (app.config.layouts[app.device].mode === 'auto' ? " " + tr("— or drag something to start a custom phone layout.") : '.')}</p>
      {/if}
      <div class="fields">
        <Field obj={app.config.layouts[app.device]} f={{ key: 'kiosk', label: tr("Hide Home Assistant's header bar on {value1}", { value1: deviceName }), type: 'bool' }} />
        {#if app.config.layouts[app.device].kiosk}<Field obj={app.config.layouts[app.device]} f={{ key: 'kiosk_sidebar', label: tr("Hide its sidebar too"), type: 'bool', hint: tr("Home Assistant's own menu down the side. It comes back when you leave Panalume, or with a long press in the top-right corner.") }} />{/if}
        <Field obj={app.config.layouts[app.device]} f={{ key: 'hide_pencil', label: tr("Hide the edit pencil on {value1}", { value1: deviceName }), type: 'bool', hint: tr("For wall panels. With this or the header bar hidden, a long press in the top-right corner brings both back for 3 minutes (and for as long as you're editing). Only people allowed to edit can edit.") }} />
        {#if app.config.layouts[app.device].hide_pencil || app.config.layouts[app.device].kiosk}<Field obj={app.config.layouts[app.device]} f={{ key: 'unlock_pin', label: tr("PIN for the hidden corner (optional)"), type: 'text', placeholder: '1234', hint: tr("Asked for on a keypad before the corner brings the header and pencil back. Keeps curious visitors out; it isn't a security lock.") }} />{/if}
        <Field obj={app.config.layouts[app.device]} f={{ key: 'display', label: tr("Sizing on {value1}", { value1: deviceName }), type: 'select', options: Object.entries(DISPLAYS).map(([value, label]) => ({ value, label })) }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'home_view', label: tr("Home view on {value1}", { value1: deviceName }), type: 'select', options: [{ value: '', label: tr("The first view") }, ...app.config.views.map((v) => ({ value: v.id, label: viewName(v) }))], hint: tr("The view this device opens on and goes back to. ?view= in the address does the same and wins.") }} />
        <Field obj={screenOpts} f={{ key: 'home', label: tr("Home view on this screen only"), type: 'select', options: [{ value: '', label: tr("Same as above") }, ...app.config.views.map((v) => ({ value: v.id, label: viewName(v) }))], hint: tr("Saved on this screen, e.g. the kitchen tablet going to Kitchen and the living-room one to Living room, even in kiosk apps that can't change the address.") }} onset={(v) => { screenOpts.home = v; setScreenHome(v); }} />
        <Field obj={screenOpts} f={{ key: 'name', label: tr("This screen's name (for messages)"), type: 'text', placeholder: tr('hallway'), hint: tr("Saved on this screen only. A panalume_notify event from Home Assistant with screen: hallway shows its banner on this screen and no other.") }} onset={(v) => { screenOpts.name = v; setScreenName(v); }} />
        <Field obj={screenOpts} f={{ key: 'hidden', label: tr("Views left out on this screen"), type: 'views', hint: tr("Saved on this screen only, e.g. a tablet for visitors that shouldn't offer the energy or calendar views. They're left out of the Navigation card and the views menu here. It tidies what the screen offers; it isn't a lock.") }} onset={(v) => { screenOpts.hidden = v; setScreenHidden(v); }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'return_mins', label: tr("Go back to the home view after (minutes without a touch, blank = never)"), type: 'number', hint: tr("For wall tablets left on another page. ?return=5 in the address does the same and wins.") }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'popup_secs', label: tr("Close pop-ups after (seconds without a touch, blank = never)"), type: 'number', hint: tr("Each touch inside the pop-up starts the count again.") }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'swipe_views', label: tr("Swipe left and right to change view"), type: 'bool', hint: tr("A quick sideways swipe goes to the next or previous view. Swipes that start on a slider, button, map or anything that scrolls sideways are left to it.") }} />
        {#if app.config.layouts[app.device].swipe_views}<Field obj={app.config.layouts[app.device]} f={{ key: 'swipe_wrap', label: tr("Go round from the last view to the first"), type: 'bool' }} />{/if}
        <Field obj={app.config.layouts[app.device]} f={{ key: 'fill_bottom', label: tr("Use the screen right down to the bottom edge"), type: 'bool', hint: tr("For a wall iPad: cards go under the home bar line instead of stopping short of it. Leave off if you tap cards at the very bottom of the screen.") }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'saver_mins', label: tr("Screensaver after (minutes without a touch, blank = never)"), type: 'number', hint: tr("A dim clock, or your photos, until the screen is tapped. ?saver=10 in the address does the same.") }} />
        {#if Number(app.config.layouts[app.device].saver_mins) > 0}
          <Field obj={app.config.layouts[app.device]} f={{ key: 'saver_photos', label: tr("Screensaver photos (optional)"), type: 'media-folder', hint: tr("A folder or album from Home Assistant's media. Blank for just the clock.") }} />
          {#if app.config.layouts[app.device].saver_photos}<Field obj={app.config.layouts[app.device]} f={{ key: 'saver_no_clock', label: tr("Photos only (no clock over them)"), type: 'bool' }} />{/if}
        {/if}
      </div>
      <DefaultPage admin={app.canEdit} />
      {#if app.device === 'tablet' || app.config.layouts[app.device].mode === 'custom'}
        <div class="fields">
          <Field obj={layout()} f={{ key: 'width', label: tr("Design width (px) — scaled to fit the screen"), type: 'number' }} onset={(v) => setMainWidth((l) => (l.width = v))} />
          <Field obj={app.config} f={{ key: 'new_cards', label: tr("New cards go on"), type: 'select', options: [{ value: '', label: tr("Every layout (tablet, phone and desktop)") }, { value: 'this', label: tr("Only the layout you're editing") }], hint: tr("With \"only this layout\", use Copy to layout… on a card to put it on another device too.") }} />
        </div>
        <h4>{tr("Sidebar")}</h4>
        <div class="fields">
          <Field obj={layout().sidebar} f={{ key: 'enabled', label: tr("Show sidebar"), type: 'bool' }} onset={(v) => setMainWidth((l) => (l.sidebar.enabled = v))} />
          {#if !layout().sidebar.enabled}<p class="hint">{tr("Hidden: its cards are kept and come back when you show it again. Without it, views with no Navigation card get a small views menu in the top corner.")}</p>{/if}
          <Field obj={layout().sidebar} f={{ key: 'side', label: tr("Side"), type: 'select', options: [{ value: 'left', label: tr("Left") }, { value: 'right', label: tr("Right") }, { value: 'top', label: tr("Top (a bar across every view)") }] }} onset={(v) => setSidebarSide(v)} />
          {#if layout().sidebar.side === 'top'}
            <Field obj={layout().sidebar} f={{ key: 'height', label: tr("Height"), type: 'number', placeholder: '100', hint: tr("Put a Navigation card set to Horizontal in it for a menu across the top. It stays in view while the page scrolls.") }} />
          {:else}
            <Field obj={layout().sidebar} f={{ key: 'width', label: tr("Width"), type: 'number' }} onset={(v) => setMainWidth((l) => (l.sidebar.width = v))} />
          {/if}
          {#if app.config.layouts[app.device].display === 'screen'}
            <Field obj={layout().sidebar} f={{ key: 'scaling', label: tr("When a view shrinks to fit the screen"), type: 'select', options: [{ value: 'fixed', label: tr("Sidebar keeps its size") }, { value: 'shared', label: tr("Sidebar shrinks with it") }] }} />
          {/if}
        </div>
      {/if}
      {#if app.device !== 'tablet' && app.config.layouts[app.device].mode === 'custom'}
        <div class="row"><button class="sm" onclick={() => confirm(tr("Replace with the tablet layout scaled to fit?")) && copyLayout('tablet')}>{tr("Copy from tablet layout")}</button></div>
      {/if}
      <h4>{tr("Import")}</h4>
      <button class="sm" disabled={importing} onclick={importFusion}><Icon icon="mdi:import" size="1em" /> {importing ? tr("Importing…") : tr("Import from ha-fusion")}</button>
      <p class="hint">{tr("Rebuilds all three device layouts from your ha-fusion dashboard (rooms, buttons with their templates, cameras, sidebar) and adds an Energy view. Replaces the current dashboard — export first if you want a backup.")}</p>
      <h4>{tr("Backup")}</h4>
      <div class="row">
        <button class="sm" onclick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify($state.snapshot(app.config), null, 2)])); a.download = 'dashboard.json'; a.click(); }}>{tr("Export")}</button>
        <label class="sm file">{tr("Import")}<input type="file" accept=".json" onchange={async (e) => { const f = e.currentTarget.files[0]; if (f && confirm(tr("Replace the whole dashboard?"))) { importConfig(JSON.parse(await f.text())); } }} /></label>
      </div>
    {:else if app.panel === 'views'}
      {#each app.config.views as v, i (v.id)}
        <div class="view" class:cur={app.view === v.id}>
          <div class="row">
            <button class="sm" onclick={() => setView(v.id)}>{tr("Open")}</button>
            <button class="sm" disabled={i === 0} onclick={() => { const a = app.config.views; [a[i - 1], a[i]] = [a[i], a[i - 1]]; changed(); }}><Icon icon="mdi:arrow-up" size="1em" /></button>
            <button class="sm red" disabled={app.config.views.length < 2} onclick={() => confirm(tr("Delete view {value1}?", { value1: viewName(v) })) && removeView(v.id)}><Icon icon="mdi:delete-outline" size="1em" /></button>
          </div>
          <div class="fields">
            <Field obj={v} f={{ key: 'name', label: tr("Name"), type: 'text' }} />
            <Field obj={v} f={{ key: 'icon', label: tr("Icon"), type: 'icon' }} />
            <Field obj={v} f={{ key: 'image', label: tr("Image (URL or path — shown instead of the icon)"), type: 'text' }} />
            <Field obj={v} f={{ key: 'background', label: tr("Background (overrides theme, template ok)"), type: 'text', placeholder: "url(/local/fog.svg) center / cover", hint: tr("Any CSS background, or a template that gives one, e.g. a different picture or gradient for each kind of weather.") }} />
            <Field obj={v} f={{ key: 'css', label: tr("Custom CSS for this view (template ok)"), type: 'textarea', placeholder: "&::before { content: ''; position: absolute; inset: 0; … }", hint: tr("Plain declarations style the view itself; rules such as &::before or & .card style what's in it. @keyframes can go here or in a card's Custom CSS.") }} />
            <Field obj={v} f={{ key: 'badge', label: tr("Badge (template)"), type: 'text', placeholder: "{{ is_state('binary_sensor.kitchen_motion', 'on') }}", hint: tr("Shown on the view's icon in the Navigation card and the views menu: a dot when this is true, or an icon if it gives an icon name (mdi:walk). Empty or false shows nothing.") }} />
            {#if v.badge}<Field obj={v} f={{ key: 'badge_color', label: tr("Badge colour (blank = accent)"), type: 'color' }} />{/if}
            <Field obj={v} f={{ key: 'no_sidebar', label: tr("Hide the sidebar on this view"), type: 'bool', hint: tr("For views you reach another way, e.g. a room opened from a Rooms view, with a Back button instead. The view gets the full width.") }} />
            <Field obj={v} f={{ key: 'visible', label: tr("Shown when (template, blank = always)"), type: 'text', placeholder: "{{ user_name != 'Babysitter' }}", hint: tr("When false, the view is left out of the Navigation card and the views menu, and screens on it go to their own view. Templates can use user_name / user (who's signed in to Home Assistant) to show a view to some people only. It tidies what each person sees; it isn't a lock.") }} />
          </div>
        </div>
      {/each}
      <button class="sm" onclick={() => addView(tr("New view"))}><Icon icon="mdi:plus" size="1em" /> {tr("Add view")}</button>
      {#if areaList?.length}
        <label class="devsw"><span>{tr("Add a view for an area")}</span>
          <select value="" onchange={(ev) => { const id = ev.currentTarget.value; ev.currentTarget.value = ''; addAreaView(id); }}>
            <option value="">{tr("Pick an area…")}</option>
            {#each areaList as a (a.area_id)}<option value={a.area_id}>{a.name}</option>{/each}
          </select>
        </label>
        <p class="hint">{tr("Fills a new view with a card for each thing in the area (lights, switches, thermostats, media players, cameras…) and a list of its sensors. They're normal cards after that.")}</p>
      {/if}
    {:else if app.panel === 'theme'}
      <div class="fields">{#each THEME as f (f.key)}<Field obj={app.config.theme} {f} />{/each}</div>
      <button class="sm" onclick={() => { app.config.theme = { ...DEFAULT_THEME }; changed(); }}>{tr("Reset theme")}</button>
      <h4>{tr("Saved styles")}</h4>
      {#if !styleNames.length}<p class="hint">{tr("None yet. In a card's Style tab,")} <b>{tr("Save as a saved style…")}</b> {tr("turns its look into one that other cards can use.")}</p>{/if}
      {#each styleNames as n (n)}
        {@const users = Object.values(app.config.cards).filter((c) => c.style?.use === n).length}
        <div class="view" class:cur={editingStyle === n}>
          <div class="row">
            <button class="sm" onclick={() => (editingStyle = editingStyle === n ? '' : n)}><Icon icon="mdi:palette-swatch-outline" size="1em" /> {n}</button>
            <span class="hint">{tr('{count} cards', { count: users })}</span>
            <button class="sm red" onclick={() => { if (!confirm(tr("Delete the saved style {n}? Cards using it keep their own settings.", { n }))) return; for (const c of Object.values(app.config.cards)) if (c.style?.use === n) delete c.style.use; delete app.config.styles[n]; changed(); }}><Icon icon="mdi:delete-outline" size="1em" /></button>
          </div>
          {#if editingStyle === n}<div class="fields">{#each STYLE as f (f.key)}<Field obj={app.config.styles[n]} {f} />{/each}</div>{/if}
        </div>
      {/each}
    {/if}
  </div>
</aside>

<style>
  .ed { position: fixed; z-index: 800; background: rgba(16,19,28,.97); display: flex; flex-direction: column; font-size: 14px; }
  /* Docked beside or below the dashboard, always above the toolbar along the bottom edge. */
  .ed.right { top: 0; right: 0; bottom: var(--bar-h); width: var(--pw); border-left: 1px solid rgba(255,255,255,.08); box-shadow: -10px 0 40px rgba(0,0,0,.4); }
  .ed.left { top: 0; left: 0; bottom: var(--bar-h); width: var(--pw); border-right: 1px solid rgba(255,255,255,.08); box-shadow: 10px 0 40px rgba(0,0,0,.4); }
  .ed.bottom { left: 0; right: 0; bottom: var(--bar-h); height: 45dvh; border-top: 1px solid rgba(255,255,255,.1); border-radius: 18px 18px 0 0; box-shadow: 0 -10px 40px rgba(0,0,0,.4); }
  .tabs { display: flex; border-bottom: 1px solid rgba(255,255,255,.08); }
  .tabs button { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 0 8px; background: none; border: 0; color: var(--muted); font: inherit; font-size: 11px; border-bottom: 2px solid transparent; }
  .tabs button.on { color: var(--text); border-bottom-color: var(--accent); }
  .body { flex: 1; overflow: auto; padding: 14px 16px 40px; display: flex; flex-direction: column; gap: 12px; }
  h4 { margin: 8px 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); font-weight: 600; }
  .title { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 16px; }
  .fields { display: flex; flex-direction: column; gap: 10px; }
  .types { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .types button { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 4px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.06); border-radius: 12px; color: inherit; font: inherit; font-size: 12px; text-align: center; }
  .types button:hover { background: rgba(122,162,255,.15); border-color: rgba(122,162,255,.4); }
  .row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .seg { background: rgba(255,255,255,.05); border-radius: 10px; padding: 3px; flex-wrap: nowrap; }
  .seg button { flex: 1; background: none; border: 0; color: var(--muted); padding: 7px 4px; border-radius: 8px; font: inherit; font-size: 13px; }
  .seg button.on { background: rgba(255,255,255,.1); color: var(--text); }
  .sm { display: inline-flex; align-items: center; gap: 5px; background: rgba(255,255,255,.07); border: 0; color: inherit; padding: 7px 11px; border-radius: 9px; font: inherit; font-size: 13px; cursor: pointer; }
  .sm:hover { background: rgba(255,255,255,.13); }
  .sm:disabled { opacity: .35; }
  .red { color: #ff8a8a; }
  .danger { margin-top: 8px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.08); }
  .hint { color: var(--muted); font-size: 13px; line-height: 1.5; margin: 0; }
  .grid4 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .grid4 label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
  .line { display: flex; align-items: center; gap: 8px; font-size: 13px; }
  .line span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .view { padding: 10px; border-radius: 12px; background: rgba(255,255,255,.03); display: flex; flex-direction: column; gap: 8px; }
  .view.cur { outline: 1px solid rgba(122,162,255,.4); }
  .file input { display: none; }
  select.sm { appearance: auto; padding: 6px 8px; }
  .grp { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: var(--muted); background: rgba(122,162,255,.08); border-radius: 10px; padding: 8px 10px; }
  .grp span { flex: 1; min-width: 150px; }
  .devsw { display: flex; align-items: center; gap: 10px; font-size: 13px; padding: 8px 10px; border-radius: 10px; background: rgba(122,162,255,.08); }
  .devsw span { color: var(--muted); }
  .devsw select { flex: 1; min-width: 0; }
  .secs { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
  .secs .lbl { font-size: 12px; color: var(--muted); margin-right: 2px; }
  .secs button { display: inline-flex; align-items: center; gap: 4px; border: 1px solid rgba(122,162,255,.4); background: rgba(122,162,255,.12); color: var(--text); border-radius: 20px; padding: 4px 10px; font-size: 12px; }
  .secs button.some { border-style: dashed; }
  .secs button.off { border-color: rgba(255,255,255,.1); background: none; color: var(--muted); text-decoration: line-through; }
  code { background: rgba(255,255,255,.08); padding: 1px 5px; border-radius: 5px; }
</style>
