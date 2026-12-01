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
export function revealTarget(target, { scroll = { block: 'start', behavior: 'instant' }, focus = false } = {}) {
  if (!target || target.isConnected === false) return false;
  target.scrollIntoView(scroll);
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

// One navigation per workspace, including requests waiting behind a dialog.
const workspaceReveals = new WeakMap();
const navigationTokens = new WeakMap();

export function beginWorkspaceNavigation(root = document) {
  workspaceReveals.get(root)?.();
  const token = {};
  navigationTokens.set(root, token);
  return () => navigationTokens.get(root) === token;
}


export function queueWorkspaceReveal(getTarget, {
  root = document, clock = globalThis, block = 'start', focus = false,
  isBlocked = () => false, onReveal = () => {},
} = {}) {
  beginWorkspaceNavigation(root);
  const viewport = root.defaultView ?? globalThis.window;
  const effects = createUIEffects({ clock });
  let active = true, started = false, cancelLayout = () => {};
  const scrollers = [];
  const blocked = () => isBlocked() || !!root.querySelector?.('dialog[open]');
  function cancel() {
    if (!active) return;
    active = false;
    effects.destroy();
    if (workspaceReveals.get(root) === cancel) workspaceReveals.delete(root);
    if (started) {
      for (const element of scrollers) {
        element.scrollTo({ top: element.scrollTop, left: element.scrollLeft, behavior: 'instant' });
      }
      viewport.scrollTo({ top: viewport.scrollY, left: viewport.scrollX, behavior: 'instant' });
    }
  }
  function flush() {
    if (!active || started || blocked()) return;
    cancelLayout();
    cancelLayout = effects.afterLayout(() => {
      if (blocked()) return;
      const target = getTarget();
      const smooth = viewport?.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
      const offset = parseFloat(viewport?.getComputedStyle?.(root.documentElement).scrollPaddingTop) || 0;
      const tooTall = target?.getBoundingClientRect?.().height > viewport?.innerHeight - offset;
      started = !!smooth;
      if (started) {
        // scrollIntoView also moves nested scrollers, such as document tables.
        for (let parent = target?.parentElement; parent && parent !== root.scrollingElement; parent = parent.parentElement) {
          const { overflowX, overflowY } = viewport.getComputedStyle(parent);
          if (/auto|scroll|hidden|overlay/.test(overflowX + ' ' + overflowY)) scrollers.push(parent);
        }
      }
      if (!revealTarget(target, {
        scroll: { block: tooTall ? 'start' : block, inline: 'nearest', behavior: smooth ? 'smooth' : 'instant' },
        focus,
      })) { started = false; cancel(); return; }
      if (!started) cancel();
      onReveal(target);
    });
  }
  workspaceReveals.set(root, cancel);
  if (root.addEventListener) {
    effects.listen(root, 'close', flush, true);
    effects.listen(root, 'beforetoggle', event => {
      if (started && event.target.localName === 'dialog' && event.newState === 'open') cancel();
    }, true);
  }
  flush();
  return { cancel, flush };
}
