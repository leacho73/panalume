<script module>
  import { tr, fixed } from '../lib/messages.js';
  import { find } from '../lib/octopus.js';
  export const meta = {
    type: 'octopus-intelligent', name: 'Intelligent Octopus', icon: 'mdi:ev-station', category: 'Energy',
    size: { w: 400, h: 360 }, tap: 'none',
    defaults: {},
    autofill: () => ({
      dispatching: find(/^binary_sensor\.octopus_energy_.+_intelligent_dispatching$/),
      state: find(/^sensor\.octopus_energy_.+_intelligent_state$/),
      smart_charge: find(/^switch\.octopus_energy_.+_intelligent_smart_charge$/),
      bump_charge: find(/^switch\.octopus_energy_.+_intelligent_bump_charge$/),
      target: find(/^number\.octopus_energy_.+_intelligent_charge_target$/),
      ready_time: find(/^select\.octopus_energy_.+_intelligent_target_time$/),
    }),
    sections: [{ key: 'status', get label() { return tr("Status line"); } }, { key: 'soc', get label() { return tr("EV %"); } }, { key: 'kpis', get label() { return tr("Totals"); } }, { key: 'slots', get label() { return tr("Slots"); } }, { key: 'smart', get label() { return tr("Smart charge"); } }, { key: 'bump', get label() { return tr("Bump charge"); } }, { key: 'ready', get label() { return tr("Ready by"); } }, { key: 'target', get label() { return tr("Charge target"); }, section: 'target' }],
    fields: [
      { key: 'title', get label() { return tr("Title"); }, type: 'text' },
      { key: 'dispatching', get label() { return tr("Intelligent dispatching"); }, type: 'entity', domain: 'binary_sensor' },
      { key: 'state', get label() { return tr("Intelligent state"); }, type: 'entity', domain: 'sensor' },
      { key: 'smart_charge', get label() { return tr("Smart charge switch"); }, type: 'entity', domain: 'switch', section: 'smart' },
      { key: 'bump_charge', get label() { return tr("Bump charge switch"); }, type: 'entity', domain: 'switch', section: 'bump' },
      { key: 'target', get label() { return tr("Charge target"); }, type: 'entity', domain: 'number' },
      { key: 'ready_time', get label() { return tr("Ready-by time"); }, type: 'entity', domain: 'select', section: 'ready' },
      { key: 'ev_soc', get label() { return tr("EV battery % (optional)"); }, type: 'entity', domain: 'sensor', section: 'soc' },
      { key: 'ev_plug', get label() { return tr("Its plugged-in sensor (optional: only shown while plugged in)"); }, type: 'entity', domain: ['binary_sensor', 'sensor'], section: 'soc' },
      { key: 'ev_soc_2', get label() { return tr("Second car battery %"); }, type: 'entity', domain: 'sensor', section: 'soc' },
      { key: 'ev_plug_2', get label() { return tr("Second car plugged-in sensor"); }, type: 'entity', domain: ['binary_sensor', 'sensor'], section: 'soc' },
      { key: 'ev_soc_3', get label() { return tr("Third car battery %"); }, type: 'entity', domain: 'sensor', section: 'soc' },
      { key: 'ev_plug_3', get label() { return tr("Third car plugged-in sensor"); }, type: 'entity', domain: ['binary_sensor', 'sensor'], section: 'soc' },
    ],
  };
</script>

<script>
  import Icon from '../components/Icon.svelte';
  import Toggle from '../components/Toggle.svelte';
  import Slider from '../components/Slider.svelte';
  import { t, ent } from '../lib/tpl.js';
  import { clock } from '../lib/clock.svelte.js';
  import { callService } from '../lib/ha.svelte.js';
  import { toggle } from '../lib/entity.js';
  import { dispatches, merge, hm, day, until, KIND } from '../lib/octopus.js';
  let { props } = $props();
  const show = (k) => !props.hide?.[k];
  const now = $derived(clock.now);
  const de = $derived(ent(props.dispatching));
  const d = $derived(props.dispatching ? dispatches(props.dispatching) : { planned: [], completed: [], a: {} });
  const planned = $derived(merge(d.planned).filter((p) => p.end > now));
  const plannedKwh = $derived(d.planned.reduce((a, p) => a + p.kwh, 0));
  const today0 = $derived(new Date(new Date(now).toDateString()).getTime());
  const doneToday = $derived(d.completed.filter((c) => c.start >= now - 864e5));
  const recent = $derived(merge(d.completed).filter((c) => c.end <= now).slice(-4).reverse());
  const doneKwh = $derived(doneToday.reduce((a, p) => a + p.kwh, 0));
  const active = $derived(de?.state === 'on');
  const st = $derived(ent(props.state)?.state?.replace(/_/g, ' ').toLowerCase());
  const smart = $derived(ent(props.smart_charge));
  const bump = $derived(ent(props.bump_charge));
  const target = $derived(ent(props.target));
  // The charge target while you drag the slider.
  let tgDrag = $state(null);
  const ready = $derived(ent(props.ready_time));
  // Cars' battery %: a car with a plugged-in sensor only shows while it's
  // plugged in, so with several cars you see the one on the charger.
  const isPlugged = (e) => !!e && /^(on|true|yes|plugged|plugged_in|connected|charging)/i.test(e.state) && !/^(un|dis|not)/i.test(e.state);
  const carName = (e) => (e.attributes.friendly_name || '').replace(/\s*(battery( level| percentage| state of charge)?|state of charge|soc|charge level)\s*$/i, '').trim();
  const cars = $derived([[props.ev_soc, props.ev_plug], [props.ev_soc_2, props.ev_plug_2], [props.ev_soc_3, props.ev_plug_3]]
    .map(([s, p]) => ({ e: ent(s), plug: p }))
    .filter((c) => c.e && Number.isFinite(Number(c.e.state))));
  const shownCars = $derived(cars.filter((c) => !c.plug || isPlugged(ent(c.plug))));
  const C = KIND.dispatch.color;
</script>

<div class="io" style="--c:{C}">
  <div class="head">
    <span class="ic" class:on={active}><Icon icon="mdi:ev-station" size="1.5em" /></span>
    <div class="t">
      <div class="title">{t(props.title) || 'Intelligent Octopus'}</div>
      {#if show('status')}<div class="st">{active ? tr("Dispatching until {value1}", { value1: hm(Date.parse(d.a.current_end)) }) : planned.length ? tr("Next slot {value1} {value2} (in {value3})", { value1: day(planned[0].start, now), value2: hm(planned[0].start), value3: until(planned[0].start, now) }) : st || tr("No slots planned")}</div>{/if}
    </div>
    {#if show('soc') && shownCars.length}
      <div class="socs">
        {#each shownCars as c (c.e.entity_id)}<div class="soc" class:sm={shownCars.length > 1}>{Math.round(Number(c.e.state))}%{#if cars.length > 1}<span>{carName(c.e)}</span>{/if}</div>{/each}
      </div>
    {/if}
  </div>

  {#if show('kpis')}<div class="kpis">
    <div><b>{fixed(plannedKwh, 1)}</b><span>{tr("kWh planned")}</span></div>
    <div><b>{fixed(doneKwh, 1)}</b><span>{tr("kWh dispatched 24h")}</span></div>
    {#if d.a.charge_point_power_in_kw}<div><b>{d.a.charge_point_power_in_kw}</b><span>{tr("kW charger")}</span></div>{/if}
  </div>{/if}

  {#if show('slots')}<div class="slots">
    {#each planned as p}
      <div class="slot" class:now={p.start <= now}><Icon icon="mdi:clock-outline" size="1em" /> {day(p.start, now)} {hm(p.start)}–{hm(p.end)}{#if p.kwh}<span class="dim">{' · '}{fixed(p.kwh, 1)} kWh</span>{/if}</div>
    {/each}
    {#if !planned.length && recent.length}
      <div class="dim">{tr("No planned slots. Recent:")}</div>
      {#each recent as p}<div class="slot dim"><Icon icon="mdi:check" size="1em" /> {day(p.start, now)} {hm(p.start)}–{hm(p.end)}{#if p.kwh}{' · '}{fixed(p.kwh, 1)} kWh{/if}</div>{/each}
    {/if}
  </div>{/if}

  <div class="ctl" data-stop>
    {#if smart && show('smart')}<label><span>{tr("Smart charge")}</span><Toggle on={smart.state === 'on'} color={C} onclick={() => toggle(smart)} /></label>{/if}
    {#if bump && show('bump')}<label><span>{tr("Bump charge")}</span><Toggle on={bump.state === 'on'} color={C} onclick={() => toggle(bump)} /></label>{/if}
    {#if ready && show('ready')}
      <label><span>{tr("Ready by")}</span>
        <select value={ready.state} onchange={(e) => callService('select', 'select_option', { option: e.currentTarget.value }, { entity_id: ready.entity_id })}>
          {#each ready.attributes.options || [] as o}<option value={o}>{o}</option>{/each}
        </select></label>
    {/if}
    {#if target && show('target')}
      <div class="tg"><span>{tr("Charge target")} <b class:moving={tgDrag != null}>{Math.round(tgDrag ?? target.state)}%</b></span>
        <Slider unit="%" oninput={(v) => (tgDrag = v)} value={Number(target.state)} min={target.attributes.min ?? 0} max={target.attributes.max ?? 100} step={target.attributes.step ?? 5} height={30} color={C}
          onchange={(v) => callService('number', 'set_value', { value: v }, { entity_id: target.entity_id })} /></div>
    {/if}
  </div>
</div>

<style>
  .io { height: 100%; display: flex; flex-direction: column; gap: 10px; }
  .head { display: flex; align-items: center; gap: 12px; }
  .ic { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.07); color: var(--muted); flex: none; }
  .ic.on { background: color-mix(in srgb, var(--c) 30%, transparent); color: var(--c); animation: glow 2s infinite; }
  @keyframes glow { 50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--c) 20%, transparent); } }
  .t { flex: 1; min-width: 0; }
  .title { font-weight: 600; }
  .st { color: var(--muted); font-size: .85em; text-transform: none; }
  .socs { display: flex; gap: 12px; flex: none; }
  .moving { color: var(--c); }
  .soc { font-size: 1.4em; font-weight: 600; display: flex; flex-direction: column; align-items: flex-end; line-height: 1.1; }
  .soc.sm { font-size: 1.15em; }
  .soc span { font-size: .5em; font-weight: 500; color: var(--muted); max-width: 7em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .kpis { display: flex; gap: 8px; }
  .kpis div { flex: 1; background: rgba(255,255,255,.05); border-radius: 12px; padding: 8px 10px; display: flex; flex-direction: column; }
  .kpis b { font-size: 1.3em; }
  .kpis span { font-size: .72em; color: var(--muted); }
  .slots { flex: 1; overflow: auto; display: flex; flex-direction: column; gap: 4px; min-height: 0; font-size: .88em; }
  .slot { display: flex; align-items: center; gap: 6px; }
  .slot.now { color: var(--c); font-weight: 600; }
  .dim { color: var(--muted); font-weight: 400; }
  .ctl { display: flex; flex-direction: column; gap: 8px; font-size: .9em; }
  .ctl label { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .ctl select { width: auto; min-width: 90px; }
  .tg { display: flex; flex-direction: column; gap: 6px; }
</style>
