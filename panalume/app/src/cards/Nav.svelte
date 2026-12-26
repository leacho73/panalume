<script module>
  import { tr } from '../lib/messages.js';
  export const meta = {
    type: 'nav', get name() { return tr("Navigation"); }, icon: 'mdi:menu', category: 'Layout',
    size: { w: 260, h: 220 }, tap: 'none',
    defaults: { direction: 'vertical', show_icons: true, show_names: true, icon_style: 'plain' },
    fields: [
      { key: 'direction', get label() { return tr("Direction"); }, type: 'select', options: ['vertical', 'horizontal'] },
      { key: 'show_icons', get label() { return tr("Icons"); }, type: 'bool' },
      { key: 'icon_style', get label() { return tr("Icon style"); }, type: 'select', options: [{ value: 'plain', get label() { return tr("Plain"); } }, { value: 'tile', get label() { return tr("Tile (Android-style)"); } }], get hint() { return tr("A tile is a rounded, tinted square behind each icon, filled with the accent colour for the view you are on."); } },
      { key: 'show_names', get label() { return tr("Names"); }, type: 'bool' },
      { key: 'views', get label() { return tr("Views shown (none ticked = all)"); }, type: 'views', get hint() { return tr("Leave out views you reach another way, such as a room view opened from a button on a Rooms view."); } },
    ],
  };
</script>

<script>
  import ViewIcon from '../components/ViewIcon.svelte';
  import { app, setView, shownViews } from '../lib/config.svelte.js';
  let { props, w = 0, h = 0 } = $props();
  // A wide, short nav card lays out horizontally whatever its setting (e.g. on phones).
  const dir = $derived(w > h * 3 ? 'horizontal' : props.direction);
  // On a bar too narrow for an icon and a word each (a phone's top row), the names step
  // aside rather than being cut to a letter or two. Tiles do the same with a container query.
  const tiles = $derived(props.icon_style === 'tile');
  // Only the views picked for this card, if any (and all of them if those have since been
  // deleted), of those this screen and person can see.
  const views = $derived.by(() => {
    const all = shownViews();
    const own = props.views?.length ? app.config.views.filter((v) => props.views.includes(v.id)) : [];
    return own.length ? all.filter((v) => own.includes(v)) : all;
  });
</script>

<nav class="nav {dir}" class:tiles data-stop>
  {#each views as v (v.id)}
    <button class:sel={app.view === v.id} onclick={() => setView(v.id)}>
      {#if props.show_icons !== false && (v.icon || v.image)}
        {#if tiles}
          <span class="tile"><ViewIcon view={v} size="1.15em" badge /></span>
        {:else}
          <ViewIcon view={v} size="1.3em" badge />
        {/if}
      {/if}
      {#if props.show_names !== false && !(dir === 'horizontal' && !tiles && props.show_icons !== false && (v.icon || v.image) && w / Math.max(1, views.length) < 96)}<span class="name">{v.name}</span>{/if}
    </button>
  {/each}
</nav>

<style>
  .nav { height: 100%; display: flex; flex-direction: column; justify-content: center; gap: 4px; overflow: hidden; }
  /* Rows share the height: they shrink together when the card is short instead of overflowing. */
  .nav:not(.horizontal) button { flex: 0 1 46px; min-height: 0; padding-block: 0; }
  .horizontal { flex-direction: row; align-items: center; }
  button { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; border: 0; background: none; color: var(--muted); font: inherit; font-weight: 500; text-align: left; white-space: nowrap; transition: all .2s; min-width: 0; }
  .horizontal { gap: 2px; }
  .horizontal button { flex: 1 1 0; min-width: 0; justify-content: center; gap: 6px; padding: 10px 6px; font-size: .9em; }
  .horizontal button span { overflow: hidden; text-overflow: ellipsis; }
  button.sel { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--text); }
  button.sel :global(svg) { color: var(--accent); }
  /* Android-style tiles: a rounded square of tint per icon, the view you are on
     in the accent colour with the glyph knocked out of it. */
  /* The tile gives way when the card is short, so a thin bar keeps its labels. */
  .nav { --tile: 1.9em; }
  .tiles { --tile: min(1.9em, 44cqh); }
  .tile { flex: none; display: grid; place-items: center; width: var(--tile); height: var(--tile); border-radius: 30%; background: rgba(255,255,255,.08); transition: background .2s; }
  .tiles :global(svg) { transition: color .2s; }
  .tiles button.sel .tile { background: var(--accent); }
  .tiles button.sel .tile :global(svg) { color: #0b0f16; }
  .tiles button.sel { background: none; }
  .tiles button:hover .tile { background: rgba(255,255,255,.14); }
  .tiles button.sel:hover .tile { background: var(--accent); }
  /* On a bar, the tile sits over its label the way an Android bottom bar does;
     the label steps aside when the bar is too narrow to hold one per item. */
  .nav { container-type: size; }
  .tiles.horizontal button { flex-direction: column; gap: 2px; padding: 2px 4px; font-size: .82em; }
  .tiles.horizontal .name { font-size: 1.02em; line-height: 1.1; }
  @container (max-width: 340px) { .tiles.horizontal .name { display: none; } }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
</style>
