// Pointer-gesture helpers. DOM-only and free of app state so a native port can swap in platform gesture recognizers.
const isTouch = event => event.pointerType === 'touch' || event.pointerType === 'pen';

export function onLongPress(element, handler, { delay = 500, tolerance = 8 } = {}) {
  let timer = 0, origin = null;
  const cancel = () => { clearTimeout(timer); timer = 0; origin = null; };
  element.addEventListener('pointerdown', event => {
    if (!isTouch(event) || !event.isPrimary) return;
    cancel();
    origin = { id: event.pointerId, x: event.clientX, y: event.clientY };
    timer = setTimeout(() => { cancel(); handler(event); }, delay);
  });
  element.addEventListener('pointermove', event => {
    if (origin && event.pointerId === origin.id && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > tolerance) cancel();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) element.addEventListener(type, cancel);
  window.addEventListener('pointerup', cancel, true);
  window.addEventListener('pointercancel', cancel, true);
}

// Touch double-tap (Safari does not reliably synthesize dblclick for touch).
export function onDoubleTap(element, handler, { interval = 350, tolerance = 24 } = {}) {
  let last = null;
  element.addEventListener('pointerup', event => {
    if (!isTouch(event)) return;
    const now = performance.now();
    if (last && now - last.time < interval && Math.hypot(event.clientX - last.x, event.clientY - last.y) < tolerance) { last = null; handler(event); }
    else last = { time: now, x: event.clientX, y: event.clientY };
  });
}

// iOS keeps Web Audio suspended until a user gesture; unlock on the first touch/click/key.
export function unlockAudioOnFirstGesture(unlock) {
  const events = ['pointerdown', 'touchend', 'keydown'];
  const run = () => { for (const type of events) window.removeEventListener(type, run, true); try { unlock(); } catch { /* the Play button reports audio errors */ } };
  for (const type of events) window.addEventListener(type, run, true);
}
