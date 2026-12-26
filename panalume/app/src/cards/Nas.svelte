<script module>
  import { tr, fixed } from '../lib/messages.js';
  import { states } from '../lib/ha.svelte.js';
  import { registryIds } from '../lib/names.svelte.js';
  // Finds a UGREEN NAS (Tom-Bom-badil/home-assistant_ugreen-nas): its entities are named
  // after the NAS, "<prefix>_nas_name", "<prefix>_cpu_usage", "<prefix>_pool_1_total_size"…
  function autofill() {
    const id = [...states.keys()].find((k) => /^sensor\.[a-z0-9_]+_nas_name$/.test(k) && states.has(k.replace(/_nas_name$/, '_cpu_usage')))
      || [...states.keys()].find((k) => /^sensor\.[a-z0-9_]+_nas_name$/.test(k));
    return id ? { prefix: id.split('.')[1].replace(/_nas_name$/, '') } : {};
  }
  export const meta = {
    type: 'nas', get name() { return tr("NAS"); }, icon: 'mdi:nas', category: 'Info',
    size: { w: 420, h: 300 }, tap: 'none', hold: 'none', autofill,
    // Its entities come from the prefix rather than its settings, so say which to keep live
    // (#225). Home Assistant's registry lists them before any of them has been loaded.
    watch: (p) => { const pre = String(p.prefix || '').trim().replace(/^sensor\./, '').replace(/_$/, ''); return pre ? [...new Set([...registryIds(), ...states.keys()])].filter((k) => k.startsWith(`sensor.${pre}_`)) : []; },
    defaults: { prefix: '', name: '', warm: 60, hot: 70 },
    sections: [{ key: 'head', get label() { return tr("Name and status"); } }, { key: 'load', get label() { return tr("CPU, memory and temperature"); } }, { key: 'network', get label() { return tr("Network"); } }, { key: 'pools', get label() { return tr("Storage pools"); } }, { key: 'disks', get label() { return tr("Disks"); } }],
    fields: [
      { key: 'prefix', get label() { return tr("NAS (what its entity ids start with)"); }, type: 'text', placeholder: 'ugreen_nas', get hint() { return tr("For the UGREEN NAS integration, the part before _nas_name, e.g. ugreen_nas for sensor.ugreen_nas_nas_name. Found by itself when you add the card."); } },
      { key: 'name', get label() { return tr("Name (blank = the NAS's own)"); }, type: 'text', section: 'head' },
      { key: 'warm', get label() { return tr("Temperatures amber from (°C)"); }, type: 'number', section: 'load' },
      { key: 'hot', get label() { return tr("Temperatures red from (°C)"); }, type: 'number', section: 'load' },
    ],
  };
</script>

<script>
  // A NAS at a glance: its name, model and status; CPU, memory and temperature as bars;
  // network speed; each storage pool with how full it is; and each disk with its
  // temperature. Made for UGREEN NAS; pools and disks are found however many there are.
  import Icon from '../components/Icon.svelte';
  import { t, ent } from '../lib/tpl.js';
  let { props, w = 420, h = 300 } = $props();
  const show = (k) => !props.hide?.[k];
  const pre = $derived(String(t(props.prefix) ?? '').trim().replace(/^sensor\./, '').replace(/_$/, ''));
  const id = (k) => `sensor.${pre}_${k}`;
  const st = (k) => { const e = ent(id(k)); return e && !/^(unknown|unavailable)$/.test(e.state) ? e : null; };
  const num = (k) => { const v = Number(st(k)?.state); return Number.isFinite(v) ? v : null; };
  const unit = (k) => st(k)?.attributes.unit_of_measurement || '';

  const title = $derived(t(props.name) || st('nas_name')?.state || 'NAS');
  const model = $derived(st('nas_model')?.state || '');
  const status = $derived(st('server_status')?.state || st('status')?.state || '');
  const ok = $derived(!status || /normal|ok|healthy|running/i.test(status));
  const warm = $derived(Number(props.warm) || 60), hot = $derived(Number(props.hot) || 70);
  const heat = (c) => (c == null ? '' : c >= hot ? 'hot' : c >= warm ? 'warm' : '');

  const load = $derived([
    { k: 'CPU', v: num('cpu_usage'), u: '%', max: 100 },
    { k: tr("Memory"), v: num('ram_usage') ?? num('mem_usage'), u: '%', max: 100 },
    { k: tr("Temp"), v: num('cpu_temperature'), u: '°C', max: 100, temp: true },
  ].filter((x) => x.v != null));
  const up = $derived(num('overall_lan_upload')), down = $derived(num('overall_lan_download'));

  // Pools and disks, numbered from 1, however many the NAS has.
  const nums = (re) => [...new Set([...states.keys()].map((k) => k.match(re)).filter(Boolean).map((m) => m.slice(1).join('_')))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pools = $derived(pre ? nums(new RegExp(`^sensor\\.${esc(pre)}_pool_(\\d+)_total_size$`)).map((n) => {
    const total = num(`pool_${n}_total_size`), used = num(`pool_${n}_used_size`) ?? (total != null && num(`pool_${n}_free_size`) != null ? total - num(`pool_${n}_free_size`) : null);
    return { n, label: st(`pool_${n}_label`)?.state || st(`pool_${n}_name`)?.state || tr("Pool {n}", { n }), status: st(`pool_${n}_status`)?.state || '', total, used, u: unit(`pool_${n}_total_size`), pct: total ? Math.min(100, Math.max(0, (used / total) * 100)) : null };
  }) : []);
  const disks = $derived(pre ? nums(new RegExp(`^sensor\\.${esc(pre)}_pool_(\\d+)_disk_(\\d+)_(?:model|status|temperature)$`)).map((nd) => {
    const k = `pool_${nd.replace('_', '_disk_')}`;
    return { k, model: st(`${k}_model`)?.state || st(`${k}_label`)?.state || tr("Disk"), status: st(`${k}_status`)?.state || '', temp: num(`${k}_temperature`) };
  }) : []);
  const fmt = (v) => (v == null ? '—' : v >= 100 ? Math.round(v) : fixed(Number(v), v < 10 ? 2 : 1));
  const tall = $derived(h >= 260);
</script>

<div class="nas">
  {#if !pre}
    <div class="none">{tr("Pick the NAS in the card's settings")}</div>
  {:else}
    {#if show('head')}
      <div class="top">
        <span class="title"><Icon icon="mdi:nas" size="1.1em" /><span>{title}</span>{#if model}<small>{model}</small>{/if}</span>
        {#if status}<span class="chip" class:bad={!ok}>{status}</span>{/if}
      </div>
    {/if}
    {#if show('load') && load.length}
      <div class="load">
        {#each load as x (x.k)}
          <div class="bar {x.temp ? heat(x.v) : x.v >= 90 ? 'hot' : x.v >= 75 ? 'warm' : ''}">
            <span class="k">{x.k}</span><span class="track"><i style="width:{Math.min(100, (x.v / x.max) * 100)}%"></i></span><b>{Math.round(x.v)}{x.u}</b>
          </div>
        {/each}
      </div>
    {/if}
    {#if show('network') && (up != null || down != null)}
      <div class="net">
        <span><Icon icon="mdi:arrow-down" size="1em" />{fmt(down)} {unit('overall_lan_download')}</span>
        <span><Icon icon="mdi:arrow-up" size="1em" />{fmt(up)} {unit('overall_lan_upload')}</span>
      </div>
    {/if}
    {#if show('pools') && pools.length}
      <div class="pools">
        {#each pools as p (p.n)}
          <div class="pool" class:bad={p.status && !/normal|ok|healthy/i.test(p.status)}>
            <div class="pl"><span>{p.label}</span><small>{p.used != null ? tr("{value1} of {value2} {value3}", { value1: fmt(p.used), value2: fmt(p.total), value3: p.u }) : ''}{p.status && !/normal/i.test(p.status) ? ` · ${p.status}` : ''}</small></div>
            {#if p.pct != null}<span class="track" class:warm={p.pct >= 80} class:hot={p.pct >= 95}><i style="width:{p.pct}%"></i></span>{/if}
          </div>
        {/each}
      </div>
    {/if}
    {#if show('disks') && disks.length && tall}
      <div class="disks">
        {#each disks as d (d.k)}
          <span class="disk {heat(d.temp)}" class:bad={d.status && !/normal|ok|healthy|good/i.test(d.status)} title={d.status}><Icon icon="mdi:harddisk" size="1em" />{d.model}{#if d.temp != null}<b>{Math.round(d.temp)}°</b>{/if}</span>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .nas { height: 100%; display: flex; flex-direction: column; gap: 10px; min-height: 0; overflow: hidden; }
  .none { flex: 1; display: grid; place-items: center; color: var(--muted); font-size: .9em; text-align: center; }
  .top { display: flex; align-items: center; gap: 8px; }
  .title { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 6px; font-weight: 600; }
  .title :global(svg) { color: #4fb4ff; flex: none; align-self: center; }
  .title span, .title small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .title small { color: var(--muted); font-weight: 400; font-size: .8em; }
  .chip { flex: none; font-size: .75em; font-weight: 600; padding: 3px 9px; border-radius: 10px; background: rgba(91,216,143,.16); color: #5bd88f; }
  .chip.bad { background: rgba(255,107,107,.18); color: #ff6b6b; }
  .load { display: flex; flex-direction: column; gap: 6px; }
  .bar { display: grid; grid-template-columns: 4.2em 1fr 3.4em; align-items: center; gap: 8px; font-size: .85em; }
  .bar .k { color: var(--muted); }
  .bar b { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
  .track { display: block; height: 7px; border-radius: 4px; background: rgba(255,255,255,.08); overflow: hidden; }
  .track i { display: block; height: 100%; border-radius: 4px; background: #4fb4ff; transition: width .6s; }
  .warm .track i, .track.warm i { background: #ffc861; }
  .hot .track i, .track.hot i { background: #ff6b6b; }
  .net { display: flex; gap: 14px; font-size: .82em; color: var(--muted); }
  .net span { display: inline-flex; align-items: center; gap: 3px; font-variant-numeric: tabular-nums; }
  .pools { display: flex; flex-direction: column; gap: 7px; min-height: 0; }
  .pool { display: flex; flex-direction: column; gap: 3px; }
  .pl { display: flex; align-items: baseline; gap: 8px; font-size: .85em; }
  .pl span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pl small { color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .pool.bad .pl small { color: #ff6b6b; }
  .disks { display: flex; flex-wrap: wrap; gap: 5px; margin-top: auto; }
  .disk { display: inline-flex; align-items: center; gap: 4px; font-size: .75em; padding: 3px 8px; border-radius: 9px; background: rgba(255,255,255,.06); }
  .disk b { font-weight: 600; margin-left: 2px; }
  .disk.warm b { color: #ffc861; }
  .disk.hot b, .disk.bad { color: #ff6b6b; }
</style>
