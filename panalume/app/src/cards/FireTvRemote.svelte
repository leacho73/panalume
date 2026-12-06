<script module>
  export const meta = {
    type: 'firetv-remote',
    name: 'Fire TV remote',
    icon: 'mdi:remote-tv',
    category: 'Media',
    size: { w: 240, h: 420 },
    defaults: { entity: '' },
    fields: [
      { key: 'entity', label: 'Fire TV entity', type: 'entity', domain: 'media_player' },
    ],
    sections: [
      { key: 'power', label: 'Power / Home row' },
      { key: 'dpad', label: 'D-pad' },
      { key: 'nav', label: 'Back / Menu row' },
      { key: 'media', label: 'Playback row' },
      { key: 'volume', label: 'Volume row' },
    ],
    autofill: () => ({ entity: find(/^media_player\.(fire_tv|bedroom_tv)/) }),
  };
</script>

<script>
  import { callService } from '../lib/ha.svelte.js';

  let { props } = $props();
  const show = (section) => !props.hide?.[section];

  // Send the selected media_player as the service target. Raw Android keyevents
  // cover playback and volume keys that aren't exposed by every Fire TV model.
  function press(command) {
    if (!props.entity) return;
    callService('androidtv', 'adb_command', { command }, { entity_id: props.entity });
  }

  const rows = {
    power: [['POWER', '⏻'], ['HOME', '⌂']],
    nav: [['BACK', '↩'], ['MENU', '☰']],
    media: [
      ['input keyevent 89', '⏪'],
      ['input keyevent 85', '⏯'],
      ['input keyevent 90', '⏩'],
    ],
    volume: [
      ['input keyevent 25', '🔉'],
      ['input keyevent 164', '🔇'],
      ['input keyevent 24', '🔊'],
    ],
  };
</script>

<div class="remote">
  {#if show('power')}
    <div class="row" data-stop>
      {#each rows.power as [cmd, label]}
        <button type="button" aria-label={cmd} title={cmd} onclick={() => press(cmd)}>{label}</button>
      {/each}
    </div>
  {/if}

  {#if show('dpad')}
    <div class="dpad" data-stop>
      <span></span>
      <button type="button" aria-label="Up" onclick={() => press('UP')}>▲</button>
      <span></span>
      <button type="button" aria-label="Left" onclick={() => press('LEFT')}>◀</button>
      <button type="button" class="ok" aria-label="Select" onclick={() => press('CENTER')}>OK</button>
      <button type="button" aria-label="Right" onclick={() => press('RIGHT')}>▶</button>
      <span></span>
      <button type="button" aria-label="Down" onclick={() => press('DOWN')}>▼</button>
      <span></span>
    </div>
  {/if}

  {#if show('nav')}
    <div class="row" data-stop>
      {#each rows.nav as [cmd, label]}
        <button type="button" aria-label={cmd} title={cmd} onclick={() => press(cmd)}>{label}</button>
      {/each}
    </div>
  {/if}

  {#if show('media')}
    <div class="row" data-stop>
      {#each rows.media as [cmd, label]}
        <button type="button" aria-label={label} title={label} onclick={() => press(cmd)}>{label}</button>
      {/each}
    </div>
  {/if}

  {#if show('volume')}
    <div class="row" data-stop>
      {#each rows.volume as [cmd, label]}
        <button type="button" aria-label={label} title={label} onclick={() => press(cmd)}>{label}</button>
      {/each}
    </div>
  {/if}

  {#if !props.entity}<div class="hint">Choose a Fire TV media player in the card settings.</div>{/if}
</div>

<style>
  .remote { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; height: 100%; min-height: 0; padding: 10px; }
  .row { display: flex; flex: 0 0 auto; gap: 8px; }
  .row button { flex: 1; }
  .dpad { display: grid; flex: 1; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: repeat(3, minmax(0, 1fr)); gap: 8px; min-height: 0; }
  button { border: 0; border-radius: 14px; padding: 8px; background: rgba(255,255,255,.12); color: inherit; font: inherit; font-size: 1.1em; backdrop-filter: blur(8px); cursor: pointer; }
  button:active { background: rgba(255,255,255,.28); }
  .ok { border-radius: 50%; }
  .hint { color: var(--muted); font-size: .85em; text-align: center; }
</style>
