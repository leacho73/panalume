<script module>
  import { tr, locale } from '../lib/messages.js';
  export const meta = {
    type: 'radar', get name() { return tr("Weather radar"); }, icon: 'mdi:radar', category: 'Info',
    size: { w: 420, h: 300 }, tap: 'none',
    defaults: { source: 'tiles', image: '', zoom: 6, base: 'satellite', network: false, marker: true, color: '2', smooth: true, snow: true, credit: true },
    sections: [{ key: 'label', get label() { return tr("Title"); } }, { key: 'base', get label() { return tr("Base map"); } }, { key: 'time', get label() { return tr("Time"); } }, { key: 'marker', get label() { return tr("Home marker"); } }, { key: 'credit', get label() { return tr("Map credits"); } }],
    watch: () => ['zone.home'],
    fields: [
      { key: 'name', get label() { return tr("Title"); }, type: 'text' },
      { key: 'source', get label() { return tr("Radar"); }, type: 'select', options: [{ value: 'tiles', get label() { return tr("Tiles from RainViewer"); } }, { value: 'nws', get label() { return tr("Tiles from NOAA / NWS (USA, more detailed)"); } }, { value: 'image', get label() { return tr("A radar image from a camera"); } }], get hint() { return tr("NOAA / NWS is the US National Weather Service's own radar mosaic (the lower 48, Alaska, Hawaii and Puerto Rico), sharper than RainViewer's and allowing a closer zoom (up to 10). A camera that already carries the map and the loop — Environment Canada publishes one per weather station, with a nowcast up to 72 minutes ahead, at any radius. The settings below apply to the RainViewer choice only."); } },
      { key: 'image', get label() { return tr("Radar camera"); }, type: 'entity', domain: 'camera', get hint() { return tr("For example the radar camera the Environment Canada integration adds for your station. The card draws what the camera publishes; nothing is fetched from outside Home Assistant and no key is needed."); } },
      { key: 'network', get label() { return tr("Load radar tiles from the internet (this card stays empty until it is ticked)"); }, type: 'bool', get hint() { return tr("Tiles come from api.rainviewer.com, or with NOAA / NWS from mapservices.weather.noaa.gov. Nothing is fetched while this is off."); } },
      { key: 'zoom', get label() { return tr("Zoom (5 = province, 7 = closest RainViewer allows, 10 with NOAA)"); }, type: 'number', get hint() { return tr("The public tile endpoint answers up to 7; anything higher returns its “zoom not supported” image, so the card holds at 7."); } },
      { key: 'base', get label() { return tr("Base map under the radar"); }, type: 'select', section: 'base', options: [{ value: 'satellite', get label() { return tr("Satellite (aerial)"); } }, { value: 'streets', get label() { return tr("Streets"); } }, { value: 'off', get label() { return tr("None (plain grid)"); } }], get hint() { return tr("Aerial tiles come from Esri World Imagery, streets from OpenStreetMap. Both load only while the network switch above is on."); } },
      { key: 'center', get label() { return tr("Centre: latitude, longitude (blank = home)"); }, type: 'text', get placeholder() { return tr('e.g. 51.5, -0.12'); } },
      { key: 'marker', get label() { return tr("Home marker"); }, type: 'bool', section: 'marker' },
      { key: 'label', get label() { return tr("Marker label (blank = Home)"); }, type: 'text', section: 'marker' },
      { key: 'color', get label() { return tr("Colour scheme"); }, type: 'select', options: [{ value: '2', get label() { return tr("Universal blue"); } }, { value: '4', get label() { return tr("The Weather Channel"); } }, { value: '6', get label() { return tr("NEXRAD"); } }, { value: '8', get label() { return tr("Dark Sky"); } }, { value: '0', get label() { return tr("Black and white"); } }] },
      { key: 'smooth', get label() { return tr("Smooth the radar"); }, type: 'bool' },
      { key: 'snow', get label() { return tr("Show snow"); }, type: 'bool' },
      { key: 'credit', get label() { return tr("Radar and map credits"); }, type: 'bool', section: 'credit' },
      { key: 'pinch', get label() { return tr("Pinch or scroll to zoom in"); }, type: 'bool', get hint() { return tr("Zoom into the radar on the card, then drag to move around. On a phone, one finger still scrolls the dashboard until you zoom in."); } },
    ],
  };

  // One frame list for every radar card on the dashboard, refreshed with the frames.
  let cache = { at: 0, data: null, promise: null };
  function frames() {
    if (cache.data && Date.now() - cache.at < 5 * 60e3) return Promise.resolve(cache.data);
    if (!cache.promise) {
      cache.promise = fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d) => {
          cache = { at: Date.now(), data: d, promise: null };
          return d;
        })
        .catch((e) => {
          cache = { at: 0, data: null, promise: null };
          throw e;
        });
    }
    return cache.promise;
  }
</script>

<script>
  // Live radar over the house, drawn from RainViewer's tiles. Nothing touches the
  // network until the setting is ticked: a dashboard in an offline house still paints.
  import Icon from '../components/Icon.svelte';
  import { t } from '../lib/tpl.js';
  import { states, haImage } from '../lib/ha.svelte.js';
  import { zoomable } from '../lib/zoom.js';
  import { app } from '../lib/config.svelte.js';
  let { props, w = 420, h = 300 } = $props();
  const show = (k) => !props.hide?.[k];
  const TILE = 256;

  let map = $state(null);
  let failed = $state(false);
  // The frame pads the card, so the drawn box is smaller than the w/h props: measure it.
  let mw = $state(0);
  let mh = $state(0);
  const box = $derived({ w: mw || w, h: mh || h });
  const on = $derived(!!props.network);
  // Image mode: a camera that publishes the map and the radar loop already composed.
  // Its picture URL carries an access token that is only valid while the entity lives,
  // so read it from the entity and re-request when the image updates.
  const imgMode = $derived(props.source === 'image');
  // NOAA / NWS radar (#134): the National Weather Service's MRMS mosaic, drawn per tile
  // from its map service; it has no frame list, so it's refreshed every five minutes.
  const nws = $derived(props.source === 'nws');
  let nwsTick = $state(Math.floor(Date.now() / 300e3));
  $effect(() => { if (!nws || !on) return; const i = setInterval(() => (nwsTick = Math.floor(Date.now() / 300e3)), 60e3); return () => clearInterval(i); });
  // Credit whoever the camera says the picture is from, rather than assuming one source.
  const camCredit = $derived(String(states.get(props.image)?.attributes?.attribution || '').replace(/^Data provided by /i, ''));
  const cam = $derived(props.image ? states.get(String(props.image)) : undefined);
  const shot = $derived.by(() => {
    const pic = cam?.attributes?.entity_picture;
    if (!pic) return '';
    const url = haImage(pic);
    const v = cam?.last_updated || '';
    return v ? `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(v)}` : url;
  });
  const shotAt = $derived(cam?.last_updated ? new Date(cam.last_updated).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '');

  $effect(() => {
    // Off, or showing a camera instead: nothing is fetched from RainViewer.
    if (!on || imgMode || nws) {
      map = null;
      failed = false;
      return;
    }
    let alive = true;
    const load = () =>
      frames()
        .then((d) => alive && (map = d, failed = false))
        .catch(() => alive && (failed = true));
    load();
    const id = setInterval(load, 5 * 60e3);
    return () => {
      alive = false;
      clearInterval(id);
    };
  });

  const home = $derived(states.get('zone.home')?.attributes || {});
  const centre = $derived.by(() => {
    const l = String(t(props.center) ?? '').trim();
    const m = l.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (m) return { lat: Number(m[1]), lon: Number(m[2]) };
    return home.latitude != null ? { lat: home.latitude, lon: home.longitude } : null;
  });
  const z = $derived(Math.max(2, Math.min(nws ? 10 : 7, Number(props.zoom) || 6)));

  // Web Mercator in tile units: whole number = a tile corner, fraction = inside it.
  function project(lat, lon) {
    const n = 2 ** z;
    const rad = (lat * Math.PI) / 180;
    return {
      x: ((lon + 180) / 360) * n,
      y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
    };
  }
  const c = $derived(centre ? project(centre.lat, centre.lon) : null);
  const frame = $derived(map?.radar?.past?.length ? map.radar.past[map.radar.past.length - 1] : null);

  // The tile slots the card needs for its own pixel box, shared by both layers so the
  // base map and the radar line up to the tile.
  const slots = $derived.by(() => {
    if (!c || !box.w || !box.h) return [];
    const n = 2 ** z;
    const out = [];
    for (let x = Math.floor(c.x - box.w / 2 / TILE); x < c.x + box.w / 2 / TILE; x++) {
      for (let y = Math.floor(c.y - box.h / 2 / TILE); y < c.y + box.h / 2 / TILE; y++) {
        if (y < 0 || y >= n) continue;
        out.push({ x, y, tx: ((x % n) + n) % n, left: (x - c.x) * TILE + box.w / 2, top: (y - c.y) * TILE + box.h / 2 });
      }
    }
    return out;
  });

  // The ground under the weather: Esri's aerial imagery, OpenStreetMap's streets, or the
  // plain grid. Radar PNGs are transparent, so without this the card is clouds on nothing.
  const baseKind = $derived(['satellite', 'streets', 'off'].includes(String(props.base)) ? String(props.base) : 'satellite');
  const baseLayer = $derived.by(() => {
    if (baseKind === 'off' || !on) return [];
    const url = (x, y) =>
      baseKind === 'satellite'
        ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
        : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    return slots.map((s) => ({ key: `${baseKind}/${z}/${s.tx}/${s.y}`, src: url(s.tx, s.y), left: s.left, top: s.top }));
  });

  // A tile's corners in Web Mercator metres, for the NOAA map service.
  const NWS = 'https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity/MapServer/export';
  function bbox(x, y) {
    const ex = 20037508.342789244, size = (2 * ex) / 2 ** z;
    const minx = -ex + x * size, maxy = ex - y * size;
    return `${minx},${maxy - size},${minx + size},${maxy}`;
  }
  const layer = $derived.by(() => {
    if (nws && on) return slots.map((s) => ({ key: `nws/${nwsTick}/${z}/${s.x}/${s.y}`, src: `${NWS}?bbox=${bbox(s.tx, s.y)}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image&_=${nwsTick}`, left: s.left, top: s.top }));
    if (!map || !frame || !on) return [];
    const color = String(props.color || '2');
    const smooth = props.smooth === false ? 0 : 1;
    const snow = props.snow === false ? 0 : 1;
    return slots.map((s) => ({
      key: `${frame.path}/${z}/${s.x}/${s.y}`,
      src: `${map.host}${frame.path}/256/${z}/${s.tx}/${s.y}/${color}/${smooth}_${snow}.png`,
      left: s.left,
      top: s.top,
    }));
  });
  const stamp = $derived(nws ? new Date(nwsTick * 300e3) : frame ? new Date(frame.time * 1000) : null);
  const hhmm = $derived(stamp ? stamp.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '');
</script>

<div class="radar" bind:clientWidth={mw} bind:clientHeight={mh}>
  {#if imgMode}
    {#if shot}
      <div class="zm" use:zoomable={{ on: !!props.pinch && !app.editing }}><img class="shot" src={shot} alt="" /></div>
      {#if show('time') && shotAt}
        <div class="when"><Icon icon="mdi:clock-outline" size=".9em" />{shotAt}</div>
      {/if}
      {#if props.credit !== false && camCredit}
        <div class="credit pill">{camCredit}</div>
      {/if}
    {:else}
      <div class="off">
        <Icon icon="mdi:camera-off-outline" size="1.7em" />
        <span>{tr("Pick a radar camera")}</span>
        <small>{tr("Choose a camera that publishes a radar image, such as the Environment Canada radar for your station.")}</small>
      </div>
    {/if}
  {:else if !on}
    <div class="off">
      <Icon icon="mdi:radar" size="1.7em" />
      <span>{tr("Radar is off")}</span>
      <small>{tr("Turn on “Load radar tiles” in this card's settings to fetch the latest radar from")} {nws ? 'NOAA / NWS' : 'RainViewer'}.</small>
    </div>
  {:else if failed}
    <div class="off"><Icon icon="mdi:cloud-off-outline" size="1.7em" /><span>{tr("No radar reachable")}</span><small>{tr("RainViewer did not answer. The card will try again in five minutes.")}</small></div>
  {:else if (!map && !nws) || !centre}
    <div class="off"><Icon icon="mdi:progress-clock" size="1.7em" /><span>{tr("Loading radar…")}</span></div>
  {:else}
    <!-- The map and the home marker zoom together; the time and credits stay put. -->
    <div class="zm" use:zoomable={{ on: !!props.pinch && !app.editing }}>
    {#if baseLayer.length}
      <div class="base">
        {#each baseLayer as b (b.key)}
          <img src={b.src} alt="" loading="lazy" decoding="async" style="left:{b.left}px;top:{b.top}px" />
        {/each}
      </div>
    {/if}
    <div class="tiles">
      {#each layer as l (l.key)}
        <img src={l.src} alt="" loading="lazy" decoding="async" style="left:{l.left}px;top:{l.top}px" />
      {/each}
    </div>
    {#if props.marker !== false}
      <div class="home"><span class="dot"></span>{#if t(props.label) || !props.center}<span class="lbl">{t(props.label) || tr("Home (location)")}</span>{/if}</div>
    {/if}
    </div>
    {#if show('time') && stamp}
      <div class="when"><Icon icon="mdi:clock-outline" size=".9em" />{hhmm}</div>
    {/if}
    {#if props.credit !== false}
      <div class="credit">
        {#if baseKind === 'satellite'}
          <a href="https://www.esri.com/en-us/arcgis/products/arcgis-living-atlas/mapping" target="_blank" rel="noreferrer">Esri, Maxar</a><span>·</span>
        {:else if baseKind === 'streets'}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a><span>·</span>
        {/if}
        {#if nws}<a href="https://www.weather.gov/radar" target="_blank" rel="noreferrer">NOAA / NWS</a>{:else}<a href="https://www.rainviewer.com/api.html" target="_blank" rel="noreferrer">RainViewer</a>{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  /* A dark map-ish backdrop under the tiles: the radar is drawn on transparent PNGs. */
  .radar { position: relative; height: 100%; overflow: hidden; border-radius: 12px;
    background:
      radial-gradient(circle at 50% 50%, rgba(122,162,255,.10), transparent 62%),
      repeating-linear-gradient(0deg, rgba(255,255,255,.045) 0 1px, transparent 1px 64px),
      repeating-linear-gradient(90deg, rgba(255,255,255,.045) 0 1px, transparent 1px 64px),
      #0e1524;
    container-type: size;
  }
  .zm { position: absolute; inset: 0; }
  .base { position: absolute; inset: 0; }
  .base img { position: absolute; width: 256px; height: 256px; filter: saturate(.95) brightness(.95) contrast(1.03); }
  /* A wash over the aerial so the radar colours and the white marker still read on a bright photo. */
  .base::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(8,12,20,.24), rgba(8,12,20,0) 42%, rgba(8,12,20,.34)); }
  /* contain, not cover: the radar image carries its own labels and legend, and cropping a
     map cuts place names in half. A square card fits it exactly. */
  .shot { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #0b1220; }
  .pill { background: rgba(8,12,20,.62); padding: 2px 7px; border-radius: 7px; backdrop-filter: blur(4px); }
  .tiles { position: absolute; inset: 0; }
  .tiles img { position: absolute; width: 256px; height: 256px; opacity: .92; mix-blend-mode: screen; }
  /* The dot sits on the centre pixel; the label hangs off it so it cannot drag the mark off-centre. */
  .home { position: absolute; left: 50%; top: 50%; width: 9px; height: 9px; transform: translate(-50%, -50%); pointer-events: none; }
  .dot { display: block; width: 9px; height: 9px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 3px rgba(122,162,255,.85), 0 0 0 7px rgba(122,162,255,.25); }
  .lbl { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); white-space: nowrap; font-size: .72em; font-weight: 600; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.9); }
  .when { position: absolute; left: 10px; top: 8px; display: flex; align-items: center; gap: 4px; font-size: .72em; color: rgba(255,255,255,.75); background: rgba(8,12,20,.55); padding: 3px 7px; border-radius: 8px; backdrop-filter: blur(4px); }
  .credit { position: absolute; right: 8px; bottom: 6px; display: flex; align-items: center; gap: 4px; font-size: .62em; color: rgba(255,255,255,.5); letter-spacing: .02em; text-shadow: 0 1px 2px rgba(0,0,0,.8); }
  .credit a { color: inherit; text-decoration: none; }
  .credit a:hover { color: rgba(255,255,255,.85); }
  .off { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; padding: 14px; color: var(--muted); }
  .off span { font-weight: 600; color: var(--text); }
  .off small { font-size: .76em; line-height: 1.35; max-width: 30ch; }
</style>
