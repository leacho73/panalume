<script>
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
    if (!confirm('Replace this dashboard with one built from ha-fusion?')) return;
    importing = true;
    try {
      const r = await fetch('api/fusion');
      const db = await r.json();
      if (!r.ok) throw new Error(db.error || 'Could not read ha-fusion');
      importConfig(fromFusion(db));
      app.view = app.config.views[0].id;
      toast('Imported from ha-fusion');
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
    if (!items.length) return toast(`Nothing in ${a.name} to add`);
    addFilledView(a.name, a.icon, items);
    toast(`Added ${a.name} with ${items.length} card${items.length > 1 ? 's' : ''}`);
  }
  let addTo = $state('main');
  let section = $state('content');

  const STYLE = [
    { key: 'background', label: 'Background', type: 'color', placeholder: 'rgba(...) / gradient / template' },
    { key: 'backgroundImage', label: 'Background image URL', type: 'text' },
    { key: 'color', label: 'Text colour', type: 'color' },
    { key: 'accent', label: 'Accent colour', type: 'color', hint: 'Sliders, dials, graphs and selected buttons on this card.' },
    { key: 'radius', label: 'Corner radius', type: 'text', placeholder: '22' },
    { key: 'padding', label: 'Padding', type: 'text', placeholder: '16' },
    { key: 'border', label: 'Border', type: 'text', placeholder: '1px solid rgba(255,255,255,.1)' },
    { key: 'shadow', label: 'Shadow', type: 'text', placeholder: '0 8px 30px rgba(0,0,0,.3)' },
    { key: 'blur', label: 'Glass blur', type: 'text', placeholder: '18', hint: 'How much the background blurs behind this card (frosted glass).' },
    { key: 'opacity', label: 'Opacity', type: 'text', placeholder: '1' },
    { key: 'font', label: 'Font family', type: 'text' },
    { key: 'fontSize', label: 'Font size', type: 'text', placeholder: '16' },
    { key: 'fontWeight', label: 'Font weight', type: 'select', options: ['', '300', '400', '500', '600', '700'] },
    { key: 'align', label: 'Text align', type: 'select', options: ['', 'left', 'center', 'right'] },
    { key: 'scale', label: 'Content size % (text, buttons, everything — also the −/+ under the card)', type: 'number' },
    { key: 'css', label: 'Custom CSS', type: 'textarea', hint: 'Declarations style the card, e.g. border-radius: 30px. Rules style parts inside it, e.g. & .name { white-space: normal }.' },
  ];
  const ACTIONS = ['default', 'toggle', 'more-info', 'fullscreen', 'popup', 'navigate', 'back', 'home', 'ha-page', 'service', 'url', 'none'];
  const actFields = (a) => [
    { key: 'action', label: 'Action', type: 'select', options: ACTIONS },
    ...(a?.action === 'more-info' || a?.action === 'toggle' || a?.action === 'fullscreen' ? [{ key: 'entity', label: 'Entity (blank: the card’s own)', type: 'entity' }] : []),
    ...(a?.action === 'popup' ? [{ key: 'title', label: 'Pop-up title', type: 'text' }, { key: 'cards', label: 'Cards in pop-up', type: 'cards' }] : []),
    ...(a?.action === 'navigate' ? [{ key: 'view', label: 'View', type: 'select', options: app.config.views.map((v) => ({ value: v.id, label: viewName(v) })) }] : []),
    ...(a?.action === 'service' ? [{ key: 'service', label: 'Service (domain.service)', type: 'text', placeholder: 'light.turn_on' }, { key: 'data', label: 'Data (JSON, template ok)', type: 'textarea', hint: 'e.g. {"brightness_pct": 50}. For a script, call it directly (script.my_script) and put its fields here, with no "data" wrapper.' }] : []),
    ...(a?.action === 'ha-page' ? [{ key: 'path', label: 'Home Assistant page', type: 'text', placeholder: '/config/devices/dashboard', hint: 'The part of the address after the Home Assistant host, e.g. /lovelace/energy or /history. Template ok. Where Panalume isn\'t opened through Home Assistant (direct port, Docker), use the full address instead.' }] : []),
    ...(a?.action === 'url' ? [{ key: 'url', label: 'URL', type: 'text' }] : []),
  ];
  // Double tap does nothing unless it's set; a card with one waits a moment after a tap
  // in case a second one follows (#224).
  const dblFields = (a) => actFields(a).map((f) => (f.key === 'action' ? { ...f, options: ['none', ...ACTIONS.filter((x) => x !== 'default' && x !== 'none')], hint: 'With a double tap set, a single tap waits a quarter of a second in case a second tap follows.' } : f));
  // Copy and paste a card's look (its Style tab), remembered on this screen; and saved
  // styles that cards can use, so changing one changes them all (#177).
  let styleClip = $state((() => { try { return JSON.parse(localStorage.getItem('hd-style-clip') || 'null'); } catch { return null; } })());
  function copyStyle(c) {
    styleClip = $state.snapshot(c.style || {});
    try { localStorage.setItem('hd-style-clip', JSON.stringify(styleClip)); } catch {}
    toast('Style copied');
  }
  function pasteStyle(list) {
    if (!styleClip) return;
    for (const c of list) c.style = structuredClone($state.snapshot(styleClip));
    changed();
    toast(list.length > 1 ? `Style pasted on ${list.length} cards` : 'Style pasted');
  }
  const selectedCards = () => { const l = zoneList(app.selected.zone); return selectionSet().map((i) => app.config.cards[l[i]?.card]).filter(Boolean); };
  function saveStyle(c) {
    const n = prompt('A name for this style, e.g. Glass or Room heading', '');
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
  const CARD_ACTIONS_HINT = '<b>Duplicate</b> and <b>Copy to view</b> make separate cards. <b>Copy to layout</b> can put the <i>same</i> card on another device (edit it once, both change) or a separate copy. <b>Move to view</b> moves it on every device. <b>Remove from this device</b> takes it off this view here only; <b>Delete everywhere</b> removes it from every view, device and pop-up.';
  const THEME = [
    { key: 'background', label: 'Page background (css)', type: 'textarea' },
    { key: 'sidebarBg', label: 'Sidebar background', type: 'color' },
    { key: 'text', label: 'Text', type: 'color' },
    { key: 'muted', label: 'Secondary text', type: 'color', hint: 'Smaller text such as names, units and labels.' },
    { key: 'accent', label: 'Accent colour', type: 'color', hint: 'Sliders, dials, graphs, links and selected buttons.' },
    { key: 'on', label: '“On” colour', type: 'color', hint: 'Icons and toggles of things that are on, like switches. Lights use their own colour.' },
    { key: 'cardBg', label: 'Card background', type: 'color' },
    { key: 'cardBorder', label: 'Card border', type: 'text' },
    { key: 'cardShadow', label: 'Card shadow', type: 'text' },
    { key: 'cardRadius', label: 'Card radius', type: 'number' },
    { key: 'cardPadding', label: 'Card padding', type: 'number' },
    { key: 'cardScale', label: 'Card content size %', type: 'number', hint: 'Makes everything inside every card bigger or smaller.' },
    { key: 'cardBlur', label: 'Card glass blur', type: 'number', hint: 'How much the page background blurs behind cards (frosted glass). 0 turns it off, which is fastest on older tablets.' },
    { key: 'font', label: 'Font family', type: 'text' },
    { key: 'fontUrl', label: 'Font stylesheet URL (e.g. Google Fonts)', type: 'text' },
    { key: 'customCss', label: 'Custom CSS (global)', type: 'textarea' },
  ];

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
    {#each [['add', 'mdi:plus', 'Add'], ['card', 'mdi:card-bulleted-settings-outline', 'Card'], ['layout', 'mdi:devices', 'Layout'], ['views', 'mdi:view-dashboard-outline', 'Views'], ['theme', 'mdi:palette-outline', 'Theme']] as [k, ic, l]}
      <button class:on={app.panel === k} onclick={() => (app.panel = k)}><Icon icon={ic} size="1.2em" /><span>{l}</span></button>
    {/each}
  </div>

  <div class="body">
    {#if app.panel === 'add'}
      <div class="row seg">
        <button class:on={addTo === 'main'} onclick={() => (addTo = 'main')}>Main area</button>
        <button class:on={addTo === 'sidebar'} disabled={!sidebarOn(layout())} onclick={() => (addTo = 'sidebar')}>Sidebar</button>
      </div>
      {#each categories as cat}
        {@const list = Object.values(cards).filter((c) => c.meta.category === cat)}
        {#if list.length}
          <h4>{cat}</h4>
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
        <h4>Existing cards not on this device</h4>
        {#each unplaced as c}
          <div class="line"><span>{label(c)}</span><button class="sm" onclick={() => placeExisting(c.id, addTo === 'sidebar' && sidebarOn(layout()) ? 'sidebar' : app.view)}>Place</button></div>
        {/each}
      {/if}
    {:else if app.panel === 'card'}
      {#if multiCount > 1 && app.single === false && app.multi.length > 1}
        <div class="title"><Icon icon="mdi:select-group" size="1.3em" /> {multiCount} cards selected</div>
        <div class="row">
          <button class="sm" onclick={groupSelected}><Icon icon="mdi:group" size="1em" /> Group (Ctrl+G)</button>
          <button class="sm" onclick={ungroupSelected}><Icon icon="mdi:ungroup" size="1em" /> Ungroup</button>
        </div>
        {#if styleClip}<div class="row"><button class="sm" onclick={() => pasteStyle(selectedCards())}><Icon icon="mdi:content-paste" size="1em" /> Paste style on all {multiCount}</button></div>{/if}
        <h4>Align &amp; size</h4>
        <div class="row">
          {#each [['left', 'mdi:align-horizontal-left'], ['top', 'mdi:align-vertical-top'], ['width', 'mdi:arrow-expand-horizontal'], ['height', 'mdi:arrow-expand-vertical']] as [k, ic]}
            <button class="sm" onclick={() => align(k)} title={k === 'width' || k === 'height' ? `Same ${k}` : `Align ${k}`}><Icon icon={ic} size="1.1em" /> {k === 'width' || k === 'height' ? `Same ${k}` : `Align ${k}`}</button>
          {/each}
          <button class="sm" onclick={() => align('hspace')} title="Equal gaps side to side, including to the card or edge just beyond each end"><Icon icon="mdi:distribute-horizontal-center" size="1.1em" /> Space evenly ↔</button>
          <button class="sm" onclick={() => align('vspace')} title="Equal gaps top to bottom, including to the card just above and below"><Icon icon="mdi:distribute-vertical-center" size="1.1em" /> Space evenly ↕</button>
        </div>
        {#each multiTypes as g (g.type)}
          <h4>{g.list.length > 1 ? `All ${g.list.length}` : 'The'} {g.meta.name} card{g.list.length > 1 ? 's' : ''}</h4>
          <div class="secs">
            {#each g.meta.fields.filter((f) => f.type === 'bool') as f (f.key)}
              {@const on = g.list.every((c) => boolOf(c, f))}
              {@const some = !on && g.list.some((c) => boolOf(c, f))}
              <button class:off={!on && !some} class:some onclick={() => toggleBoolAll(g.list, f)}><Icon icon={on ? 'mdi:check' : some ? 'mdi:minus' : 'mdi:close'} size="1em" /> {f.label}</button>
            {/each}
            {#each g.meta.sections || [] as sct}
              {@const off = allHidden(g.list, sct.key)}
              {@const some = !off && g.list.some((c) => c.props.hide?.[sct.key])}
              <button class:off class:some onclick={() => toggleSectionAll(g.list, sct.key)} title={some ? 'Hidden on some of them: tap to hide on all' : ''}><Icon icon={off ? 'mdi:eye-off-outline' : some ? 'mdi:eye-minus-outline' : 'mdi:eye'} size="1em" /> {sct.label}</button>
            {/each}
          </div>
        {/each}
        <p class="hint">Drag any selected card to move them all. Shift/Ctrl-click to add or remove cards; drag a box on empty space to select.</p>
        <div class="row danger">
          <select class="sm" value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) copyToView(v); }} title="A separate copy on another view: editing one doesn't change the other"><option value="">Copy to view…</option>{#each app.config.views as v (v.id)}<option value={v.id}>{viewName(v)}{v.id === app.view ? ' (this view)' : ''}</option>{/each}</select>
          <select class="sm" value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) moveToView(v); }} title="Move it to another view, on every device's layout"><option value="">Move to view…</option>{#each app.config.views.filter((v) => v.id !== app.selected?.zone) as v (v.id)}<option value={v.id}>{viewName(v)}</option>{/each}</select>
          {#if otherLayouts().length}<select class="sm" value="" onchange={(e) => { const [d, how] = e.currentTarget.value.split('|'); e.currentTarget.value = ''; if (d) copyToLayout(d, how === 'copy'); }} title="Put it on another device's layout"><option value="">Copy to layout…</option>{#each otherLayouts() as d (d)}<option value={d}>{DEVICES[d].label}: the same card (changes in step)</option><option value="{d}|copy">{DEVICES[d].label}: a separate copy</option>{/each}</select>{/if}
          <button class="sm" onclick={() => removeSelected(false)} title="Takes them off this device's layout only. They stay on other layouts and in pop-ups."><Icon icon="mdi:eye-off-outline" size="1em" /> Remove from this device</button>
          <button class="sm red" onclick={() => confirm(`Delete ${multiCount} cards from every layout?`) && removeSelected(true)} title="Deletes them from every view, every device and every pop-up"><Icon icon="mdi:delete-outline" size="1em" /> Delete everywhere</button>
        </div>
        <p class="hint">{@html CARD_ACTIONS_HINT}</p>
      {:else if !card}
        <p class="hint">Select a card to edit it, or use <b>Add</b> to create one. Drag cards to move them; drag any edge or corner to resize. Hold Shift for pixel-precise moves. Arrow keys nudge, Delete removes, Ctrl+D duplicates.</p>
      {:else}
        <div class="title"><Icon icon={def?.meta.icon} size="1.3em" /> {def?.meta.name || card.type}</div>
        {#if place?.group}
          <div class="grp">
            <Icon icon="mdi:group" size="1.1em" />
            <span>{app.single ? 'Editing one card of a group' : `In a group of ${multiCount} — moves together. Double-tap a card to move it alone.`}</span>
            {#if app.single}<button class="sm" onclick={() => (app.single = false)}>Whole group</button>{/if}
            <button class="sm" onclick={ungroupSelected}>Ungroup</button>
          </div>
          <div class="fields">
            <Field obj={{ close: groupCloses() }} f={{ key: 'close', label: 'Close gaps when a card in this group is hidden', type: 'bool', hint: 'Outside edit mode, the group\'s cards below a hidden one (Visible when) move up. Cards outside the group stay where they are.' }} onset={(v) => setGroupCloses(v)} />
          </div>
        {/if}
        <div class="seg row">
          {#each [['content', 'Content'], ['style', 'Style'], ['actions', 'Actions'], ['position', 'Size']] as [k, l]}
            <button class:on={section === k} onclick={() => (section = k)}>{l}</button>
          {/each}
        </div>
        {#if section === 'content'}
          {#if swaps.length}
            <label class="devsw"><span>Card type</span>
              <select value="" onchange={(ev) => { const m = cards[ev.currentTarget.value]?.meta; ev.currentTarget.value = ''; if (!m) return; changeType(card, m.type, m); toast(`Changed to ${m.name}`); }}>
                <option value="">{def?.meta.name} — change to…</option>
                {#each swaps as m (m.type)}<option value={m.type}>{m.name}</option>{/each}
              </select>
            </label>
          {/if}
          {#if sections.length}
            <div class="secs">
              <span class="lbl">Show</span>
              {#each sections as sct}
                <button class:off={card.props.hide?.[sct.key]} onclick={() => toggleSection(sct.key)}><Icon icon={card.props.hide?.[sct.key] ? 'mdi:eye-off-outline' : 'mdi:eye'} size="1em" /> {sct.label}</button>
              {/each}
            </div>
          {/if}
          {@const own = def?.meta.devices?.(card.props)}
          {@const dev = own ? null : devices(card.props, def?.meta.fields || [])}
          {#if own}
            <!-- The card knows its own devices (e.g. cars of different makes): switching refills it. -->
            <label class="devsw"><span>Device</span>
              <select value="" onchange={(ev) => { const o = own.others.find((x) => x.id === ev.currentTarget.value); ev.currentTarget.value = ''; if (!o) return; const keepName = card.props.name && card.props.name !== own.current; for (const f of def.meta.fields) if (f.type === 'entity') card.props[f.key] = ''; Object.assign(card.props, o.props, keepName ? { name: card.props.name } : {}); changed(); toast(`Switched to ${o.name}`); }}>
                <option value="">{own.current || 'Pick one…'}</option>
                {#each own.others as o (o.id)}<option value={o.id}>Switch to {o.name}</option>{/each}
              </select>
            </label>
          {:else if dev}
            <label class="devsw"><span>Device</span>
              <select value="" onchange={(ev) => { const to = ev.currentTarget.value; if (!to) return; const was = dev.name, nn = dev.others.find((o) => o.prefix === to)?.name; const n = switchDevice(card.props, def.meta.fields, dev.prefix, to); if (nn && card.props.name === was) card.props.name = nn; changed(); toast(n ? `Switched — ${n} setting${n > 1 ? 's' : ''} had no match on that device` : 'Switched every entity to the other device'); ev.currentTarget.value = ''; }}>
                <option value="">{dev.name}</option>
                {#each dev.others as o (o.prefix)}<option value={o.prefix}>Switch to {o.name}</option>{/each}
              </select>
            </label>
          {/if}
          <div class="fields">{#each def?.meta.fields || [] as f (f.key)}<Field obj={card.props} {f} hide={f.section && card.props.hide?.[f.section]} ontoggle={f.section ? () => toggleSection(f.section) : null} />{/each}</div>
          <Field obj={card} f={{ key: 'visible', label: 'Visible when (template, blank = always)', type: 'text', placeholder: "{{ is_state('sun.sun','below_horizon') }}" }} />
        {:else if section === 'style'}
          <div class="row">
            <button class="sm" onclick={() => copyStyle(card)}><Icon icon="mdi:content-copy" size="1em" /> Copy style</button>
            <button class="sm" disabled={!styleClip} onclick={() => pasteStyle([card])}><Icon icon="mdi:content-paste" size="1em" /> Paste style</button>
            <button class="sm" onclick={() => saveStyle(card)}><Icon icon="mdi:palette-swatch-outline" size="1em" /> Save as a saved style…</button>
          </div>
          {#if styleNames.length}<div class="fields"><Field obj={card.style} f={{ key: 'use', label: 'Use a saved style', type: 'select', options: [{ value: '', label: 'None' }, ...styleNames.map((n) => ({ value: n, label: n }))], hint: 'Picking one starts the card afresh from that style; anything you then set below wins over it. Edit saved styles in the Theme tab.' }} onset={(v) => { card.style = v ? { use: v } : { ...card.style, use: '' }; changed(); }} /></div>{/if}
          <div class="fields">{#each STYLE as f (f.key)}<Field obj={card.style} {f} />{/each}</div>
          <button class="sm" onclick={() => { card.style = {}; changed(); }}>Reset style</button>
        {:else if section === 'actions'}
          <h4>Tap</h4>
          <div class="fields">{#each actFields(card.tap) as f (f.key)}<Field obj={card.tap} {f} />{/each}</div>
          <h4>Hold</h4>
          <div class="fields">{#each actFields(card.hold) as f (f.key)}<Field obj={card.hold} {f} />{/each}</div>
          <h4>Double tap</h4>
          {#if card.double_tap}<div class="fields">{#each dblFields(card.double_tap) as f (f.key)}<Field obj={card.double_tap} {f} />{/each}</div>{/if}
          <Field obj={card} f={{ key: 'popupHeight', label: 'Height when shown inside a pop-up', type: 'number' }} />
        {:else}
          <div class="grid4">
            {#each [['x', 'X'], ['y', 'Y'], ['w', 'Width'], ['h', 'Height']] as [k, l]}
              <label>{l}<input type="number" step="10" value={place[k]} onfocus={() => (sizing = sizeOf())} oninput={(e) => typeSize(k, e.currentTarget.value)} onblur={(e) => leaveSize(k, e.currentTarget)} /></label>
            {/each}
          </div>
          <div class="row">
            <button class="sm" onclick={() => { place.x = 0; place.w = zoneWidth(app.selected.zone); changed(); }}>Full width</button>
            <button class="sm" onclick={() => { place.z = (place.z || 0) + 1; changed(); }}>Bring forward</button>
            <button class="sm" onclick={() => { place.z = (place.z || 0) - 1; changed(); }}>Send back</button>
          </div>
        {/if}
        <div class="row danger">
          <button class="sm" onclick={duplicateSelected} title="A separate copy next to this one, on this view"><Icon icon="mdi:content-copy" size="1em" /> Duplicate here</button>
          <select class="sm" value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) copyToView(v); }} title="A separate copy on another view: editing one doesn't change the other"><option value="">Copy to view…</option>{#each app.config.views as v (v.id)}<option value={v.id}>{viewName(v)}{v.id === app.view ? ' (this view)' : ''}</option>{/each}</select>
          <select class="sm" value="" onchange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v) moveToView(v); }} title="Move it to another view, on every device's layout"><option value="">Move to view…</option>{#each app.config.views.filter((v) => v.id !== app.selected?.zone) as v (v.id)}<option value={v.id}>{viewName(v)}</option>{/each}</select>
          {#if otherLayouts().length}<select class="sm" value="" onchange={(e) => { const [d, how] = e.currentTarget.value.split('|'); e.currentTarget.value = ''; if (d) copyToLayout(d, how === 'copy'); }} title="Put it on another device's layout"><option value="">Copy to layout…</option>{#each otherLayouts() as d (d)}<option value={d}>{DEVICES[d].label}: the same card (changes in step)</option><option value="{d}|copy">{DEVICES[d].label}: a separate copy</option>{/each}</select>{/if}
          <button class="sm" onclick={() => removeSelected(false)} title="Takes it off this device's layout only. It stays on other layouts and in pop-ups."><Icon icon="mdi:eye-off-outline" size="1em" /> Remove from this device</button>
          <button class="sm red" onclick={() => (multiCount < 2 || confirm(`Delete all ${multiCount} cards in this group?`)) && removeSelected(true)}><Icon icon="mdi:delete-outline" size="1em" /> Delete{multiCount > 1 ? ` group (${multiCount})` : ''} everywhere</button>
        </div>
        <p class="hint">{@html CARD_ACTIONS_HINT}</p>
      {/if}
    {:else if app.panel === 'layout'}
      <h4>Devices</h4>
      <p class="hint">This screen: {innerWidth}×{innerHeight}, showing <b>{DEVICES[app.device].label}</b>{param('device') ? ' (set by ?device= in the address)' : ''}.</p>
      <div class="row seg">
        {#each Object.entries(DEVICES) as [k, d]}<button class:on={app.device === k} onclick={() => { app.device = k; app.selected = null; app.multi = []; }}>{d.label}</button>{/each}
      </div>
      <div class="fields">
        <Field obj={screenOpts} f={{ key: 'device', label: 'Layout on this screen', type: 'select', options: [{ value: '', label: 'Automatic' }, ...Object.entries(DEVICES).map(([value, d]) => ({ value, label: d.label }))], hint: 'Saved on this screen, e.g. a big tablet that shows the desktop layout. ?device= in the address does the same and wins.' }} onset={(v) => { screenOpts.device = v; setScreenDevice(v); }} />
      </div>
      {#if app.device === 'tablet'}
        <p class="hint">The <b>tablet layout</b> is the main one: phones and desktops show it too unless you give them their own. Pin a screen to a device with <code>?device=phone</code> / <code>desktop</code> in the URL.</p>
      {:else}
        <div class="fields">
          <Field obj={{ mode: app.config.layouts[app.device].mode }} f={{ key: 'mode', label: `${DEVICES[app.device].label} shows`, type: 'select', options: Object.entries(MODES).map(([value, label]) => ({ value, label })) }} onset={(v) => (v === 'custom' || confirm('Discard this device\'s own layout?')) && setMode(app.device, v)} />
        </div>
        {#if app.config.layouts[app.device].mode === 'auto'}<div class="fields"><Field obj={app.config.layouts[app.device]} f={{ key: 'pin_nav', label: 'Keep the navigation at the top while scrolling', type: 'bool', hint: 'The Navigation card from the sidebar stays in a bar across the top, instead of scrolling away with each view.' }} /></div>{/if}
        <p class="hint">{app.config.layouts[app.device].mode === 'custom' ? 'This device has its own layout. Cards added anywhere are still added here too.' : 'Edits here change the tablet layout' + (app.config.layouts[app.device].mode === 'auto' ? ' — or drag something to start a custom phone layout.' : '.')}</p>
      {/if}
      <div class="fields">
        <Field obj={app.config.layouts[app.device]} f={{ key: 'kiosk', label: `Hide Home Assistant's header bar on ${app.device === 'tablet' ? 'tablets' : DEVICES[app.device].label.toLowerCase() + 's'}`, type: 'bool' }} />
        {#if app.config.layouts[app.device].kiosk}<Field obj={app.config.layouts[app.device]} f={{ key: 'kiosk_sidebar', label: 'Hide its sidebar too', type: 'bool', hint: 'Home Assistant\'s own menu down the side. It comes back when you leave Panalume, or with a long press in the top-right corner.' }} />{/if}
        <Field obj={app.config.layouts[app.device]} f={{ key: 'hide_pencil', label: `Hide the edit pencil on ${app.device === 'tablet' ? 'tablets' : DEVICES[app.device].label.toLowerCase() + 's'}`, type: 'bool', hint: 'For wall panels. With this or the header bar hidden, a long press in the top-right corner brings both back for 3 minutes (and for as long as you\'re editing). Only people allowed to edit can edit.' }} />
        {#if app.config.layouts[app.device].hide_pencil || app.config.layouts[app.device].kiosk}<Field obj={app.config.layouts[app.device]} f={{ key: 'unlock_pin', label: 'PIN for the hidden corner (optional)', type: 'text', placeholder: '1234', hint: 'Asked for on a keypad before the corner brings the header and pencil back. Keeps curious visitors out; it isn\'t a security lock.' }} />{/if}
        <Field obj={app.config.layouts[app.device]} f={{ key: 'display', label: `Sizing on ${app.device === 'tablet' ? 'tablets' : DEVICES[app.device].label.toLowerCase() + 's'}`, type: 'select', options: Object.entries(DISPLAYS).map(([value, label]) => ({ value, label })) }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'home_view', label: `Home view on ${app.device === 'tablet' ? 'tablets' : DEVICES[app.device].label.toLowerCase() + 's'}`, type: 'select', options: [{ value: '', label: 'The first view' }, ...app.config.views.map((v) => ({ value: v.id, label: viewName(v) }))], hint: 'The view this device opens on and goes back to. ?view= in the address does the same and wins.' }} />
        <Field obj={screenOpts} f={{ key: 'home', label: 'Home view on this screen only', type: 'select', options: [{ value: '', label: 'Same as above' }, ...app.config.views.map((v) => ({ value: v.id, label: viewName(v) }))], hint: 'Saved on this screen, e.g. the kitchen tablet going to Kitchen and the living-room one to Living room, even in kiosk apps that can\'t change the address.' }} onset={(v) => { screenOpts.home = v; setScreenHome(v); }} />
        <Field obj={screenOpts} f={{ key: 'name', label: 'This screen\'s name (for messages)', type: 'text', placeholder: 'hallway', hint: 'Saved on this screen only. A panalume_notify event from Home Assistant with screen: hallway shows its banner on this screen and no other.' }} onset={(v) => { screenOpts.name = v; setScreenName(v); }} />
        <Field obj={screenOpts} f={{ key: 'hidden', label: 'Views left out on this screen', type: 'views', hint: 'Saved on this screen only, e.g. a tablet for visitors that shouldn\'t offer the energy or calendar views. They\'re left out of the Navigation card and the views menu here. It tidies what the screen offers; it isn\'t a lock.' }} onset={(v) => { screenOpts.hidden = v; setScreenHidden(v); }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'return_mins', label: 'Go back to the home view after (minutes without a touch, blank = never)', type: 'number', hint: 'For wall tablets left on another page. ?return=5 in the address does the same and wins.' }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'popup_secs', label: 'Close pop-ups after (seconds without a touch, blank = never)', type: 'number', hint: 'Each touch inside the pop-up starts the count again.' }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'swipe_views', label: 'Swipe left and right to change view', type: 'bool', hint: 'A quick sideways swipe goes to the next or previous view. Swipes that start on a slider, button, map or anything that scrolls sideways are left to it.' }} />
        {#if app.config.layouts[app.device].swipe_views}<Field obj={app.config.layouts[app.device]} f={{ key: 'swipe_wrap', label: 'Go round from the last view to the first', type: 'bool' }} />{/if}
        <Field obj={app.config.layouts[app.device]} f={{ key: 'fill_bottom', label: 'Use the screen right down to the bottom edge', type: 'bool', hint: 'For a wall iPad: cards go under the home bar line instead of stopping short of it. Leave off if you tap cards at the very bottom of the screen.' }} />
        <Field obj={app.config.layouts[app.device]} f={{ key: 'saver_mins', label: 'Screensaver after (minutes without a touch, blank = never)', type: 'number', hint: 'A dim clock, or your photos, until the screen is tapped. ?saver=10 in the address does the same.' }} />
        {#if Number(app.config.layouts[app.device].saver_mins) > 0}
          <Field obj={app.config.layouts[app.device]} f={{ key: 'saver_photos', label: 'Screensaver photos (optional)', type: 'media-folder', hint: 'A folder or album from Home Assistant\'s media. Blank for just the clock.' }} />
          {#if app.config.layouts[app.device].saver_photos}<Field obj={app.config.layouts[app.device]} f={{ key: 'saver_no_clock', label: 'Photos only (no clock over them)', type: 'bool' }} />{/if}
        {/if}
      </div>
      <DefaultPage admin={app.canEdit} />
      {#if app.device === 'tablet' || app.config.layouts[app.device].mode === 'custom'}
        <div class="fields">
          <Field obj={layout()} f={{ key: 'width', label: 'Design width (px) — scaled to fit the screen', type: 'number' }} onset={(v) => setMainWidth((l) => (l.width = v))} />
          <Field obj={app.config} f={{ key: 'new_cards', label: 'New cards go on', type: 'select', options: [{ value: '', label: 'Every layout (tablet, phone and desktop)' }, { value: 'this', label: 'Only the layout you\'re editing' }], hint: 'With "only this layout", use Copy to layout… on a card to put it on another device too.' }} />
        </div>
        <h4>Sidebar</h4>
        <div class="fields">
          <Field obj={layout().sidebar} f={{ key: 'enabled', label: 'Show sidebar', type: 'bool' }} onset={(v) => setMainWidth((l) => (l.sidebar.enabled = v))} />
          {#if !layout().sidebar.enabled}<p class="hint">Hidden: its cards are kept and come back when you show it again. Without it, views with no Navigation card get a small views menu in the top corner.</p>{/if}
          <Field obj={layout().sidebar} f={{ key: 'side', label: 'Side', type: 'select', options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'top', label: 'Top (a bar across every view)' }] }} onset={(v) => setSidebarSide(v)} />
          {#if layout().sidebar.side === 'top'}
            <Field obj={layout().sidebar} f={{ key: 'height', label: 'Height', type: 'number', placeholder: '100', hint: 'Put a Navigation card set to Horizontal in it for a menu across the top. It stays in view while the page scrolls.' }} />
          {:else}
            <Field obj={layout().sidebar} f={{ key: 'width', label: 'Width', type: 'number' }} onset={(v) => setMainWidth((l) => (l.sidebar.width = v))} />
          {/if}
          {#if app.config.layouts[app.device].display === 'screen'}
            <Field obj={layout().sidebar} f={{ key: 'scaling', label: 'When a view shrinks to fit the screen', type: 'select', options: [{ value: 'fixed', label: 'Sidebar keeps its size' }, { value: 'shared', label: 'Sidebar shrinks with it' }] }} />
          {/if}
        </div>
      {/if}
      {#if app.device !== 'tablet' && app.config.layouts[app.device].mode === 'custom'}
        <div class="row"><button class="sm" onclick={() => confirm('Replace with the tablet layout scaled to fit?') && copyLayout('tablet')}>Copy from tablet layout</button></div>
      {/if}
      <h4>Import</h4>
      <button class="sm" disabled={importing} onclick={importFusion}><Icon icon="mdi:import" size="1em" /> {importing ? 'Importing…' : 'Import from ha-fusion'}</button>
      <p class="hint">Rebuilds all three device layouts from your ha-fusion dashboard (rooms, buttons with their templates, cameras, sidebar) and adds an Energy view. Replaces the current dashboard — export first if you want a backup.</p>
      <h4>Backup</h4>
      <div class="row">
        <button class="sm" onclick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify($state.snapshot(app.config), null, 2)])); a.download = 'dashboard.json'; a.click(); }}>Export</button>
        <label class="sm file">Import<input type="file" accept=".json" onchange={async (e) => { const f = e.currentTarget.files[0]; if (f && confirm('Replace the whole dashboard?')) { importConfig(JSON.parse(await f.text())); } }} /></label>
      </div>
    {:else if app.panel === 'views'}
      {#each app.config.views as v, i (v.id)}
        <div class="view" class:cur={app.view === v.id}>
          <div class="row">
            <button class="sm" onclick={() => setView(v.id)}>Open</button>
            <button class="sm" disabled={i === 0} onclick={() => { const a = app.config.views; [a[i - 1], a[i]] = [a[i], a[i - 1]]; changed(); }}><Icon icon="mdi:arrow-up" size="1em" /></button>
            <button class="sm red" disabled={app.config.views.length < 2} onclick={() => confirm(`Delete view ${viewName(v)}?`) && removeView(v.id)}><Icon icon="mdi:delete-outline" size="1em" /></button>
          </div>
          <div class="fields">
            <Field obj={v} f={{ key: 'name', label: 'Name', type: 'text' }} />
            <Field obj={v} f={{ key: 'icon', label: 'Icon', type: 'icon' }} />
            <Field obj={v} f={{ key: 'image', label: 'Image (URL or path — shown instead of the icon)', type: 'text' }} />
            <Field obj={v} f={{ key: 'background', label: 'Background (overrides theme, template ok)', type: 'text', placeholder: "url(/local/fog.svg) center / cover", hint: 'Any CSS background, or a template that gives one, e.g. a different picture or gradient for each kind of weather.' }} />
            <Field obj={v} f={{ key: 'css', label: 'Custom CSS for this view (template ok)', type: 'textarea', placeholder: "&::before { content: ''; position: absolute; inset: 0; … }", hint: 'Plain declarations style the view itself; rules such as &::before or & .card style what\'s in it. @keyframes can go here or in a card\'s Custom CSS.' }} />
            <Field obj={v} f={{ key: 'badge', label: 'Badge (template)', type: 'text', placeholder: "{{ is_state('binary_sensor.kitchen_motion', 'on') }}", hint: 'Shown on the view\'s icon in the Navigation card and the views menu: a dot when this is true, or an icon if it gives an icon name (mdi:walk). Empty or false shows nothing.' }} />
            {#if v.badge}<Field obj={v} f={{ key: 'badge_color', label: 'Badge colour (blank = accent)', type: 'color' }} />{/if}
            <Field obj={v} f={{ key: 'no_sidebar', label: 'Hide the sidebar on this view', type: 'bool', hint: 'For views you reach another way, e.g. a room opened from a Rooms view, with a Back button instead. The view gets the full width.' }} />
            <Field obj={v} f={{ key: 'visible', label: 'Shown when (template, blank = always)', type: 'text', placeholder: "{{ user_name != 'Babysitter' }}", hint: 'When false, the view is left out of the Navigation card and the views menu, and screens on it go to their own view. Templates can use user_name / user (who\'s signed in to Home Assistant) to show a view to some people only. It tidies what each person sees; it isn\'t a lock.' }} />
          </div>
        </div>
      {/each}
      <button class="sm" onclick={() => addView('New view')}><Icon icon="mdi:plus" size="1em" /> Add view</button>
      {#if areaList?.length}
        <label class="devsw"><span>Add a view for an area</span>
          <select value="" onchange={(ev) => { const id = ev.currentTarget.value; ev.currentTarget.value = ''; addAreaView(id); }}>
            <option value="">Pick an area…</option>
            {#each areaList as a (a.area_id)}<option value={a.area_id}>{a.name}</option>{/each}
          </select>
        </label>
        <p class="hint">Fills a new view with a card for each thing in the area (lights, switches, thermostats, media players, cameras…) and a list of its sensors. They're normal cards after that.</p>
      {/if}
    {:else if app.panel === 'theme'}
      <div class="fields">{#each THEME as f (f.key)}<Field obj={app.config.theme} {f} />{/each}</div>
      <button class="sm" onclick={() => { app.config.theme = { ...DEFAULT_THEME }; changed(); }}>Reset theme</button>
      <h4>Saved styles</h4>
      {#if !styleNames.length}<p class="hint">None yet. In a card's Style tab, <b>Save as a saved style…</b> turns its look into one that other cards can use.</p>{/if}
      {#each styleNames as n (n)}
        {@const users = Object.values(app.config.cards).filter((c) => c.style?.use === n).length}
        <div class="view" class:cur={editingStyle === n}>
          <div class="row">
            <button class="sm" onclick={() => (editingStyle = editingStyle === n ? '' : n)}><Icon icon="mdi:palette-swatch-outline" size="1em" /> {n}</button>
            <span class="hint">{users} card{users === 1 ? '' : 's'}</span>
            <button class="sm red" onclick={() => { if (!confirm(`Delete the saved style ${n}? Cards using it keep their own settings.`)) return; for (const c of Object.values(app.config.cards)) if (c.style?.use === n) delete c.style.use; delete app.config.styles[n]; changed(); }}><Icon icon="mdi:delete-outline" size="1em" /></button>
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
