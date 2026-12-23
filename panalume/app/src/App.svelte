<script>
  import Language from './components/Language.svelte';
  import { detectUserLanguage, loadTranslations } from './lib/i18n.svelte.js';
  import { language, locale, tr } from './lib/messages.js';
  import Stage from './components/Stage.svelte';
  import Editor from './components/Editor.svelte';
  import Popup from './components/Popup.svelte';
  import Screensaver from './components/Screensaver.svelte';
  import Banner from './components/Banner.svelte';
  import HiddenCorner from './components/HiddenCorner.svelte';
  import Icon from './components/Icon.svelte';
  import DefaultPage from './components/DefaultPage.svelte';
  import ViewIcon, { viewBadge } from './components/ViewIcon.svelte';
  import { app, load, save, layout, fillsBottom, setPanelSide, DEVICES, MODE_SHORT, detectDevice, setView, removeSelected, duplicateSelected, selectedPlacement, changed, undo, undoLast, selectionSet, ensureEditable, zoneList, groupSelected } from './lib/config.svelte.js';
  import { conn, toasts, watchEntities, states, subscribe, me } from './lib/ha.svelte.js';
  import { loadMoney } from './lib/money.svelte.js';
  import { HUB_CHARGING, MYENERGI_OWN } from './lib/octopus.js';
  import { GRID } from './lib/config.svelte.js';
  import { setKiosk } from './lib/kiosk.js';
  import { safe, startSafeArea, hideHaSidebar } from './lib/safearea.svelte.js';
  import { connectLive } from './lib/live.js';
  import { param, setParentHash } from './lib/params.js';
  import { cards as cardTypes } from './lib/registry.js';
  import { reloadFromServer, startView, shownViews, viewOn, viewName, sidebarOn } from './lib/config.svelte.js';
  import { t } from './lib/tpl.js';
  import { swipeViews } from './lib/swipe.js';
  // Swipe between views (#223), where this device's layout turns it on.
  $effect(() => swipeViews(() => {
    const L = app.config?.layouts?.[app.device] || {};
    return { on: !!L.swipe_views && !app.editing && !app.popup, wrap: !!L.swipe_wrap, views: shownViews(), current: app.view, go: setView };
  }));
  // With swiping on, a sideways swipe isn't also the browser's own back / forward.
  $effect(() => { document.documentElement.classList.toggle('swipe-views', !!app.config?.layouts?.[app.device]?.swipe_views); });

  let vw = $state(innerWidth);
  const autoDevice = detectDevice();
  // The editor panel docks left, right or along the bottom; the dashboard gets the rest of the width.
  const side = $derived(app.panelSide || (vw > 760 ? 'right' : 'bottom'));
  const panelOpen = $derived(app.editing && !!app.panel);
  const panelW = $derived(vw > 760 ? 360 : Math.min(360, Math.round(vw * 0.6)));
  const sideW = $derived(panelOpen && side !== 'bottom' ? panelW : 0);
  const available = $derived(vw - sideW - safe.left - safe.right);
  // Toolbar dock buttons: pick a side (opening the panel), or tap the current side again to hide it.
  const panelPosition = (side) => side === 'left' ? tr('Panel on the left') : side === 'right' ? tr('Panel on the right') : tr('Panel at the bottom');
  function dock(s) {
    if (app.panel && side === s) app.panel = null;
    else { setPanelSide(s); app.panel ??= 'add'; }
  }

  detectUserLanguage();
  $effect(() => {
    const refresh = () => detectUserLanguage();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  });
  $effect(() => { document.documentElement.lang = locale(); });
  $effect(() => { if (conn.connected) loadTranslations(language()); });
  load();

  // Subscribe only to entities the dashboard uses (all of them while editing, for pickers).
  let watchTimer;
  let myenergiOwn = $state(null);
  let askedMyenergi = false;
  $effect(() => {
    if (!app.config || !conn.connected) return;
    loadMoney();
    if (app.editing) return watchEntities(null);
    const ids = new Set();
    const walk = (v) => {
      if (typeof v === 'string') { if (/^[a-z_]+\.[a-z0-9_]+$/.test(v)) ids.add(v); }
      else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
    };
    walk(app.config.cards);
    // Extra entities a card reads without having them as settings (meta.watch).
    for (const c of Object.values(app.config.cards)) for (const id of cardTypes[c.type]?.meta.watch?.(c.props || {}) || []) ids.add(id);
    // Cards on the myenergi hub's combined charging sensor show the device's own
    // reading instead: look up the Zappi / Eddi sensors once, then watch them.
    if ([...ids].some((id) => HUB_CHARGING.test(id))) {
      if (myenergiOwn == null && !askedMyenergi) {
        askedMyenergi = true;
        const stop = subscribe({ type: 'render_template', template: MYENERGI_OWN }, (ev) => { myenergiOwn = String(ev.result || ''); queueMicrotask(stop); });
      }
      for (const id of (myenergiOwn || '').split(',')) if (id) ids.add(id);
    }
    if (app.popup?.entity) ids.add(app.popup.entity);
    if (app.popup?.camera) ids.add(app.popup.camera);
    // Members of light / switch groups, for "3/5 on" counts.
    for (const id of [...ids]) {
      const m = states.get(id)?.attributes.entity_id;
      if (Array.isArray(m)) m.forEach((x) => ids.add(x));
    }
    clearTimeout(watchTimer);
    watchTimer = setTimeout(() => watchEntities(ids), 50);
  });

  // Hide HA's header bar: per device (Layout tab) or ?kiosk / ?kiosk=0 in the URL.
  const kioskParam = param('kiosk');
  // ?noedit: no pencil and no E shortcut (wall tablets that shouldn't be edited).
  // Fully Kiosk (with its JavaScript interface on) tells us when the screen comes back on.
  try { window.fully?.bind?.('screenOn', "window.dispatchEvent(new Event('panalume-wake'))"); } catch {}
  const noEditParam = param('noedit') != null && param('noedit') !== '0';
  // Only Home Assistant admins can edit (the server checks too).
  fetch('api/me').then((r) => r.json()).then((m) => { app.canEdit = m.admin !== false; if (!app.canEdit) app.editing = false; me.id = m.id || ''; me.name = m.name || ''; }).catch(() => {}).finally(() => (me.known = true));
  // The hidden corner (#158) brings back the header bar and the pencil for 3 minutes,
  // and for as long as you're editing.
  let unlockedAt = $state(0), nowTick = $state(Date.now());
  $effect(() => { if (!unlockedAt) return; const i = setInterval(() => (nowTick = Date.now()), 5000); return () => clearInterval(i); });
  const revealed = $derived(!!unlockedAt && (app.editing || nowTick - unlockedAt < 180e3));
  $effect(() => { if (unlockedAt && !revealed) unlockedAt = 0; });
  const hidePencil = $derived(noEditParam || !!app.config?.layouts[app.device]?.hide_pencil);
  const noEdit = $derived(!app.canEdit || (hidePencil && !revealed));
  // Pad for the iPad / iPhone screen edges ourselves instead of Home Assistant's grey strip.
  startSafeArea();
  // No sidebar and no Navigation card on this view: a small views menu instead,
  // so there's always a way to switch views.
  let viewsOpen = $state(false);
  let mineOpen = $state(false);
  const needViews = $derived(!app.editing && app.config && shownViews().length > 1 && !sidebarOn(layout()) && !(layout().zones[app.view] || []).some((p) => app.config.cards[p.card]?.type === 'nav' || ['back', 'home', 'navigate'].includes(app.config.cards[p.card]?.tap?.action)));
  // A dot on the closed views menu while any view has a badge up.
  const menuBadge = $derived(needViews ? shownViews().map(viewBadge).find(Boolean) : null);
  $effect(() => {
    if (!app.config) return;
    const on = kioskParam != null ? kioskParam !== '0' : !!app.config.layouts[app.device]?.kiosk;
    setKiosk(on && !revealed);
    hideHaSidebar(on && !revealed && !!app.config.layouts[app.device]?.kiosk_sidebar);
  });

  const th = $derived(app.config?.theme);
  const rootStyle = $derived(th ? [
    `--text:${th.text}`, `--muted:${th.muted}`, `--accent:${th.accent}`, `--on:${th.on}`,
    `--card-bg:${th.cardBg}`, `--card-border:${th.cardBorder}`, `--card-shadow:${th.cardShadow}`,
    `--radius:${th.cardRadius}px`, `--pad:${th.cardPadding}px`, `--blur:${th.cardBlur}px`, `--sidebar-bg:${th.sidebarBg}`,
    `--font:${th.font}`, `--page-bg:${t(th.background) ?? ''}`,
  ].join(';') : '');
  $effect(() => { document.documentElement.style.cssText = rootStyle + `; --sa-top: ${safe.top}px; --sa-right: ${safe.right}px; --sa-bottom: ${safe.bottom}px; --sa-left: ${safe.left}px; --sa-pad-bottom: ${fillsBottom() ? 0 : safe.bottom}px;`; });

  function toggleEdit() {
    app.editing = !app.editing;
    app.selected = null;
    if (app.editing) app.panel ??= 'add';
    else { if (app.dirty) save(); app.device = detectDevice(); }
  }

  function key(e) {
    if (e.target.closest('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'e' && !e.ctrlKey && !e.metaKey && !noEdit) return toggleEdit();
    if (!app.editing) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); return undoLast(); }
    const p = selectedPlacement();
    if (e.key === 'Escape') { app.selected = null; app.multi = []; return; }
    if (!p) return;
    if (e.key === 'Delete' || e.key === 'Backspace') return removeSelected(false);
    if ((e.ctrlKey || e.metaKey) && e.key === 'd') { e.preventDefault(); return duplicateSelected(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'g') { e.preventDefault(); return groupSelected(); }
    const step = e.shiftKey ? 1 : GRID;
    const mv = { ArrowLeft: ['x', -step], ArrowRight: ['x', step], ArrowUp: ['y', -step], ArrowDown: ['y', step] }[e.key];
    if (mv) {
      e.preventDefault();
      ensureEditable();
      const list = zoneList(app.selected.zone);
      for (const i of selectionSet()) list[i][mv[0]] = Math.max(0, list[i][mv[0]] + mv[1]);
      changed();
    }
  }

  // After some minutes without a touch, go back to this screen's own view and close any
  // pop-up. For wall tablets: ?return=5 in the address, or this device's setting in the
  // Layout tab (the address wins, so kiosk apps that can't change the address still work).
  const returnParam = Number(param('return'));
  const returnMins = () => (returnParam > 0 ? returnParam : Math.max(0, Number(app.config?.layouts[app.device]?.return_mins) || 0));
  let lastTouch = Date.now();
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => (lastTouch = Date.now()), { capture: true, passive: true });
  setInterval(() => {
    const mins = returnMins();
    if (!mins || !app.config || app.editing || Date.now() - lastTouch < mins * 60e3) return;
    app.popup = null;
    const home = startView();
    if (home && app.view !== home) setView(home);
  }, 10e3);

  // A view this screen or person isn't offered (left out in Layout, or its Shown when is
  // false), e.g. from a bookmark: go to this screen's own view instead.
  $effect(() => {
    if (!app.config || app.editing) return;
    if (viewOn(app.config.views.find((v) => v.id === app.view)) === false) { const home = startView(); if (home && home !== app.view) setView(home); }
  });

  // Keep the current view in Home Assistant's address bar (…/panalume#energy) for bookmarks and links.
  $effect(() => { if (app.config) setParentHash(app.view); });

  // Live: reload the layout as soon as another screen saves, and the page after an add-on update.
  connectLive({ onConfig: reloadFromServer, canReload: () => !app.editing && !app.dirty });
</script>

<svelte:window bind:innerWidth={vw} onkeydown={key} onhashchange={() => { const v = location.hash.slice(1); if (v) app.view = v; }} />
<svelte:head>
  {#if th?.fontUrl}<link rel="stylesheet" href={th.fontUrl} />{/if}
  {#if th?.customCss}{@html `<style>${th.customCss.replace(/<\/style/gi, '')}</style>`}{/if}
</svelte:head>

{#if app.config}
  <div class="app" class:noblur={!Number(th.cardBlur)} class:editing={app.editing} class:sheet={panelOpen && side === 'bottom'}>
    <Stage {available} {autoDevice} offset={panelOpen && side === 'left' ? panelW : 0} />
  </div>

  {#if app.editing}
    {#if app.panel}<Editor {side} width={panelW} />{/if}
    <div class="bar">
      <button class="done" onclick={toggleEdit} aria-label={tr("Done")}><Icon icon="mdi:check" size="1.2em" /><span class="lbl">{tr("Done")}</span></button>
      <button title={tr("Undo (Ctrl+Z)")} disabled={!undo.count && !app.dirty} onclick={undoLast}><Icon icon="mdi:undo" size="1.2em" /></button>
      <select value={app.view} onchange={(e) => setView(e.currentTarget.value)} title={tr("View")}>
        {#each app.config.views as v}<option value={v.id}>{viewName(v)}</option>{/each}
      </select>
      <select value={app.device} onchange={(e) => { app.device = e.currentTarget.value; app.selected = null; app.multi = []; }} title={tr("Preview / edit device")}>
        {#each Object.entries(DEVICES) as [k, d]}<option value={k}>{d.label}{k !== 'tablet' ? ` (${MODE_SHORT[app.config.layouts[k].mode] || app.config.layouts[k].mode})` : ''}</option>{/each}
      </select>
      <span class="docks">
        {#each [['left', 'mdi:dock-left'], ['bottom', 'mdi:dock-bottom'], ['right', 'mdi:dock-right']] as [s, ic]}
          <button class:on={!!app.panel && side === s} title={app.panel && side === s ? tr("Hide the panel") : panelPosition(s)} aria-label={app.panel && side === s ? tr("Hide the panel") : panelPosition(s)} onclick={() => dock(s)}><Icon icon={ic} size="1.2em" /></button>
        {/each}
      </span>
      <span class="st">{app.saving ? tr("Saving…") : app.dirty ? tr("Unsaved") : tr("Saved")}</span>
    </div>
  {/if}
  {#if needViews}
    <div class="views-fab" class:open={viewsOpen}>
      <button class="vf" class:badged={menuBadge} onclick={() => (viewsOpen = !viewsOpen)} aria-label={tr("Views")}><Icon icon={viewsOpen ? 'mdi:close' : 'mdi:menu'} size="1.1em" />{#if menuBadge && !viewsOpen}<i class="vfb" style={menuBadge.color ? `background:${menuBadge.color}` : ''}></i>{/if}</button>
      {#if viewsOpen}
        <div class="vlist">
          {#each shownViews() as v (v.id)}<button class:on={app.view === v.id} onclick={() => { setView(v.id); viewsOpen = false; }}><span class="vmark"><ViewIcon view={v} size="1.1em" box badge /></span> {v.name}</button>{/each}
        </div>
      {/if}
    </div>
  {/if}
  {#if !app.editing && !noEdit}
    <button class="edit-fab" onclick={toggleEdit} aria-label={tr("Edit dashboard")}><Icon icon="mdi:pencil" size="1.1em" /></button>
  {:else if !app.editing && !app.canEdit && !hidePencil}
    <!-- Personal settings are also available without edit rights. -->
    <div class="mine">
      {#if mineOpen}<div class="mine-pop"><Language /><DefaultPage /></div>{/if}
      <button class="edit-fab" onclick={() => (mineOpen = !mineOpen)} aria-label={tr("Settings")}><Icon icon={mineOpen ? 'mdi:close' : 'mdi:cog-outline'} size="1.1em" /></button>
    </div>
  {/if}
{/if}

{#if !conn.connected}<div class="offline"><Icon icon="mdi:lan-disconnect" size="1em" /> {conn.problem || tr("Connecting to Home Assistant…")}</div>{/if}
<div class="toasts">{#each toasts as t (t.id)}<div class="toast">{t.text}</div>{/each}</div>
<Popup />
{#if app.config}<Screensaver />{/if}
{#if app.config && !app.editing && !revealed && (hidePencil || (kioskParam != null ? kioskParam !== '0' : app.config.layouts[app.device]?.kiosk))}
  <HiddenCorner pin={app.config.layouts[app.device]?.unlock_pin} onunlock={() => { unlockedAt = Date.now(); nowTick = Date.now(); }} />
{/if}
<Banner />

<style>
  .app { min-height: 100dvh; padding: var(--sa-top) var(--sa-right) var(--sa-pad-bottom) var(--sa-left); }
  .app.editing { padding-bottom: calc(var(--bar-h) + 12px + var(--sa-bottom)); } /* room to scroll the last cards clear of the toolbar */
  .app.editing.sheet { padding-bottom: calc(var(--bar-h) + 45dvh + 12px + var(--sa-bottom)); } /* …and of the panel when it's docked along the bottom */
  .noblur :global(.card) { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
  .bar { position: fixed; left: 0; right: 0; bottom: 0; height: calc(var(--bar-h) + var(--sa-bottom)); border-bottom: var(--sa-bottom) solid transparent; z-index: 850; display: flex; align-items: center; justify-content: center; justify-content: safe center; gap: 6px; padding: 0 10px; overflow-x: auto; background: rgba(20,24,36,.98); border-top: 1px solid rgba(255,255,255,.1); box-shadow: 0 -6px 24px rgba(0,0,0,.35); font-size: 13px; } /* always docked along the bottom edge, full width */
  .bar > * { flex: none; }
  .bar select { width: auto; max-width: 11em; } /* not full width like other dropdowns */
  .docks { display: inline-flex; gap: 2px; padding: 2px; border-radius: 12px; background: rgba(255,255,255,.04); }
  .bar .docks button { padding: 0 8px; background: none; }
  .bar .docks button.on { background: rgba(122,162,255,.22); color: var(--accent); }
  .bar button, .bar select { background: rgba(255,255,255,.07); border: 0; color: inherit; height: 36px; padding: 0 10px; border-radius: 10px; font: inherit; display: inline-flex; align-items: center; gap: 6px; }
  .bar button:disabled { opacity: .35; }
  .bar .done { background: var(--accent); color: #000; font-weight: 600; }
  .st { color: var(--muted); padding: 0 6px; min-width: 56px; }
  .edit-fab { position: fixed; top: calc(10px + var(--sa-top)); right: calc(10px + var(--sa-right)); z-index: 700; width: 36px; height: 36px; border-radius: 50%; border: 0; background: rgba(255,255,255,.06); color: var(--muted); opacity: .25; display: grid; place-items: center; transition: opacity .2s; }
  .edit-fab:hover { opacity: 1; }
  .mine-pop { position: fixed; top: calc(52px + var(--sa-top)); right: calc(10px + var(--sa-right)); z-index: 700; max-width: min(320px, calc(100vw - 20px)); padding: 12px 14px; border-radius: 14px; background: #161b25; border: 1px solid rgba(255,255,255,.08); box-shadow: 0 10px 30px rgba(0,0,0,.4); }
  .views-fab { position: fixed; top: calc(10px + var(--sa-top)); left: calc(10px + var(--sa-left)); z-index: 700; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
  .vf { width: 36px; height: 36px; border-radius: 50%; border: 0; background: rgba(255,255,255,.06); color: var(--muted); opacity: .5; display: grid; place-items: center; transition: opacity .2s; }
  .vf:hover, .open .vf, .vf.badged { opacity: 1; }
  /* Some view has a badge: a dot on the closed menu button, in the first such badge's colour. */
  .vf { position: relative; }
  .vfb { position: absolute; top: 5px; right: 5px; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
  .vlist { display: flex; flex-direction: column; gap: 2px; padding: 6px; border-radius: 14px; background: rgba(20,24,34,.95); box-shadow: 0 10px 30px rgba(0,0,0,.45); border: 1px solid rgba(255,255,255,.08); }
  .vlist button { display: flex; align-items: center; gap: 10px; padding: 9px 14px 9px 10px; border: 0; border-radius: 10px; background: none; color: var(--text); font: inherit; text-align: left; white-space: nowrap; }
  .vlist button.on { background: rgba(122,162,255,.18); }
  /* One fixed slot for the mark, so a wide image does not push its label right. */
  .vmark { flex: none; display: inline-grid; place-items: center; width: 1.9em; }
  .offline { position: fixed; top: calc(12px + var(--sa-top)); left: 50%; transform: translateX(-50%); z-index: 950; background: rgba(255,120,80,.9); color: #000; padding: 6px 14px; border-radius: 20px; font-size: 13px; font-weight: 600; display: flex; gap: 6px; align-items: center; }
  .toasts { position: fixed; bottom: calc(80px + var(--sa-bottom)); left: 50%; transform: translateX(-50%); z-index: 960; display: flex; flex-direction: column; gap: 6px; }
  .toast { background: #2a2f40; padding: 10px 16px; border-radius: 12px; box-shadow: 0 6px 20px rgba(0,0,0,.4); font-size: 14px; }
  @media (max-width: 480px) {
    .bar { gap: 4px; padding: 0 6px; }
    .bar select { max-width: 6.5em; padding: 0 6px; }
    .bar .lbl, .st { display: none; } /* folded phones: Done becomes just the tick; no Saved label */
  }
  :global(html.swipe-views), :global(html.swipe-views body) { overscroll-behavior-x: none; }
</style>
