<script module>
  import { tr, locale, fixed } from '../lib/messages.js';
  import { states } from '../lib/ha.svelte.js';
  export const meta = {
    type: 'air-quality', get name() { return tr("Air quality"); }, icon: 'mdi:air-filter', category: 'Info',
    size: { w: 380, h: 220 }, tap: 'more-info',
    defaults: { entity: '', extra: '', extra2: '', scale: 'auto', show_band: true },
    autofill: () => {
      // A sensor that says it is an air quality index, else one that is named like one.
      // sensor.air_quality is Home Assistant's own count of air quality platforms, not a
      // reading, so it is never a candidate.
      const ids = [...states.keys()].filter((id) => id.startsWith('sensor.') && id !== 'sensor.air_quality');
      const numeric = (id) => Number.isFinite(Number(states.get(id)?.state));
      const pick = ids.find((id) => states.get(id)?.attributes?.device_class === 'aqi' && numeric(id))
        || ids.find((id) => /aqhi|air_quality_index|_aqi$/.test(id) && numeric(id)) || '';
      const pm = ids.find((id) => /pm2_?5|pm_2_5/i.test(id)) || '';
      if (!pick) return {};
      // AQHI is Canadian and carries its own name; anything else is read as US AQI.
      const canadian = /aqhi/i.test(pick)
        || /aqhi/i.test(states.get(pick)?.attributes?.unit_of_measurement || '');
      return { entity: pick, extra: pm, scale: canadian ? 'aqhi' : 'us' };
    },
    sections: [{ key: 'band', get label() { return tr("Risk band"); } }, { key: 'extra', get label() { return tr("Second reading"); } },
      { key: 'extra2', get label() { return tr("Third reading"); } }],
    fields: [
      { key: 'entity', get label() { return tr("Index sensor"); }, type: 'entity', domain: 'sensor', get hint() { return tr("Any sensor whose state is an air quality index: Environment Canada’s AQHI, WAQI, AirVisual, PurpleAir, IQAir."); } },
      { key: 'scale', get label() { return tr("Scale"); }, type: 'select', options: [{ value: 'auto', get label() { return tr("Work it out from the sensor"); } }, { value: 'aqhi', get label() { return tr("AQHI (Canada, 1–10+)"); } }, { value: 'us', get label() { return tr("US AQI (0–500)"); } }], get hint() { return tr("The words and the colours come from the scale. On “work it out”, a sensor named for the AQHI is read as AQHI (where 10+ is very high) and everything else as US AQI."); } },
      { key: 'extra', get label() { return tr("Another reading"); }, type: 'entity', domain: 'sensor', get hint() { return tr("Optional, e.g. PM2.5. Shown as a small tile with its own unit."); } },
      { key: 'extra2', get label() { return tr("One more reading"); }, type: 'entity', domain: 'sensor', get hint() { return tr("Optional, e.g. ozone or PM10."); } },
    ],
  };
</script>

<script>
  // An air quality index with the words that go with it. The bands are the published
  // ones: AQHI 1-3 low, 4-6 moderate, 7-10 high, above 10 very high, and the US AQI
  // breakpoints (50 / 100 / 150 / 200 / 300) when that scale is in use. Which scale
  // applies is worked out from the sensor unless the card is told otherwise.
  import Icon from '../components/Icon.svelte';
  import { t, ent } from '../lib/tpl.js';
  import { name as entName } from '../lib/entity.js';

  let { props } = $props();
  const show = (k) => !props.hide?.[k];
  const e = $derived(ent(props.entity));
  const v = $derived.by(() => {
    const n = Number(e?.state);
    return e && Number.isFinite(n) ? n : null;
  });

  const AQHI = $derived([
    { max: 3, key: 'low', label: tr("Low risk"), color: '#2f9e44', note: tr("Ideal air quality for outdoor activities.") },
    { max: 6, key: 'moderate', label: tr("Moderate risk"), color: '#f08c00', note: tr("Consider reducing strenuous activity outdoors.") },
    { max: 10, key: 'high', label: tr("High risk"), color: '#e8590c', note: tr("Reduce or reschedule strenuous activities outdoors.") },
    { max: Infinity, key: 'veryhigh', label: tr("Very high risk"), color: '#c92a2a', note: tr("Avoid strenuous activity outdoors.") },
  ]);
  const US = $derived([
    { max: 50, key: 'low', label: tr("Good"), color: '#2f9e44', note: tr("Air quality is satisfactory.") },
    { max: 100, key: 'moderate', label: tr("Moderate"), color: '#f08c00', note: tr("Unusually sensitive people should consider limiting exertion.") },
    { max: 150, key: 'sensitive', label: tr("Unhealthy for sensitive groups"), color: '#e8590c', note: tr("Sensitive groups should reduce prolonged exertion.") },
    { max: 200, key: 'unhealthy', label: tr("Unhealthy"), color: '#c92a2a', note: tr("Everyone should reduce prolonged exertion.") },
    { max: 300, key: 'veryhigh', label: tr("Very unhealthy"), color: '#862e9c', note: tr("Avoid prolonged exertion outdoors.") },
    { max: Infinity, key: 'hazard', label: tr("Hazardous"), color: '#5c0011', note: tr("Stay indoors.") },
  ]);

  // Which scale the reading is on. Watermark on the number, gradient and marker width all
  // follow this, so a US AQI of 120 lands in its own band instead of off an AQHI dial.
  const scaleKey = $derived.by(() => {
    const want = String(props.scale || 'auto');
    if (want === 'aqhi' || want === 'us') return want;
    if (!e) return 'aqhi';
    const a = e.attributes || {};
    const hay = `${props.entity || ''} ${a.unit_of_measurement || ''} ${a.attribution || ''} ${a.friendly_name || ''}`.toLowerCase();
    if (hay.includes('aqhi')) return 'aqhi';
    const n = Number(e.state);
    if (Number.isFinite(n) && n <= 10 && /environment canada|weather\.gc\.ca/.test(hay)) return 'aqhi';
    return 'us';
  });
  const bands = $derived(scaleKey === 'us' ? US : AQHI);
  const band = $derived(v == null ? null : bands.find((b) => v <= b.max));
  // Position on the band scale, for the marker.
  const scaleTop = $derived(scaleKey === 'us' ? 300 : 10);
  const pct = $derived(v == null ? 0 : Math.max(2, Math.min(100, (v / scaleTop) * 100)));
  // Band edges as a share of the same scale, so the colours line up with the marker.
  const AQHI_TRACK = 'linear-gradient(90deg, #2f9e44 0 30%, #f08c00 30% 60%, #e8590c 60% 100%)';
  const US_TRACK = 'linear-gradient(90deg, #2f9e44 0 16.7%, #f08c00 16.7% 33.3%, #e8590c 33.3% 50%, #c92a2a 50% 66.7%, #862e9c 66.7% 100%)';

  const extra = (id, slot) => {
    const x = ent(id);
    if (!x || ['unknown', 'unavailable'].includes(x.state)) return null;
    const unit = x.attributes?.unit_of_measurement || '';
    return { key: slot, label: entName(x) || '', value: `${x.state}${unit ? ' ' + unit : ''}` };
  };
  const extras = $derived([show('extra') ? extra(props.extra, 'extra') : null, show('extra2') ? extra(props.extra2, 'extra2') : null].filter(Boolean));
  // Home Assistant's own times come as seconds here; a time that won't read is left out.
  const updated = $derived.by(() => { const raw = e?.attributes?.observation_time || e?.last_changed; const ms = typeof raw === 'number' ? raw * 1000 : Date.parse(raw); return Number.isFinite(ms) ? ms : null; });
</script>

<div class="wrap" style:--tone={band?.color || 'var(--muted)'}>
  {#if v == null}
    <div class="wait">{e ? t(tr("This sensor has no reading")) : t(tr("Pick an air quality sensor"))}</div>
  {:else}
    <div class="top">
      <div class="idx">
        <b>{v % 1 === 0 ? v : fixed(v, 1)}</b>
        <small>{scaleKey === 'us' ? 'AQI' : 'AQHI'}</small>
      </div>
      <div class="band">
        <span class="nam">{band?.label || ''}</span>
        <span class="note">{band?.note || ''}</span>
      </div>
    </div>
    {#if show('band')}
      <div class="track" style:background={scaleKey === 'us' ? US_TRACK : AQHI_TRACK}><span class="mark" style:left="{pct}%"></span></div>
    {/if}
    {#if extras.length}
      <div class="more">
        {#each extras as x (x.key)}
          <div class="tile"><span>{x.label}</span><b>{x.value}</b></div>
        {/each}
      </div>
    {:else}
      <div class="src">
        <Icon icon="mdi:map-marker-outline" size=".9em" />
        <span>{e.attributes?.location || entName(e) || ''}</span>
        {#if updated}<span class="dot">·</span><span>{new Date(updated).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}</span>{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .wrap { height: 100%; display: flex; flex-direction: column; gap: .45em; min-height: 0; container-type: size; }
  .top { display: flex; align-items: center; gap: .7em; min-width: 0; }
  .idx { display: flex; align-items: baseline; gap: .2em; flex: none; }
  .idx b { font-size: 2.4em; font-weight: 650; line-height: 1; color: var(--tone); font-variant-numeric: tabular-nums; }
  .idx small { font-size: .7em; color: var(--muted); letter-spacing: .04em; }
  .band { display: flex; flex-direction: column; gap: .1em; min-width: 0; }
  .nam { font-size: .95em; font-weight: 600; color: var(--tone); }
  .note { font-size: .72em; color: var(--muted); line-height: 1.25; }
  .track { position: relative; height: .5em; border-radius: .3em; opacity: .85; flex: none; }
  .mark { position: absolute; top: -.28em; width: .22em; height: 1.05em; border-radius: .2em; background: #fff; box-shadow: 0 0 0 1.5px rgba(0, 0, 0, .55); transform: translateX(-50%); }
  .more { display: flex; gap: .4em; margin-top: auto; }
  .tile { flex: 1; min-width: 0; background: rgba(255, 255, 255, .05); border-radius: .55em; padding: .3em .5em; display: flex; flex-direction: column; gap: .05em; }
  .tile span { font-size: .68em; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tile b { font-size: .92em; font-weight: 600; font-variant-numeric: tabular-nums; }
  .src { display: flex; align-items: center; gap: .3em; color: var(--muted); font-size: .74em; margin-top: auto; }
  .wait { margin: auto; color: var(--muted); font-size: .9em; text-align: center; }
  @container (max-height: 160px) { .note, .src { display: none; } .idx b { font-size: 1.9em; } }
</style>
