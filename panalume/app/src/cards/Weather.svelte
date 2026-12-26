<script module>
  import { tr, locale } from '../lib/messages.js';
  export const meta = {
    type: 'weather', get name() { return tr("Weather"); }, icon: 'mdi:weather-partly-cloudy', category: 'Info',
    size: { w: 420, h: 220 }, tap: 'more-info',
    defaults: { entity: '', forecast: 'daily', days: 5 },
    sections: [{ key: 'icon', get label() { return tr("Icon"); } }, { key: 'temp', get label() { return tr("Temperature"); } }, { key: 'cond', get label() { return tr("Condition"); } },
      { key: 'feels', get label() { return tr("Feels like"); } }, { key: 'humidity', get label() { return tr("Humidity"); } }, { key: 'wind', get label() { return tr("Wind"); } },
      { key: 'gust', get label() { return tr("Gusts"); } }, { key: 'uv', get label() { return tr("UV index"); } }, { key: 'rain', get label() { return tr("Rain today"); } },
      { key: 'forecast', get label() { return tr("Forecast"); }, section: 'forecast' }, { key: 'low', get label() { return tr("Forecast lows"); } }],
    fields: [
      { key: 'entity', get label() { return tr("Weather"); }, type: 'entity', domain: 'weather' },
      { key: 'name', get label() { return tr("Name"); }, type: 'text' },
      { key: 'forecast', get label() { return tr("Forecast"); }, type: 'select', options: [{ value: 'daily', get label() { return tr("Daily"); } }, { value: 'twice_daily', get label() { return tr("Twice daily (day and night)"); } }, { value: 'hourly', get label() { return tr("Hourly"); } }, { value: 'none', get label() { return tr("None"); } }], get hint() { return tr("Some weather services (e.g. the US National Weather Service) have no daily forecast; the card then builds each day from the day and night parts."); } },
      { key: 'days', get label() { return tr("Forecast items"); }, type: 'number' },
      { key: 'hilo', get label() { return tr("Show today's high and low"); }, type: 'bool' },
    ],
  };
  export const WX = { 'clear-night': 'mdi:weather-night', cloudy: 'mdi:weather-cloudy', exceptional: 'mdi:alert-circle-outline', fog: 'mdi:weather-fog', hail: 'mdi:weather-hail', lightning: 'mdi:weather-lightning', 'lightning-rainy': 'mdi:weather-lightning-rainy', partlycloudy: 'mdi:weather-partly-cloudy', pouring: 'mdi:weather-pouring', rainy: 'mdi:weather-rainy', snowy: 'mdi:weather-snowy', 'snowy-rainy': 'mdi:weather-snowy-rainy', sunny: 'mdi:weather-sunny', windy: 'mdi:weather-windy', 'windy-variant': 'mdi:weather-windy-variant' };
</script>

<script>
  import Icon from '../components/Icon.svelte';
  import { t, ent } from '../lib/tpl.js';
  import { stateWord } from '../lib/i18n.svelte.js';
  import { subscribe } from '../lib/ha.svelte.js';
  let { props, w } = $props();
  const show = (k) => !props.hide?.[k];
  const e = $derived(ent(props.entity));
  const a = $derived(e?.attributes || {});
  // Which forecasts the weather entity offers (HA's feature bits: daily 1, hourly 2, twice daily 4).
  // Older entities don't say, so they're taken to have daily and hourly.
  const feats = $derived(a.supported_features == null ? 3 : Number(a.supported_features) || 0);
  const hasDaily = $derived(!!(feats & 1) || !(feats & 4));
  // A daily forecast from a service that only does day and night (the US NWS): one
  // entry per day, the high and the condition from the day part, the low from the night.
  function fold(list) {
    const days = new Map();
    for (const f of list) {
      const k = new Date(f.datetime).toDateString();
      const d = days.get(k) || { datetime: f.datetime, temps: [], lows: [], rain: null };
      const day = f.is_daytime !== false;
      if (day && !d.condition) d.condition = f.condition;
      if (f.temperature != null) (day ? d.temps : d.lows).push(Number(f.temperature));
      if (f.templow != null) d.lows.push(Number(f.templow));
      // Rain only when the service reports an amount (NWS gives a chance, not millimetres).
      if (f.precipitation != null) d.rain = (d.rain || 0) + (Number(f.precipitation) || 0);
      d.condition ||= f.condition;
      days.set(k, d);
    }
    return [...days.values()].map((d) => ({
      datetime: d.datetime, condition: d.condition,
      temperature: d.temps.length ? Math.max(...d.temps) : d.lows.length ? Math.max(...d.lows) : null,
      templow: d.lows.length ? Math.min(...d.lows) : null,
      precipitation: d.rain,
    }));
  }
  // A forecast of the given kind, asking HA for day / night and folding it when the
  // entity has no daily one.
  function follow(id, type, set) {
    const fallback = type === 'daily' && !hasDaily;
    return subscribe({ type: 'weather/subscribe_forecast', entity_id: id, forecast_type: fallback ? 'twice_daily' : type }, (ev) => set(fallback ? fold(ev.forecast || []) : ev.forecast || []));
  }
  let forecast = $state([]);
  $effect(() => {
    const id = e?.entity_id;
    const type = props.forecast;
    if (!id || type === 'none') return;
    return follow(id, type, (f) => (forecast = f));
  });
  // The daily forecast feeds today's high and low, and today's rain, whatever
  // the card itself shows.
  let daily = $state([]);
  $effect(() => {
    const id = e?.entity_id;
    if (!id || props.forecast === 'daily') return;
    if (!props.hilo && props.hide?.rain) return;
    return follow(id, 'daily', (f) => (daily = f));
  });
  const day0 = $derived.by(() => {
    const list = props.forecast === 'daily' ? forecast : daily;
    const d = new Date().toDateString();
    return list.find((f) => new Date(f.datetime).toDateString() === d) || null;
  });
  const today = $derived(props.hilo ? day0 : null);
  const COND = $derived({ partlycloudy: tr("Partly cloudy"), 'clear-night': tr("Clear sky"), 'lightning-rainy': tr("Thunderstorms"), 'snowy-rainy': tr("Sleet"), 'windy-variant': tr("Windy"), exceptional: tr("Severe weather") });
  const items = $derived(forecast.slice(0, Number(props.days) || 5));
  const label = (f) => props.forecast === 'hourly' ? new Date(f.datetime).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hour12: false })
    : new Date(f.datetime).toLocaleDateString(locale(), { weekday: 'short' }) + (props.forecast === 'twice_daily' && f.is_daytime === false ? ' ' + tr('night') : '');

  // Conditions beside the temperature, in the space to its right, so they never add
  // height and push the forecast down. Only what this weather entity carries, and
  // only the rows left switched on, so the card degrades instead of showing blanks.
  const bearing = $derived(a.wind_bearing == null ? null : Number(a.wind_bearing));
  const details = $derived.by(() => {
    const out = [];
    if (a.humidity != null && show('humidity')) out.push({ key: 'humidity', icon: 'mdi:water-percent', text: `${Math.round(a.humidity)}%` });
    if (a.wind_speed != null && show('wind')) out.push({ key: 'wind', icon: 'mdi:weather-windy', text: `${Math.round(a.wind_speed)} ${a.wind_speed_unit || ''}`.trim(), bearing });
    if (a.apparent_temperature != null && show('feels')) out.push({ key: 'feels', icon: 'mdi:thermometer', text: tr("Feels {value1}°", { value1: Math.round(a.apparent_temperature) }) });
    if (a.wind_gust_speed != null && show('gust')) out.push({ key: 'gust', icon: 'mdi:weather-windy-variant', text: tr("Gusts {value1} {value2}", { value1: Math.round(a.wind_gust_speed), value2: a.wind_gust_speed_unit || a.wind_speed_unit || '' }).trim() });
    if (a.uv_index != null && show('uv')) out.push({ key: 'uv', icon: 'mdi:white-balance-sunny', text: `UV ${Math.round(a.uv_index)}`, tone: a.uv_index >= 8 ? 'high' : a.uv_index >= 6 ? 'mid' : '' });
    if (day0 && show('rain')) {
      if (day0.precipitation != null) out.push({ key: 'rain', icon: 'mdi:weather-rainy', text: tr("Rain {value1} {value2}", { value1: day0.precipitation, value2: day0.precipitation_unit || a.precipitation_unit || '' }).trim() });
      else if (day0.precipitation_probability != null) out.push({ key: 'rain', icon: 'mdi:weather-rainy', text: tr("Rain {value1}%", { value1: day0.precipitation_probability }) });
    }
    return out;
  });
  // As many whole lines as fit beside the icon and temperature (measured), so the
  // details never make the top of the card taller.
  let dh = $state(0), lineH = $state(17), detEl = $state();
  $effect(() => { w; if (detEl) lineH = parseFloat(getComputedStyle(detEl).fontSize) * 1.35 || 17; });
  const rows = $derived(Math.max(1, Math.floor((dh + 3) / (lineH + 3))));
</script>

<div class="wx">
  <div class="now">
    {#if show('icon')}<Icon icon={WX[e?.state] || 'mdi:weather-cloudy'} size="3.2em" />{/if}
    <div>
      <div class="trow">
        {#if show('temp')}<div class="temp">{a.temperature != null ? Math.round(a.temperature) + '°' : '—'}</div>{/if}
        {#if today}<div class="hl"><span>↑ {Math.round(today.temperature)}°</span>{#if today.templow != null}<span class="lo">↓ {Math.round(today.templow)}°</span>{/if}</div>{/if}
      </div>
      {#if show('cond')}<div class="cond">{t(props.name) || stateWord('weather', null, e?.state) || COND[e?.state] || (e?.state || '').replace(/-/g, ' ')}</div>{/if}
    </div>
    {#if details.length}
      <div class="dwrap" bind:clientHeight={dh}><div class="details" bind:this={detEl} style:max-height="{rows * lineH + (rows - 1) * 3}px">
        {#each details as d (d.key)}
          <span class="stat {d.tone || ''}">
            {#if d.bearing != null}
              <span class="dir" style="transform:rotate({d.bearing}deg)"><Icon icon="mdi:navigation" size="0.95em" /></span>
            {:else}
              <Icon icon={d.icon} size="0.95em" />
            {/if}
            {d.text}
          </span>
        {/each}
      </div></div>
    {/if}
  </div>
  {#if items.length && show('forecast')}
    <div class="fc">
      {#each items as f}
        <div class="day">
          <div class="d">{label(f)}</div>
          <Icon icon={WX[f.condition] || 'mdi:weather-cloudy'} size="1.6em" />
          <div class="hi">{Math.round(f.temperature)}°</div>
          {#if f.templow != null && show('low')}<div class="lo">{Math.round(f.templow)}°</div>{/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .wx { height: 100%; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
  .now { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .now > div:not(.dwrap) { flex: none; }
  .temp { font-size: 2.2em; font-weight: 600; line-height: 1; }
  /* Today's high / low sit beside the temperature, so they take no extra height. */
  .trow { display: flex; align-items: center; gap: 8px; }
  .hl { display: flex; flex-direction: column; font-size: .78em; font-weight: 600; line-height: 1.2; }
  .cond { color: var(--muted); text-transform: capitalize; font-size: .9em; }
  /* Short lines, right-aligned in the space beside the temperature and never taller than it.
     What doesn't fit is left off, last first, rather than pushing the forecast down. */
  .dwrap { flex: 1; min-width: 0; align-self: stretch; position: relative; }
  .details { position: absolute; inset: 0 0 auto 0; display: flex; flex-wrap: wrap; justify-content: flex-end; align-content: flex-start; gap: 3px 12px; line-height: 1.35; overflow: hidden; color: var(--muted); font-size: .8em; }
  .stat { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
  .stat.mid { color: #ffc861; }
  .stat.high { color: #ff8f6b; }
  .dir { display: inline-flex; }
  .fc { display: flex; justify-content: space-between; gap: 4px; }
  .day { display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: .85em; flex: 1; }
  .d { color: var(--muted); }
  .hi { font-weight: 600; }
  .lo { color: var(--muted); }
</style>
