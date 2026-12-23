<script module>
  import { tr, fixed } from '../lib/messages.js';
  import { states } from '../lib/ha.svelte.js';
  // Finds a fridge: LG ThinQ's fridge and freezer temperature settings
  // (number.<fridge>_fridge_temperature / _freezer_temperature), its door and its switches.
  function autofill() {
    const ids = [...states.keys()];
    const fr = ids.find((id) => /^number\.[a-z0-9_]+_fridge_temperature$/.test(id)) || ids.find((id) => id.startsWith('number.') && /fridge|refrigerator|koleskab|kuhlschrank|frigo/.test(id) && /temp/.test(id));
    const fz = ids.find((id) => /^number\.[a-z0-9_]+_freezer_temperature$/.test(id)) || ids.find((id) => id.startsWith('number.') && /freezer|fryser|gefrier/.test(id) && /temp/.test(id));
    if (!fr && !fz) return {};
    const p = (fr || fz).split('.')[1].replace(/_(fridge|freezer)_temperature$/, '');
    const near = (dom) => ids.filter((id) => id.startsWith(dom + '.' + p + '_'));
    return {
      fridge: fr || '', freezer: fz || '',
      door: near('binary_sensor').find((id) => /door|dor|tur/.test(id)) || '',
      switches: near('switch').slice(0, 4),
    };
  }
  export const meta = {
    type: 'fridge', get name() { return tr("Fridge"); }, icon: 'mdi:fridge-outline', category: 'Controls',
    size: { w: 360, h: 220 }, tap: 'none', hold: 'more-info', autofill,
    defaults: { name: '', door_warn: 2 },
    infoEntity: (p) => p.fridge || p.freezer,
    sections: [{ key: 'head', get label() { return tr("Title"); } }, { key: 'door', get label() { return tr("Door"); } }, { key: 'switches', get label() { return tr("Switches"); } }],
    fields: [
      { key: 'name', get label() { return tr("Name (blank = Fridge)"); }, type: 'text', section: 'head' },
      { key: 'fridge', get label() { return tr("Fridge temperature (a setting or a sensor)"); }, type: 'entity', domain: ['number', 'input_number', 'sensor'] },
      { key: 'fridge_now', get label() { return tr("Fridge temperature now (optional sensor)"); }, type: 'entity', domain: 'sensor' },
      { key: 'freezer', get label() { return tr("Freezer temperature (a setting or a sensor)"); }, type: 'entity', domain: ['number', 'input_number', 'sensor'] },
      { key: 'freezer_now', get label() { return tr("Freezer temperature now (optional sensor)"); }, type: 'entity', domain: 'sensor' },
      { key: 'door', get label() { return tr("Door"); }, type: 'entity', domain: 'binary_sensor', section: 'door' },
      { key: 'door_warn', get label() { return tr("Warn when the door is open longer than (minutes)"); }, type: 'number', section: 'door' },
      { key: 'switches', get label() { return tr("Switches (Express cool, Eco…)"); }, type: 'entities', domain: ['switch', 'input_boolean', 'binary_sensor', 'select'], names: true, section: 'switches' },
    ],
  };
</script>

<script>
  // A fridge-freezer: each side's temperature (− / + when it's a setting, sent once you
  // stop tapping), the door with how long it's been open and a warning when it's left
  // open, and switches such as Express cool as chips.
  import Icon from '../components/Icon.svelte';
  import { t, ent } from '../lib/tpl.js';
  import { name, isActive, toggle, domain, stateText } from '../lib/entity.js';
  import { callService } from '../lib/ha.svelte.js';
  import { clock } from '../lib/clock.svelte.js';
  let { props, w = 360 } = $props();
  const show = (k) => !props.hide?.[k];

  // Changes not sent yet, by entity, so taps add up.
  let pending = $state({});
  const timers = {};
  const valueOf = (e) => { const v = Number(e?.state); return Number.isFinite(v) ? v : null; };
  function side(key, nowKey, label, icon) {
    const e = ent(props[key]);
    if (!props[key]) return null;
    const settable = !!e && ['number', 'input_number'].includes(domain(e.entity_id));
    const set = pending[e?.entity_id] ?? valueOf(e);
    const now = valueOf(ent(props[nowKey]));
    const unit = e?.attributes.unit_of_measurement || ent(props[nowKey])?.attributes.unit_of_measurement || '°C';
    return { key, e, label, icon, settable, set, now, unit, step: Number(e?.attributes.step) || 1, min: e?.attributes.min, max: e?.attributes.max, off: !e || /^(unavailable|unknown)$/.test(e.state) };
  }
  const sides = $derived([side('fridge', 'fridge_now', tr("Fridge"), 'mdi:fridge-top'), side('freezer', 'freezer_now', tr("Freezer"), 'mdi:snowflake')].filter(Boolean));
  function nudge(s, by) {
    if (!s.settable || s.set == null) return;
    let v = Math.round((s.set + by * s.step) * 100) / 100;
    if (s.min != null) v = Math.max(Number(s.min), v);
    if (s.max != null) v = Math.min(Number(s.max), v);
    const id = s.e.entity_id;
    pending[id] = v;
    clearTimeout(timers[id]);
    timers[id] = setTimeout(() => callService(domain(id), 'set_value', { value: pending[id] }, { entity_id: id }), 1000);
  }
  // Once Home Assistant shows the value we sent, stop showing our own copy.
  $effect(() => { for (const id of Object.keys(pending)) if (valueOf(ent(id)) === pending[id]) delete pending[id]; });
  $effect(() => () => Object.values(timers).forEach(clearTimeout));

  const door = $derived(props.door ? ent(props.door) : null);
  const doorOpen = $derived(door?.state === 'on');
  const openFor = $derived.by(() => {
    if (!doorOpen) return 0;
    const lc = door.last_changed; const at = typeof lc === 'number' ? lc * 1000 : Date.parse(lc);
    return Number.isFinite(at) ? Math.max(0, (clock.now - at) / 60000) : 0;
  });
  const warn = $derived(doorOpen && openFor >= (Number(props.door_warn) || 2));
  const switches = $derived((props.switches || []).map((id) => ({ id, e: ent(id) })).filter((s) => s.e));
  // The words every switch's name starts with (the fridge's own name, "Køleskab Express cool"),
  // left off the chips, which already sit on the fridge's card.
  const shared = $derived.by(() => {
    // Compare with the fridge's own temperature names too, so only the device's name goes.
    const all = [...switches.map((x) => name(x.e)), ...sides.filter((x) => x.e).map((x) => name(x.e))].map((n) => n.split(/\s+/));
    if (!switches.length || all.length < 2) return 0;
    let n = 0;
    while (all.every((w) => w.length > n + 1 && w[n] === all[0][n])) n++;
    return n;
  });
  const chipName = (x) => t(props.names?.[x.id]) || name(x.e).split(/\s+/).slice(shared).join(' ');
  const fmt = (v) => (v == null ? '—' : Number.isInteger(v) ? String(v) : fixed(v, 1));
  const narrow = $derived(w < 280);
</script>

<div class="fr" class:alert={warn}>
  {#if show('head')}
    <div class="top">
      <span class="title"><Icon icon={warn ? 'mdi:fridge-alert-outline' : 'mdi:fridge-outline'} size="1.1em" /><span>{t(props.name) || tr("Fridge")}</span></span>
      {#if show('door') && door}
        <span class="door" class:open={doorOpen} class:warn>{doorOpen ? tr("Door open{value1}", { value1: openFor >= 1 ? ' ' + Math.floor(openFor) + ' min' : '' }) : tr("Door closed")}</span>
      {/if}
    </div>
  {/if}
  {#if !sides.length}
    <div class="none">{tr("Pick the fridge's temperatures in the card's settings")}</div>
  {:else}
    <div class="sides" class:narrow>
      {#each sides as s (s.key)}
        <div class="side" class:freezer={s.key === 'freezer'}>
          <div class="lbl"><Icon icon={s.icon} size="1em" />{s.label}</div>
          <div class="temp" data-stop>
            {#if s.settable && !s.off}<button onclick={() => nudge(s, -1)} aria-label="{s.label} {tr("colder")}"><Icon icon="mdi:minus" size="1.1em" /></button>{/if}
            <b class:busy={s.e && pending[s.e.entity_id] != null}>{s.off ? '—' : fmt(s.set)}<small>{s.unit}</small></b>
            {#if s.settable && !s.off}<button onclick={() => nudge(s, 1)} aria-label="{s.label} {tr("warmer")}"><Icon icon="mdi:plus" size="1.1em" /></button>{/if}
          </div>
          {#if s.now != null}<div class="now">{tr("Now")} {fmt(s.now)}{s.unit}</div>{/if}
        </div>
      {/each}
    </div>
  {/if}
  {#if show('switches') && switches.length}
    <div class="chips" data-stop>
      {#each switches as s, i (i + ':' + s.id)}
        {@const can = ['switch', 'input_boolean'].includes(domain(s.id))}
        <button class:on={isActive(s.e)} disabled={!can} onclick={() => can && toggle(s.e)}>{chipName(s)}{#if !can}<span> · {stateText(s.e)}</span>{/if}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .fr { height: 100%; display: flex; flex-direction: column; gap: 10px; min-height: 0; }
  .top { display: flex; align-items: center; gap: 8px; }
  .title { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; font-weight: 600; }
  .title :global(svg) { color: #4fb4ff; flex: none; }
  .alert .title :global(svg) { color: #ff6b6b; }
  .door { flex: none; font-size: .75em; font-weight: 600; padding: 3px 9px; border-radius: 10px; background: rgba(255,255,255,.07); color: var(--muted); }
  .door.open { background: rgba(255,200,97,.16); color: #ffc861; }
  .door.warn { background: rgba(255,107,107,.2); color: #ff6b6b; animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .6; } }
  .none { flex: 1; display: grid; place-items: center; color: var(--muted); font-size: .9em; text-align: center; }
  .sides { flex: 1; min-height: 0; display: flex; gap: 10px; }
  .sides.narrow { flex-direction: column; }
  .side { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border-radius: 14px; background: rgba(79,180,255,.07); padding: 8px 4px; }
  .side.freezer { background: rgba(122,107,255,.09); }
  .lbl { display: flex; align-items: center; gap: 5px; color: var(--muted); font-size: .82em; }
  .temp { display: flex; align-items: center; gap: 6px; }
  .temp b { font-size: 1.9em; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.1; }
  .temp b.busy { color: var(--accent); }
  .temp small { font-size: .5em; font-weight: 500; color: var(--muted); margin-left: 1px; }
  .temp button { width: 30px; height: 30px; border-radius: 50%; border: 0; background: rgba(255,255,255,.08); color: inherit; display: grid; place-items: center; }
  .temp button:active { background: rgba(255,255,255,.2); }
  .now { color: var(--muted); font-size: .75em; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips button { border: 0; border-radius: 99px; padding: 5px 11px; font: inherit; font-size: .8em; background: rgba(255,255,255,.07); color: var(--muted); }
  .chips button.on { background: color-mix(in srgb, var(--accent) 24%, transparent); color: var(--text); }
  .chips button:disabled { opacity: 1; }
  .chips span { color: var(--muted); }
</style>
