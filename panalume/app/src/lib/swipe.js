// Swipe left and right between views (#223), for small screens such as an Echo Show.
// A quick, mostly sideways one-finger swipe that didn't start on something that moves
// on its own (a slider, a button, a map, a list that scrolls sideways) goes to the next
// or previous view on offer; with `wrap`, past the last back to the first.

const OWN = '[data-stop],button,input,select,textarea,a,[role=slider],.leaflet-container,.maplibregl-map,canvas';

function scrollsSideways(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const o = getComputedStyle(n).overflowX;
    if ((o === 'auto' || o === 'scroll') && n.scrollWidth > n.clientWidth + 2) return true;
  }
  return false;
}

/** Start listening; `opts()` gives { on, wrap, views, current, go } each time. Returns a stop function. */
export function swipeViews(opts) {
  let start = null;
  const down = (e) => {
    start = null;
    if (e.touches.length !== 1 || !opts().on) return;
    const el = e.target instanceof Element ? e.target : null;
    if (!el || el.closest(OWN) || scrollsSideways(el)) return;
    const t = e.touches[0];
    start = { x: t.clientX, y: t.clientY, at: Date.now() };
  };
  const up = (e) => {
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x, dy = t.clientY - start.y, quick = Date.now() - start.at < 700;
    start = null;
    if (!quick || Math.abs(dx) < Math.max(60, window.innerWidth * 0.15) || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const { wrap, views, current, go } = opts();
    if (views.length < 2) return;
    const i = views.findIndex((v) => v.id === current);
    let j = i + (dx < 0 ? 1 : -1);
    if (j < 0 || j >= views.length) { if (!wrap) return; j = (j + views.length) % views.length; }
    go(views[j].id);
  };
  const cancel = () => (start = null);
  window.addEventListener('touchstart', down, { passive: true });
  window.addEventListener('touchend', up, { passive: true });
  window.addEventListener('touchcancel', cancel, { passive: true });
  return () => { window.removeEventListener('touchstart', down); window.removeEventListener('touchend', up); window.removeEventListener('touchcancel', cancel); };
}
