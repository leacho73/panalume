<script module>
  import { tr } from '../lib/messages.js';
  export const meta = {
    type: 'light', get name() { return tr("Light"); }, icon: 'mdi:lightbulb', category: 'Controls',
    size: { w: 300, h: 170 }, tap: 'toggle', hold: 'more-info',
    defaults: { entity: '' },
    sections: [
      { key: 'brightness', get label() { return tr("Brightness slider"); } }, { key: 'temp', get label() { return tr("Warm / cool"); } }, { key: 'colours', get label() { return tr("Colours"); } },
      { key: 'state', get label() { return tr("State text"); } }, { key: 'members', get label() { return tr("Group count"); } }, { key: 'glow', get label() { return tr("Glow"); } },
    ],
    fields: [
      { key: 'entity', get label() { return tr("Light"); }, type: 'entity', domain: 'light' },
      { key: 'name', get label() { return tr("Name"); }, type: 'text' },
      { key: 'icon', get label() { return tr("Icon"); }, type: 'icon' },
      { key: 'layout', get label() { return tr("Layout"); }, type: 'select', options: [{ value: '', get label() { return tr("Full (slider and colours)"); } }, { value: 'vertical', get label() { return tr("Vertical (like a button)"); } }, { value: 'horizontal', get label() { return tr("Horizontal (like a button)"); } }, { value: 'icon', get label() { return tr("Icon (like a button)"); } }], get hint() { return tr("The button-style layouts match Button cards beside them. Tap to switch the light, hold for brightness and colours."); } },
      { key: 'icon_name', get label() { return tr("Name with the Icon layout"); }, type: 'select', options: [{ value: '', get label() { return tr("Hidden"); } }, { value: 'below', get label() { return tr("Below the icon"); } }, { value: 'above', get label() { return tr("Above the icon"); } }], get hint() { return tr("The Icon layout shows just the icon unless you pick a place for the name here."); } },
      { key: 'effects', get label() { return tr("Effect picker"); }, type: 'bool', get hint() { return tr("Show effects published by the light. Only the full layout shows effects."); } },
      { key: 'effect_favourites', get label() { return tr("Favourite effects (one per line)"); }, type: 'textarea', get hint() { return tr("Up to three quick buttons, in this order. Names must match the light’s effects exactly; unsupported names are skipped. Leave blank for just the picker."); } },
      { key: 'simple_off', get label() { return tr("Simple when off"); }, type: 'bool', get hint() { return tr("When the light's off the card shows just its name and icon (tap to turn it on); the rest appears once it's on."); } },
      { key: 'colours', get label() { return tr("Colour buttons (pick up to 6, or type colours)"); }, type: 'swatches', section: 'colours', placeholder: '#ff4d4d, #ffc861, #5bd88f, #4fb4ff, #b48cff' },
    ],
  };
</script>

<script>
  // Light: the card glows in the light's own colour; brightness slider, quick
  // warm/cool and colour buttons. Tap toggles, hold for full controls.
  import Icon from '../components/Icon.svelte';
  import Slider from '../components/Slider.svelte';
  import { canMix } from '../lib/compat.js';
  import { t, ent } from '../lib/tpl.js';
  import { stateWord } from '../lib/i18n.svelte.js';
  import { name, entityIcon, lightColor, toggle } from '../lib/entity.js';
  import { callService, states } from '../lib/ha.svelte.js';
  let { props, h = 170 } = $props();
  // "Simple when off": these parts only show while the light is on.
  const OFF_HIDE = new Set(['brightness', 'temp', 'colours', 'state', 'members', 'effects']);
  const show = (k) => !props.hide?.[k] && !(props.simple_off && !on && OFF_HIDE.has(k));
  const e = $derived(ent(props.entity));
  const a = $derived(e?.attributes || {});
  const on = $derived(e?.state === 'on');
  const pct = $derived(on ? Math.max(1, Math.round(((a.brightness ?? 255) / 255) * 100)) : 0);
  const modes = $derived(a.supported_color_modes || []);
  const dimmable = $derived(modes.some((m) => m !== 'onoff'));
  const hasTemp = $derived(modes.includes('color_temp'));
  const hasColor = $derived(modes.some((m) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m)));
  const color = $derived(lightColor(e) || '#ffc861');
  const svc = (data) => callService('light', 'turn_on', data, { entity_id: e.entity_id });
  // Light groups: how many members are on.
  const members = $derived(Array.isArray(a.entity_id) ? a.entity_id : null);
  const membersOn = $derived(members ? members.filter((m) => states.get(m)?.state === 'on').length : 0);
  const swatches = $derived(String(t(props.colours) || '#ff4d4d, #ffc861, #5bd88f, #4fb4ff, #b48cff').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6));
  // Effects belong to the integration: preserve its names, order and stop option.
  const effects = $derived(Array.isArray(a.effect_list) ? [...new Set(a.effect_list.filter((fx) => typeof fx === 'string' && fx.trim()))] : []);
  const effectsEnabled = $derived(!!props.effects && effects.length > 0 && show('effects'));
  const effectReady = $derived(!!e && !['unknown', 'unavailable'].includes(e.state));
  const favourites = $derived([...new Set(String(t(props.effect_favourites) || '').split('\n').map((fx) => fx.trim()).filter((fx) => effects.includes(fx)))].slice(0, 3));
  const currentEffect = $derived(on && effects.includes(a.effect) ? a.effect : '');
  const effectLabel = $derived(tr("Effect for {value1}", { value1: t(props.name) || name(e) }));
  function setEffect(effect) {
    if (effectReady && effects.includes(effect)) return svc({ effect });
  }
  function hexRgb(c) {
    const m = c.match(/^#([0-9a-f]{6})$/i);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const compact = $derived(h < 150);
  // Button-style layouts, to sit alongside Button cards.
  const tile = $derived(['vertical', 'horizontal', 'icon'].includes(props.layout) ? props.layout : '');
  // The Icon layout's name, if the card asks for it: 'below' or 'above' the icon.
  const iconName = $derived(tile === 'icon' && ['below', 'above'].includes(props.icon_name) ? props.icon_name : '');
  const stateLine = $derived(on ? (dimmable ? `${pct}%` : stateWord('light', null, 'on') || tr("On")) : e?.state === 'off' ? stateWord('light', null, 'off') || tr("Off") : e?.state || '—');
</script>

{#if tile}
<div class="tile {tile}" class:on class:named={iconName} style="--lc:{color}">
  {#if show('glow')}<div class="glow" style="opacity:{on ? 0.25 + (pct / 100) * 0.75 : 0}"></div>{/if}
  {#if iconName === 'above'}<div class="name">{t(props.name) || name(e)}</div>{/if}
  <div class="tic"><Icon icon={t(props.icon) || entityIcon(e)} size={tile === 'icon' ? '2.4em' : '1.6em'} /></div>
  {#if iconName === 'below'}<div class="name">{t(props.name) || name(e)}</div>{/if}
  {#if tile !== 'icon'}
    <div class="txt">
      <div class="name">{t(props.name) || name(e)}</div>
      {#if show('state')}<div class="state">{stateLine}{#if show('members') && members}<span class="mem">{' · '}{membersOn}/{members.length} {tr("on")}</span>{/if}</div>{/if}
    </div>
  {/if}
</div>
{:else}

<div class="light" class:simple={props.simple_off && !on} class:on class:compact class:withEffects={effectsEnabled} style="--lc:{color}">
  {#if show('glow')}<div class="glow" style="opacity:{on ? 0.25 + (pct / 100) * 0.75 : 0}"></div>{/if}
  <div class="top">
    <button class="ic" data-stop onclick={() => e && toggle(e)} aria-label={tr("Toggle")}>
      <Icon icon={t(props.icon) || entityIcon(e)} size="1.5em" />
    </button>
    <div class="txt">
      <div class="name">{t(props.name) || name(e)}</div>
      {#if show('state')}
        <div class="state">
          {stateLine}
          {#if show('members') && members}<span class="mem">{' · '}{membersOn}/{members.length} {tr("on")}</span>{/if}
        </div>
      {/if}
    </div>
  </div>

  {#if dimmable && show('brightness')}
    <div class="bri">
      <Slider value={pct} min={1} max={100} color={canMix ? 'linear-gradient(90deg, color-mix(in srgb, var(--lc) 45%, transparent), var(--lc))' : 'var(--lc)'} height={compact || effectsEnabled ? 34 : 42}
        label={on ? '' : tr("Off")} unit="%" onchange={(v) => svc({ brightness_pct: v })} />
    </div>
  {/if}

  {#if effectsEnabled}
    <div class="effects" data-stop>
      {#if favourites.length}
        <div class="favourites">
          {#each favourites as effect}
            <button disabled={!effectReady} class:active={currentEffect === effect} aria-pressed={currentEffect === effect}
              aria-label={`${effect} · ${effectLabel}`} title={effect} onclick={() => setEffect(effect)}>{effect}</button>
          {/each}
        </div>
      {/if}
      <select disabled={!effectReady} aria-label={effectLabel} value={currentEffect}
        onchange={(event) => setEffect(event.currentTarget.value)}>
        <option value="" disabled>{tr("Choose effect…")}</option>
        {#each effects as effect}<option value={effect}>{effect}</option>{/each}
      </select>
    </div>
  {/if}

  {#if !compact && ((hasTemp && show('temp')) || (hasColor && show('colours')))}
    <div class="quick" data-stop>
      {#if hasTemp && show('temp')}
        <button class="ct warm" title={tr("Warm")} onclick={() => svc({ color_temp_kelvin: a.min_color_temp_kelvin || 2700 })}></button>
        <button class="ct neutral" title={tr("Neutral")} onclick={() => svc({ color_temp_kelvin: 4000 })}></button>
        <button class="ct cool" title={tr("Cool")} onclick={() => svc({ color_temp_kelvin: a.max_color_temp_kelvin || 6500 })}></button>
      {/if}
      {#if hasColor && show('colours')}
        {#if hasTemp && show('temp')}<span class="sep"></span>{/if}
        {#each swatches as c}
          {@const rgb = hexRgb(c)}
          <button class="sw" style="background:{c}" title={c} onclick={() => rgb && svc({ rgb_color: rgb })}></button>
        {/each}
      {/if}
    </div>
  {/if}
</div>
{/if}

<style>
  .light { position: relative; height: 100%; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; isolation: isolate; }
  .withEffects { gap: 6px; }
  .effects { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: none; }
  .favourites { display: flex; gap: 6px; min-width: 0; }
  .favourites button, .effects select { box-sizing: border-box; font: inherit; font-size: .8em; color: inherit; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); border-radius: 10px; min-height: 32px; }
  .favourites button { flex: 1 1 0; min-width: 0; padding: 5px 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .favourites button.active { background: color-mix(in srgb, var(--accent) 30%, transparent); border-color: var(--accent); }
  .effects select { width: 100%; padding: 4px 8px; color-scheme: dark; }
  .favourites button:disabled, .effects select:disabled { opacity: .5; cursor: default; }
  .favourites button:focus-visible, .effects select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .simple { justify-content: center; }
  .glow { position: absolute; inset: calc(var(--pad) * -1); z-index: -1; pointer-events: none; transition: opacity .5s, background .5s;
    background: radial-gradient(90% 120% at 12% 10%, color-mix(in srgb, var(--lc) 45%, transparent), transparent 65%); }
  .top { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .ic { width: 2.8em; height: 2.8em; border-radius: 50%; display: grid; place-items: center; border: 0; flex: none; background: rgba(255,255,255,.08); color: var(--muted); transition: all .3s; }
  .on .ic { background: var(--lc); color: rgba(0,0,0,.75); box-shadow: 0 0 18px color-mix(in srgb, var(--lc) 70%, transparent); }
  .txt { flex: 1; min-width: 0; }
  .name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .state { color: var(--muted); font-size: .85em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mem { color: var(--muted); }
  .quick { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .quick button { flex: 1 1 0; min-width: 0; max-width: 1.9em; aspect-ratio: 1; border-radius: 50%; border: 2px solid rgba(255,255,255,.15); padding: 0; transition: transform .15s; }
  .quick button:active { transform: scale(.88); }
  .warm { background: #ffb46b; } .neutral { background: #fff1dc; } .cool { background: #cfe3ff; }
  /* The button-style layouts: the same shapes as the Button card. */
  .tile { position: relative; height: 100%; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; min-width: 0; isolation: isolate; }
  .tile.horizontal { flex-direction: row; align-items: center; justify-content: flex-start; gap: 14px; }
  .tile.icon { align-items: center; justify-content: center; }
  .tic { width: 2.6em; height: 2.6em; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.08); color: var(--muted); transition: all .25s; flex: none; }
  .tile.icon .tic { width: auto; height: auto; background: none; }
  .tile.icon .glow { background: radial-gradient(70% 90% at 50% 45%, color-mix(in srgb, var(--lc) 45%, transparent), transparent 70%); }
  .tile.icon.named { gap: 4px; }
  .tile.icon .name { max-width: 100%; text-align: center; font-size: .9em; }
  .tile.on .tic { background: color-mix(in srgb, var(--lc) 22%, transparent); color: var(--lc); }
  .tile.icon.on .tic { background: none; }
  .tile .state { font-size: .88em; margin-top: 2px; }
  .sep { flex: none; width: 1px; height: 1.4em; background: rgba(255,255,255,.12); margin: 0 2px; }
</style>
