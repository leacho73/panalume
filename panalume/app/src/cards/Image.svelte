<script module>
  import { tr } from '../lib/messages.js';
  export const meta = {
    type: 'image', get name() { return tr("Image"); }, icon: 'mdi:image', category: 'Media',
    size: { w: 300, h: 200 }, tap: 'none',
    defaults: { url: '', fit: 'cover' },
    fields: [
      { key: 'url', get label() { return tr("Image URL (template ok)"); }, type: 'text' },
      { key: 'fit', get label() { return tr("Fit"); }, type: 'select', options: ['cover', 'contain', 'fill'] },
    ],
  };
</script>

<script>
  import { t } from '../lib/tpl.js';
  import { haImage } from '../lib/ha.svelte.js';
  let { props } = $props();
  const src = $derived(haImage(t(props.url)));
</script>

{#if src}<img {src} alt="" style="object-fit:{props.fit}" />{:else if !props.url}<div class="hint">{tr("Give an image address in the card's settings.")}</div>{/if}

<style>
  .hint { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 0 1em; text-align: center; color: var(--muted); font-size: .82em; }
  img { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; }
</style>
