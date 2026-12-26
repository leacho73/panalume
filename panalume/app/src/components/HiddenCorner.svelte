<script>
  import { tr } from '../lib/messages.js';
  // The way back in on a kiosk screen: a long press in the top-right corner brings back
  // Home Assistant's header bar and the edit pencil for a while (#158). With a PIN set
  // (Layout tab), a keypad asks for it first. Nothing shows until it's used.
  import Icon from './Icon.svelte';
  let { pin = '', onunlock } = $props();
  let timer, asking = $state(false), typed = $state(''), wrong = $state(false);

  function down(e) {
    e.preventDefault();
    clearTimeout(timer);
    timer = setTimeout(() => {
      navigator.vibrate?.(30);
      if (String(pin || '').trim()) { asking = true; typed = ''; wrong = false; } else onunlock?.();
    }, 1500);
  }
  const up = () => clearTimeout(timer);
  function key(k) {
    if (k === 'del') { typed = typed.slice(0, -1); return; }
    typed += k;
    wrong = false;
    if (typed.length >= String(pin).trim().length) {
      if (typed === String(pin).trim()) { asking = false; onunlock?.(); }
      else { wrong = true; typed = ''; navigator.vibrate?.([40, 60, 40]); }
    }
  }
</script>

<div class="corner" role="presentation" onpointerdown={down} onpointerup={up} onpointerleave={up} onpointercancel={up} oncontextmenu={(e) => e.preventDefault()}></div>
{#if asking}
  <div class="pad-bg" role="presentation" onclick={() => (asking = false)}>
    <div class="pad" role="dialog" aria-label={tr("Enter PIN")} tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
      <div class="dots" class:wrong>{#each String(pin).trim().split('') as _, i}<i class:on={i < typed.length}></i>{/each}</div>
      <div class="keys">
        {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as k}
          {#if k === ''}<span></span>{:else}<button onclick={() => key(k)} aria-label={k === 'del' ? tr("Delete") : k}>{#if k === 'del'}<Icon icon="mdi:backspace-outline" size="1.2em" />{:else}{k}{/if}</button>{/if}
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .corner { position: fixed; top: 0; right: 0; width: 48px; height: 48px; z-index: 690; touch-action: none; -webkit-touch-callout: none; user-select: none; }
  .pad-bg { position: fixed; inset: 0; z-index: 1900; background: rgba(0,0,0,.55); display: grid; place-items: center; }
  .pad { background: #161b25; border-radius: 20px; padding: 20px; box-shadow: 0 20px 60px rgba(0,0,0,.5); display: flex; flex-direction: column; gap: 16px; align-items: center; }
  .dots { display: flex; gap: 10px; height: 14px; }
  .dots i { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--muted, #889); }
  .dots i.on { background: var(--text, #fff); border-color: var(--text, #fff); }
  .dots.wrong i { border-color: #ff5b5b; animation: shake .3s; }
  .keys { display: grid; grid-template-columns: repeat(3, 64px); gap: 10px; }
  .keys button { width: 64px; height: 64px; border-radius: 50%; border: 0; background: rgba(255,255,255,.08); color: var(--text, #fff); font: inherit; font-size: 1.4em; display: grid; place-items: center; }
  .keys button:active { background: rgba(255,255,255,.2); }
  @keyframes shake { 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
</style>
