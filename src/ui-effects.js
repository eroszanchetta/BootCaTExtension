// Effects belong to a controller, not to a document's lifetime. Teardown also
// guards callbacks already queued by the browser when cancellation is too late.
export function createUIEffects({ clock = globalThis } = {}) {
  let destroyed = false;
  const cleanups = new Set();
  function own(cleanup) {
    if (destroyed) { cleanup(); return () => {}; }
    const cancel = () => { if (cleanups.delete(cancel)) cleanup(); };
    cleanups.add(cancel); return cancel;
  }
  function listen(target, type, handler, options) {
    if (destroyed) return () => {};
    const guarded = event => { if (!destroyed) handler(event); };
    target.addEventListener(type, guarded, options);
    return own(() => target.removeEventListener(type, guarded, options));
  }
  function later(fn, delay) {
    if (destroyed) return () => {};
    let active = true;
    const id = clock.setTimeout(() => { cancel(); if (!destroyed && active) { active = false; fn(); } }, delay);
    const cancel = own(() => clock.clearTimeout(id));
    return () => { active = false; cancel(); };
  }
  function afterLayout(fn) {
    if (destroyed) return () => {};
    if (typeof clock.requestAnimationFrame !== 'function') { fn(); return () => {}; }
    let active = true, frame;
    const cancel = own(() => { active = false; clock.cancelAnimationFrame?.(frame); });
    frame = clock.requestAnimationFrame(() => {
      if (!active || destroyed) return;
      frame = clock.requestAnimationFrame(() => { if (!active || destroyed) return; cancel(); if (!destroyed) fn(); });
    });
    return cancel;
  }
  return { own, listen, later, afterLayout, destroy() { destroyed = true; for (const cancel of [...cleanups]) cancel(); } };
}

// No focus by default: automatic row/section reveals must not interrupt typing.
export function revealTarget(target, { scroll = { block: 'start', behavior: 'instant' }, focus = false, belowHeader = false, root = globalThis.document, viewport = globalThis.window } = {}) {
  if (!target || target.isConnected === false) return false;
  target.scrollIntoView(scroll);
  if (belowHeader) {
    const offset = parseFloat(getComputedStyle(root.documentElement).scrollPaddingTop) || 0;
    const top = target.getBoundingClientRect().top;
    if (top < offset) viewport.scrollBy({ top: top - offset, behavior: 'instant' });
  }
  if (focus) target.focus({ preventScroll: true });
  return true;
}

// Keep the original expiry when rendering replaces a highlighted row. A newer
// operation gets a fresh lifetime; its predecessor cannot clear its highlight.
export function createHighlights({ getTarget, classes, effects = createUIEffects(), now = () => Date.now(), duration = 2000, durationProperty, restart = false }) {
  const values = new Map();
  let destroyed = false;
  function clearTarget(target) { if (target) { for (const name of classes) target.classList.toggle(name, false); if (durationProperty) target.style.removeProperty(durationProperty); } }
  function apply(target, key) {
    const value = values.get(key), remaining = (value?.expires || 0) - now();
    if (destroyed || !target || remaining <= 0) return;
    if (value.target !== target) clearTarget(value.target);
    value.target = target;
    clearTarget(target);
    if (restart) void target.offsetWidth;
    if (durationProperty) target.style.setProperty(durationProperty, `${remaining}ms`);
    target.classList.toggle(value.name, true);
  }
  function forget(key) {
    const value = values.get(key); if (!value) return;
    value.cancel(); clearTarget(value.target); clearTarget(getTarget(key)); values.delete(key);
  }
  function show(key, name) {
    if (destroyed) return;
    forget(key);
    const value = { name, expires: now() + duration, cancel: () => {} };
    values.set(key, value); apply(getTarget(key), key);
    value.cancel = effects.later(() => { if (values.get(key) === value) forget(key); }, duration);
  }
  function clear() { for (const key of values.keys()) forget(key); }
  return { show, apply, forget, clear, destroy() { destroyed = true; clear(); } };
}
