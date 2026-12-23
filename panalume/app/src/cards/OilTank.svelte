<script module>
  import { tr, locale } from '../lib/messages.js';
  import { states } from '../lib/ha.svelte.js';
  // Finds a Kingspan Watchman SENSiT tank (sensor.<tank>_oil_level and its neighbours,
  // named after the tank: _tank_percentage_full, _tank_capacity, _current_usage,
  // _forecast_empty, _last_reading_date).
  function autofill() {
    const lvl = [...states.keys()].filter((id) => /^sensor\.[a-z0-9_]+_oil_level$/.test(id)).sort()[0];
    if (!lvl) return {};
    const p = lvl.replace(/_oil_level$/, '');
    const has = (s) => (states.has(`${p}_${s}`) ? `${p}_${s}` : '');
    return { litres: lvl, percent: has('tank_percentage_full'), capacity: has('tank_capacity'), usage: has('current_usage'), empty: has('forecast_empty'), read: has('last_reading_date') };
  }
  export const meta = {
    type: 'oil-tank', get name() { return tr("Oil tank"); }, icon: 'mdi:oil', category: 'Info',
    size: { w: 340, h: 200 }, tap: 'more-info', hold: 'more-info',
    defaults: { green: 40, red: 20 },
    autofill,
    infoEntity: (p) => p.litres || p.percent,
    sections: [{ key: 'picture', get label() { return tr("Tank"); } }, { key: 'amount', get label() { return tr("Litres left"); } }, { key: 'usage', get label() { return tr("Usage"); }, section: 'usage' }, { key: 'empty', get label() { return tr("Runs out"); }, section: 'empty' }, { key: 'read', get label() { return tr("Last reading"); }, section: 'read' }],
    fields: [
      { key: 'name', get label() { return tr("Name (blank = Heating oil)"); }, type: 'text' },
      { key: 'litres', get label() { return tr("Oil left (litres)"); }, type: 'entity', domain: 'sensor', get hint() { return tr("Either this or the % full sensor is enough; with the capacity, the other is worked out."); } },
      { key: 'percent', get label() { return tr("Tank % full"); }, type: 'entity', domain: 'sensor' },
      { key: 'capacity', get label() { return tr("Tank capacity (sensor, or a number of litres)"); }, type: 'text', get placeholder() { return tr("sensor.oil_tank_tank_capacity or 2500"); } },
      { key: 'green', get label() { return tr("Green at or above (%)"); }, type: 'number' },
      { key: 'red', get label() { return tr("Red below (%), yellow in between"); }, type: 'number' },
      { key: 'usage', get label() { return tr("Usage (optional)"); }, type: 'entity', domain: 'sensor', section: 'usage' },
      { key: 'empty', get label() { return tr("Days until empty (optional)"); }, type: 'entity', domain: 'sensor', section: 'empty' },
      { key: 'read', get label() { return tr("Last reading time (optional)"); }, type: 'entity', domain: 'sensor', section: 'read' },
    ],
  };
</script>

<script>
  // Heating oil: a bunded tank filled to the level (green / yellow / red at the card's
  // thresholds), the % and litres left, and, where the sensor gives them, the usage,
  // roughly when it'll run out and when it was last read. Made for Kingspan's Watchman
  // SENSiT; any litres or % sensor works.
  import Icon from '../components/Icon.svelte';
  import { t, ent } from '../lib/tpl.js';
  import { relTime } from '../lib/entity.js';
  let { props, w = 340, h = 200 } = $props();
  const show = (k) => !props.hide?.[k];
  const COLORS = { high: '#5bd88f', mid: '#ffc861', low: '#ff6b6b' };
  const WORDS = $derived({ high: tr("Plenty"), mid: tr("Getting low"), low: tr("Order soon") });

  const num = (id) => { const e = ent(id); const v = Number(e?.state); return e && Number.isFinite(v) ? v : null; };
  const capacity = $derived.by(() => { const c = String(t(props.capacity) ?? '').trim(); if (!c) return null; const n = Number(c); return Number.isFinite(n) ? n : num(c); });
  const litres = $derived(num(props.litres) ?? (num(props.percent) != null && capacity ? (num(props.percent) / 100) * capacity : null));
  const pct = $derived.by(() => {
    const p = num(props.percent) ?? (litres != null && capacity ? (litres / capacity) * 100 : null);
    return p == null ? NaN : Math.min(100, Math.max(0, p));
  });
  const known = $derived(Number.isFinite(pct));
  const lvl = $derived(!known ? null : pct >= (Number(props.green) || 40) ? 'high' : pct < (Number(props.red) || 20) ? 'low' : 'mid');
  const color = $derived(lvl ? COLORS[lvl] : '#4a5263');
  const fmt = (v) => Math.round(v).toLocaleString(locale());
  const title = $derived(t(props.name) || tr("Heating oil"));

  const usageE = $derived(ent(props.usage));
  const usage = $derived(num(props.usage));
  const days = $derived(num(props.empty));
  const readAt = $derived(ent(props.read)?.state);
  const readText = $derived(readAt && Number.isFinite(Date.parse(readAt)) ? relTime(readAt) : '');
  const emptyText = $derived(days == null ? '' : days < 1 ? tr("runs out today") : days < 60 ? tr("about {value1} days left", { value1: Math.round(days) }) : tr("about {value1} months left", { value1: Math.round(days / 30) }));

  // Picture: a bunded tank (an outer skin round the inner one), as tall as the card allows.
  const box = $derived.by(() => { const bw = Math.min(w * 0.32, (h - 20) * 1.4); return { w: Math.max(40, bw), h: Math.max(40, bw) / 1.4 }; });
  const short = $derived(h < 140);
  const uid = Math.random().toString(36).slice(2, 8);
</script>

<div class="ot" class:short style="--lc:{color}">
  {#if show('picture')}
    <div class="pic" style="width:{box.w}px;height:{box.h}px">
      <svg viewBox="0 0 140 100" role="img" aria-label="{title} {known ? Math.round(pct) + '%' : 'unknown'}">
        <rect x="3" y="12" width="134" height="84" rx="14" class="skin" />
        <rect x="50" y="4" width="40" height="12" rx="4" class="lid" />
        <rect x="11" y="20" width="118" height="68" rx="9" class="body" />
        <clipPath id="oil{uid}"><rect x="14" y="23" width="112" height="62" rx="7" /></clipPath>
        <g clip-path="url(#oil{uid})">
          <rect x="14" y={23 + 62 * (1 - (known ? pct : 0) / 100)} width="112" height="62" class="lq" class:low={lvl === 'low'} />
          {#each [0.25, 0.5, 0.75] as f}<line x1="110" x2="122" y1={23 + 62 * (1 - f)} y2={23 + 62 * (1 - f)} class="tk" />{/each}
        </g>
      </svg>
    </div>
  {/if}
  <div class="info">
    <div class="top">
      <span class="name"><Icon icon="mdi:oil" size="1.1em" /><span>{title}</span></span>
      {#if known}<span class="chip {lvl}">{WORDS[lvl]}</span>{/if}
    </div>
    {#if !props.litres && !props.percent}
      <div class="hint">{tr("Pick the tank's litres or % full sensor in the card's settings.")}</div>
    {:else}
      <div class="lvl"><b>{known ? Math.round(pct) + '%' : '—'}</b>{#if show('amount') && litres != null}<span>{fmt(litres)} L{capacity ? ` of ${fmt(capacity)} L` : ''} {tr("remaining")}</span>{/if}</div>
      <div class="chips">
        {#if show('usage') && usage != null}<span><Icon icon="mdi:fire" size="1em" />{fmt(usage)} {usageE?.attributes.unit_of_measurement || 'L'} {tr("used")}</span>{/if}
        {#if show('empty') && emptyText}<span class:warn={days < 30}><Icon icon="mdi:calendar-clock" size="1em" />{emptyText}</span>{/if}
        {#if show('read') && readText && !short}<span><Icon icon="mdi:access-point" size="1em" />{tr("read")} {readText}</span>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .ot { height: 100%; display: flex; gap: 16px; align-items: center; }
  .pic { flex: none; }
  .pic svg { width: 100%; height: 100%; display: block; }
  .skin { fill: #232938; stroke: #4a5263; stroke-width: 2; }
  .lid { fill: #2a3140; stroke: #4a5263; stroke-width: 2; }
  .body { fill: #171c27; stroke: #586174; stroke-width: 2; }
  .lq { fill: var(--lc); opacity: .9; transition: y .8s ease, fill .4s; }
  .lq.low { animation: pulse 2.4s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .6; } }
  @media (prefers-reduced-motion: reduce) { .lq { transition: none; } .lq.low { animation: none; } }
  .tk { stroke: rgba(255,255,255,.25); stroke-width: 1.5; }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  .top { display: flex; align-items: center; gap: 8px; }
  .name { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; font-weight: 600; }
  /* Longer names wrap onto a second line rather than being cut short. */
  .name span { min-width: 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.2; overflow-wrap: anywhere; }
  .name :global(svg) { color: var(--lc); flex: none; }
  .chip { flex: none; font-size: .75em; font-weight: 600; padding: 3px 9px; border-radius: 10px; }
  .chip.high { background: rgba(91,216,143,.16); color: #5bd88f; }
  .chip.mid { background: rgba(255,200,97,.16); color: #ffc861; }
  .chip.low { background: rgba(255,107,107,.18); color: #ff6b6b; }
  .lvl { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .lvl b { font-size: 2em; font-weight: 600; line-height: 1; color: var(--lc); font-variant-numeric: tabular-nums; }
  .lvl span { color: var(--muted); font-size: .85em; }
  .hint { color: var(--muted); font-size: .85em; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chips span { display: inline-flex; align-items: center; gap: 4px; font-size: .75em; padding: 3px 8px; border-radius: 9px; background: rgba(255,255,255,.06); }
  .chips span.warn { background: rgba(255,200,97,.14); color: #ffc861; }
  .short .lvl b { font-size: 1.5em; }
</style>
