<script module>
  import { tr, locale, fixed } from '../lib/messages.js';
  import { states } from '../lib/ha.svelte.js';
  // The tide's turning points, from whichever attribute the sensor keeps them in: UK
  // Hydrographic Office tides (ianByrne/HASS-ukho_tides) has `predictions`, as
  // [UTC 'YYYY-MM-DD HH:MM:SS', metres]; other tide sensors use similar lists.
  export const LISTS = ['predictions', 'tide_predictions', 'tidePredictions', 'events', 'extremes', 'high_low', 'highLow'];
  const listOf = (e) => LISTS.map((k) => e?.attributes?.[k]).find((v) => Array.isArray(v) && v.length);
  // Finds a tide sensor, with a sea temperature and wind beside it when there are any.
  function autofill() {
    const ids = [...states.keys()];
    const tide = ids.find((id) => id.startsWith('sensor.') && listOf(states.get(id))) || ids.find((id) => /^sensor\..*tide/.test(id) && (states.get(id)?.attributes?.high_tide_time || states.get(id)?.attributes?.high_tide_time_utc));
    if (!tide) return {};
    const temp = ids.find((id) => id.startsWith('sensor.') && /(sea|water|surf)_?(surface_)?temp/.test(id)) || '';
    const speed = ids.find((id) => id.startsWith('sensor.') && /wind_speed$/.test(id)) || '';
    return { entity: tide, water_temp: temp, wind_speed: speed, wind_direction: speed && states.has(speed.replace(/speed$/, 'direction')) ? speed.replace(/speed$/, 'direction') : '' };
  }
  export const meta = {
    type: 'tide', get name() { return tr("Tide"); }, icon: 'mdi:waves', category: 'Info',
    size: { w: 440, h: 300 }, tap: 'more-info', hold: 'more-info', autofill,
    defaults: { entity: '', days: 2, height_unit: '', name: '' },
    infoEntity: (p) => p.entity,
    sections: [{ key: 'head', get label() { return tr("Title"); } }, { key: 'now', get label() { return tr("Height now"); } }, { key: 'next', get label() { return tr("Next high and low"); } }, { key: 'conditions', get label() { return tr("Sea temperature and wind"); } }, { key: 'graph', get label() { return tr("Tide graph"); } }],
    fields: [
      { key: 'entity', get label() { return tr("Tide sensor"); }, type: 'entity', domain: 'sensor', get hint() { return tr("UK Hydrographic Office tides (the ukho_tides integration) works as it is. Any tide sensor that lists its high and low tides as an attribute works too, as do WorldTides (worldtidesinfocustom) and Home Assistant's NOAA tides sensor, which give the next high and low only."); } },
      { key: 'name', get label() { return tr("Name (blank = the sensor's, without \"Tide\")"); }, type: 'text', section: 'head' },
      { key: 'days', get label() { return tr("Graph days (1 to 7)"); }, type: 'number', section: 'graph', get hint() { return tr("As far ahead as the sensor gives tides for."); } },
      { key: 'height_unit', get label() { return tr("Heights in"); }, type: 'select', options: [{ value: '', get label() { return tr("Metres"); } }, { value: 'ft', get label() { return tr("Feet"); } }] },
      { key: 'water_temp', get label() { return tr("Sea temperature (optional)"); }, type: 'entity', domain: 'sensor', section: 'conditions' },
      { key: 'temp_unit', get label() { return tr("Temperature in"); }, type: 'select', options: [{ value: '', get label() { return tr("As the sensor gives it"); } }, { value: '°C', get label() { return tr("°C"); } }, { value: '°F', get label() { return tr("°F"); } }], section: 'conditions' },
      { key: 'wind_speed', get label() { return tr("Wind speed (optional)"); }, type: 'entity', domain: ['sensor', 'weather'], section: 'conditions', get hint() { return tr("A wind speed sensor, or a weather entity (its wind speed and direction)."); } },
      { key: 'wind_direction', get label() { return tr("Wind direction (optional)"); }, type: 'entity', domain: 'sensor', section: 'conditions' },
      { key: 'wind_unit', get label() { return tr("Wind in"); }, type: 'select', options: [{ value: '', get label() { return tr("As the sensor gives it"); } }, { value: 'mph', label: 'mph' }, { value: 'km/h', label: 'km/h' }, { value: 'm/s', label: 'm/s' }, { value: 'kn', get label() { return tr('knots'); } }], section: 'conditions' },
    ],
  };
</script>

<script>
  // The tide at a beach: how high it is now and whether it's coming in or going out, the
  // next high and low tides, the sea temperature and wind, and a graph of the days ahead
  // with now marked on it. Made for UK Hydrographic Office tides; other tide sensors that
  // list their high and low tides work too.
  import Icon from '../components/Icon.svelte';
  import { t, ent } from '../lib/tpl.js';
  import { name } from '../lib/entity.js';
  import { clock } from '../lib/clock.svelte.js';
  let { props } = $props();
  const show = (k) => !props.hide?.[k];
  const e = $derived(ent(props.entity));

  // A time from the sensor: seconds, milliseconds, or text. Text without a time zone is
  // UTC, as the UK Hydrographic Office integration gives it.
  function when(v) {
    if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
    const s = String(v ?? '').trim();
    if (!s) return NaN;
    if (/^\d+(\.\d+)?$/.test(s)) return when(Number(s));
    // "+0000" as "+00:00", which every browser reads (WorldTides gives the first).
    const iso = s.replace(' ', 'T').replace(/([+-]\d\d)(\d\d)$/, '$1:$2');
    return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z');
  }
  const pick = (o, keys) => { for (const k of keys) if (o?.[k] != null && o[k] !== '') return o[k]; };
  const metres = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

  // The turning points, oldest first: { at (ms), h (sensor's unit), high }.
  const tides = $derived.by(() => {
    if (!e) return [];
    const list = listOf(e);
    let rows = [];
    if (list) {
      rows = list.map((r) => Array.isArray(r)
        ? { at: when(r[0]), h: metres(r[1]), type: r[2] }
        : { at: when(pick(r, ['DateTime', 'dateTime', 'eventDate', 'datetime', 'timestamp', 'time', 'time_local', 'time_utc', 'date'])), h: metres(pick(r, [tr("Height"), 'height', 'height_m', 'value', 'level', 'water_level', 'prediction'])), type: pick(r, ['type', 'eventType', 'EventType', 'tideType', 'tide_type', 'tide']) });
    } else {
      // Only the next high and low: Home Assistant's NOAA tides, WorldTides
      // (worldtidesinfocustom), or the UKHO sensor's own.
      const a = e.attributes;
      rows = [
        { at: when(a.high_tide_time_utc ?? a.high_tide_time ?? a.next_high_tide_at), h: metres(a.high_tide_height ?? a.next_high_tide_height), type: 'high' },
        { at: when(a.low_tide_time_utc ?? a.low_tide_time ?? a.next_low_tide_at), h: metres(a.low_tide_height ?? a.next_low_tide_height), type: 'low' },
      ].filter((r) => Number.isFinite(r.at) && r.h != null).sort((x, y) => x.at - y.at);
      // The turning point before them, the same tide as the later one, half a tide
      // earlier: enough to draw the curve through now and work out the height.
      if (rows.length === 2 && rows[0].type !== rows[1].type) rows.unshift({ at: 2 * rows[0].at - rows[1].at, h: rows[1].h, type: rows[1].type, guess: true });
    }
    rows = rows.filter((r) => Number.isFinite(r.at) && r.h != null).sort((a, b) => a.at - b.at);
    return rows.map((r, i) => {
      const ty = String(r.type ?? '').toLowerCase();
      if (/^(h|high)/.test(ty) || ty === 'highwater') return { ...r, high: true };
      if (/^(l|low)/.test(ty) || ty === 'lowwater') return { ...r, high: false };
      // No type: higher than the tides either side of it.
      const nb = [rows[i - 1], rows[i + 1]].filter(Boolean);
      return { ...r, high: nb.length ? nb.every((n) => r.h >= n.h) : true };
    });
  });

  const srcUnit = $derived(/ft|feet|imperial/i.test(e?.attributes?.unit_of_measurement || e?.attributes?.unit || e?.attributes?.['Unit displayed'] || '') ? 'ft' : 'm');
  const unit = $derived(props.height_unit === 'ft' ? 'ft' : 'm');
  const conv = (h) => (srcUnit === unit ? h : unit === 'ft' ? h * 3.28084 : h / 3.28084);
  const fmtH = (h) => (h == null ? '—' : fixed(conv(h), 1));

  // Height between two turning points, on the usual smooth (cosine) curve.
  function heightAt(ms) {
    for (let i = 0; i < tides.length - 1; i++) {
      const a = tides[i], b = tides[i + 1];
      if (ms >= a.at && ms <= b.at) return a.h + (b.h - a.h) * (1 - Math.cos(Math.PI * (ms - a.at) / (b.at - a.at))) / 2;
    }
    return null;
  }
  const now = $derived(clock.now);
  // The sensor's own height now where it gives one (WorldTides), else from the curve.
  const hNow = $derived(metres(e?.attributes?.current_height) ?? heightAt(now));
  const nextIdx = $derived(tides.findIndex((x) => x.at > now));
  const next = $derived(nextIdx >= 0 ? tides[nextIdx] : null);
  const rising = $derived(next ? next.high : /ris|up/i.test(e?.attributes?.tide_tendancy || e?.state || '') ? true : /fall|down/i.test(e?.attributes?.tide_tendancy || e?.state || '') ? false : null);
  const nextHigh = $derived(tides.find((x) => x.at > now && x.high));
  const nextLow = $derived(tides.find((x) => x.at > now && !x.high));
  const hm = (ms) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const dayWord = (ms) => {
    const d = new Date(ms), today = new Date(now);
    const diff = Math.round((new Date(d.toDateString()) - new Date(today.toDateString())) / 864e5);
    return diff === 0 ? '' : diff === 1 ? tr("tomorrow") + ' ' : d.toLocaleDateString(locale(), { weekday: 'short' }) + ' ';
  };
  const inText = (ms) => { const m = Math.max(0, Math.round((ms - now) / 60000)); return m < 60 ? tr("in {m} min", { m }) : tr('in {hours}h {minutes}m', { hours: Math.floor(m / 60), minutes: String(m % 60).padStart(2, '0') }); };

  const title = $derived(t(props.name) || (e ? name(e).replace(/\s+tides?$/i, '') : '') || tr("Tide"));

  // Sea temperature and wind, in the units the card asks for.
  const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) ? v : null; };
  const temp = $derived.by(() => {
    const te = ent(props.water_temp); const v = num(te?.state);
    if (v == null) return null;
    const from = /F/.test(te.attributes.unit_of_measurement || '') ? '°F' : '°C';
    const to = props.temp_unit || from;
    return { v: from === to ? v : to === '°F' ? v * 9 / 5 + 32 : (v - 32) * 5 / 9, u: to };
  });
  const TO_MS = { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, kn: 0.514444, knots: 0.514444, kt: 0.514444 };
  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const wind = $derived.by(() => {
    const we = ent(props.wind_speed);
    if (!we) return null;
    const isWeather = we.entity_id.startsWith('weather.');
    const v = num(isWeather ? we.attributes.wind_speed : we.state);
    if (v == null) return null;
    const from = (isWeather ? we.attributes.wind_speed_unit : we.attributes.unit_of_measurement) || 'km/h';
    const to = props.wind_unit || from;
    const speed = TO_MS[from] && TO_MS[to] ? (v * TO_MS[from]) / TO_MS[to] : v;
    let dir = isWeather ? we.attributes.wind_bearing : ent(props.wind_direction)?.state;
    let deg = num(dir);
    if (deg == null && typeof dir === 'string') { const i = DIRS.indexOf(dir.toUpperCase()); if (i >= 0) deg = i * 22.5; }
    return { speed: Math.round(speed), unit: to === 'kn' ? 'kn' : to, deg, from: deg == null ? (typeof dir === 'string' && !/unknown|unavailable/.test(dir) ? dir : '') : DIRS[Math.round(deg / 22.5) % 16] };
  });

  // The graph: from midnight today for the days asked for (as far as the sensor goes).
  let gw = $state(0), gh = $state(0);
  const days = $derived(Math.min(7, Math.max(1, Math.round(Number(props.days) || 2))));
  const graph = $derived.by(() => {
    if (tides.length < 2 || gw < 40 || gh < 30) return null;
    const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
    const start = Math.max(d0.getTime(), tides[0].at), end = Math.min(d0.getTime() + days * 864e5, tides.at(-1).at);
    if (end - start < 3600e3) return null;
    const shown = tides.filter((x) => x.at >= start - 864e5 && x.at <= end + 864e5);
    const lo = Math.min(...shown.map((x) => x.h)), hi = Math.max(...shown.map((x) => x.h));
    const top = 30, bottom = 16, span = hi - lo || 1;
    const X = (ms) => ((ms - start) / (end - start)) * gw;
    const Y = (h) => top + (1 - (h - lo) / span) * (gh - top - bottom);
    const steps = Math.max(40, Math.round(gw / 3)), pts = [];
    for (let i = 0; i <= steps; i++) { const ms = start + ((end - start) * i) / steps; const h = heightAt(ms); if (h != null) pts.push(`${X(ms).toFixed(1)},${Y(h).toFixed(1)}`); }
    const line = 'M' + pts.join('L');
    const area = `${line}L${gw},${gh}L0,${gh}Z`;
    // Labels for the turning points, as many as fit without crowding.
    const marks = tides.filter((x) => !x.guess && x.at >= start && x.at <= end).map((x) => ({ x: X(x.at), y: Y(x.h), high: x.high, label: hm(x.at) }));
    // Highs and lows alternate, so leave room for a label on each row.
    const labels = [];
    for (const m of marks) { const last = labels.findLast((l) => l.high === m.high); if (!last || m.x - last.x >= m.label.length * 6.5 + 10) labels.push(m); }
    const midnights = [];
    for (let d = d0.getTime() + 864e5; d < end; d += 864e5) if (d > start) midnights.push({ x: X(d), label: new Date(d).toLocaleDateString(locale(), { weekday: 'short' }) });
    const nowP = now >= start && now <= end && hNow != null ? { x: X(now), y: Y(hNow) } : null;
    return { line, area, marks, labels, midnights, nowP };
  });
  const uid = Math.random().toString(36).slice(2, 8);
</script>

<div class="tide">
  {#if show('head')}
    <div class="top">
      <span class="title"><Icon icon="mdi:waves" size="1.1em" /><span>{title}</span></span>
      {#if rising != null}<span class="dir" class:in={rising}><Icon icon={rising ? 'mdi:arrow-up' : 'mdi:arrow-down'} size="1em" />{rising ? tr("Rising") : tr("Falling")}</span>{/if}
    </div>
  {/if}
  {#if !props.entity}
    <div class="none">{tr("Pick the tide sensor in the card's settings")}</div>
  {:else if !tides.length}
    <div class="none">{tr("No tide times from {entity} yet", { entity: props.entity })}</div>
  {:else}
    <div class="row">
      {#if show('now') && hNow != null}<div class="now"><b>{fmtH(hNow)}<small>{unit}</small></b><span>{tr("now")}</span></div>{/if}
      {#if show('next')}
        <div class="next">
          {#each [nextHigh, nextLow].filter(Boolean).sort((a, b) => a.at - b.at) as x (x.at)}
            <div class="tt" class:high={x.high}>
              <Icon icon={x.high ? 'mdi:arrow-collapse-up' : 'mdi:arrow-collapse-down'} size="1em" />
              <span class="k">{x.high ? tr("High") : tr("Low")}</span>
              <span class="v">{dayWord(x.at)}{hm(x.at)}</span>
              <span class="m">{fmtH(x.h)} {unit} · {inText(x.at)}</span>
            </div>
          {/each}
        </div>
      {/if}
    </div>
    {#if show('conditions') && (temp || wind)}
      <div class="chips">
        {#if temp}<span><Icon icon="mdi:coolant-temperature" size="1em" />{tr("Sea")} {fixed(temp.v, 1)}{temp.u}</span>{/if}
        {#if wind}<span><Icon icon="mdi:weather-windy" size="1em" />{wind.speed} {wind.unit}{#if wind.from}{' '}{wind.from}{/if}{#if wind.deg != null}<i class="arrow" style="transform:rotate({wind.deg + 180}deg)" aria-hidden="true"><Icon icon="mdi:arrow-up" size="1em" /></i>{/if}</span>{/if}
      </div>
    {/if}
    {#if show('graph')}
      <div class="graph" bind:clientWidth={gw} bind:clientHeight={gh}>
        {#if graph}
          <svg width={gw} height={gh} role="img" aria-label="{tr("Tide graph for the next {count} days", { count: days })}">
            <defs><linearGradient id="tg{uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fb4ff" stop-opacity=".45" /><stop offset="1" stop-color="#4fb4ff" stop-opacity=".04" /></linearGradient></defs>
            {#each graph.midnights as m}<line x1={m.x} x2={m.x} y1="0" y2={gh} class="mid" /><text x={m.x + 4} y="10" class="day">{m.label}</text>{/each}
            <path d={graph.area} fill="url(#tg{uid})" />
            <path d={graph.line} class="ln" fill="none" />
            {#each graph.labels as l}<text x={Math.min(gw - 16, Math.max(16, l.x))} y={l.high ? l.y - 5 : l.y + 12} class="lbl" text-anchor="middle">{l.label}</text>{/each}
            {#if graph.nowP}<line x1={graph.nowP.x} x2={graph.nowP.x} y1="0" y2={gh} class="nowl" /><circle cx={graph.nowP.x} cy={graph.nowP.y} r="4.5" class="dot" />{/if}
          </svg>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .tide { container-type: size; height: 100%; display: flex; flex-direction: column; gap: 10px; min-height: 0; }
  .top { display: flex; align-items: center; gap: 8px; }
  .title { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; font-weight: 600; }
  .title span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .title :global(svg) { color: #4fb4ff; flex: none; }
  .dir { flex: none; display: inline-flex; align-items: center; gap: 3px; font-size: .75em; font-weight: 600; padding: 3px 9px; border-radius: 10px; background: rgba(255,200,97,.14); color: #ffc861; }
  .dir.in { background: rgba(79,180,255,.16); color: #4fb4ff; }
  .none { flex: 1; display: grid; place-items: center; color: var(--muted); font-size: .9em; text-align: center; }
  .row { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  .now { display: flex; flex-direction: column; line-height: 1; }
  .now b { font-size: 2.1em; font-weight: 600; font-variant-numeric: tabular-nums; }
  .now small { font-size: .45em; font-weight: 500; color: var(--muted); margin-left: 2px; }
  .now span { color: var(--muted); font-size: .75em; margin-top: 3px; }
  .next { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .tt { display: flex; align-items: baseline; gap: 6px; font-size: .88em; min-width: 0; }
  .tt :global(svg) { align-self: center; color: #ffc861; flex: none; }
  .tt.high :global(svg) { color: #4fb4ff; }
  .tt .k { color: var(--muted); width: 2.4em; flex: none; }
  .tt .v { font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tt .m { color: var(--muted); font-size: .9em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* Narrow cards: just the times. */
  @container (max-width: 320px) { .tt .m, .tt .k { display: none; } }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chips span { display: inline-flex; align-items: center; gap: 4px; font-size: .78em; padding: 3px 9px; border-radius: 9px; background: rgba(255,255,255,.06); }
  .arrow { display: inline-flex; font-style: normal; }
  .graph { flex: 1; min-height: 0; position: relative; }
  .graph svg { position: absolute; inset: 0; display: block; overflow: visible; }
  .ln { stroke: #4fb4ff; stroke-width: 2; }
  .mid { stroke: rgba(255,255,255,.1); stroke-dasharray: 3 3; }
  .day { fill: var(--muted); font-size: 10px; }
  .lbl { fill: var(--muted); font-size: 10px; font-variant-numeric: tabular-nums; }
  .nowl { stroke: rgba(255,255,255,.35); stroke-width: 1; }
  .dot { fill: #fff; stroke: #4fb4ff; stroke-width: 2.5; }
</style>
