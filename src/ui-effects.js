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
  let active = true, started = false, frame, cancelLayout = () => {};
  const blocked = () => isBlocked() || !!root.querySelector?.('dialog[open]');
  function cancel() {
    if (!active) return;
    active = false;
    effects.destroy();
    if (frame !== undefined) clock.cancelAnimationFrame?.(frame);
    if (workspaceReveals.get(root) === cancel) workspaceReveals.delete(root);
  }
  function scrollPositions(target) {
    const scrollers = [root.scrollingElement];
    for (let parent = target.parentElement; parent && parent !== root.scrollingElement; parent = parent.parentElement) {
      const { overflowX, overflowY } = viewport.getComputedStyle(parent);
      if (/auto|scroll|hidden|overlay/.test(overflowX + ' ' + overflowY)) scrollers.push(parent);
    }
    return scrollers.filter(Boolean).map(element => ({
      element, left: element.scrollLeft, top: element.scrollTop,
    }));
  }
  function animate(positions) {
    // Let the browser resolve alignment, nested scrollers and scroll padding.
    // Rewind within the same frame so the first painted position is unchanged.
    const moves = positions.map(({ element, left, top }) => ({
      element, left, top, dx: element.scrollLeft - left, dy: element.scrollTop - top,
    })).filter(({ dx, dy }) => dx || dy);
    if (!moves.length) { cancel(); return; }
    function position(progress) {
      for (const { element, left, top, dx, dy } of moves) {
        element.scrollTo({ left: left + dx * progress, top: top + dy * progress, behavior: 'instant' });
      }
    }
    position(0);
    let began;
    function tick(time) {
      if (!active) return;
      if (blocked()) { cancel(); return; }
      began ??= time;
      const progress = Math.min(1, (time - began) / 280);
      position(1 - (1 - progress) ** 3);
      if (progress === 1) cancel();
      else frame = clock.requestAnimationFrame(tick);
    }
    frame = clock.requestAnimationFrame(tick);
  }
  function flush() {
    if (!active || started || blocked()) return;
    cancelLayout();
    cancelLayout = effects.afterLayout(() => {
      if (blocked()) return;
      const target = getTarget();
      if (!target || target.isConnected === false) { cancel(); return; }
      const smooth = typeof clock.requestAnimationFrame === 'function' &&
        viewport?.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
      const offset = parseFloat(viewport?.getComputedStyle?.(root.documentElement).scrollPaddingTop) || 0;
      const tooTall = target.getBoundingClientRect?.().height > viewport?.innerHeight - offset;
      const positions = smooth ? scrollPositions(target) : [];
      started = true;
      revealTarget(target, {
        scroll: { block: tooTall ? 'start' : block, inline: 'nearest', behavior: 'instant' },
        focus,
      });
      if (smooth) animate(positions);
      else cancel();
      onReveal(target);
    });
  }
  workspaceReveals.set(root, cancel);
  if (root.addEventListener) {
    effects.listen(root, 'close', flush, true);
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      effects.listen(root, type, () => { if (started) cancel(); }, { capture: true, passive: true });
    }
    effects.listen(root, 'beforetoggle', event => {
      if (started && event.target.localName === 'dialog' && event.newState === 'open') cancel();
    }, true);
  }
  flush();
  return { cancel, flush };
}
