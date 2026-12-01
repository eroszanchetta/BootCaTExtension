import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initRecoveryFeedback } from '../src/recovery-feedback.js';

function fixture() {
  const previous = Object.fromEntries(
    ['document', 'window', 'getComputedStyle'].map((key) => [key, globalThis[key]]),
  );
  const frames = new Map(),
    timers = new Map(),
    rows = new Map(),
    acknowledged = [],
    revealed = [];
  let next = 0,
    blocked = false;
  const button = Object.assign(new EventTarget(), { hidden: true });
  const panels = { 'documents-section': {}, 'attention-section': {} };
  const root = Object.assign(new EventTarget(), {
    documentElement: {},
    getElementById: (id) =>
      id === 'show-imported-document'
        ? button
        : id === 'review-section'
          ? { querySelector: () => ({}) }
          : panels[id],
  });
  globalThis.document = root;
  globalThis.window = { scrollBy() {} };
  globalThis.getComputedStyle = () => ({ scrollPaddingTop: '0' });
  const clock = {
    requestAnimationFrame(fn) {
      frames.set(++next, fn);
      return next;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    setTimeout(fn) {
      timers.set(++next, fn);
      return next;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  const feedback = initRecoveryFeedback({
    getRow: (url) => rows.get(url),
    isBlocked: () => blocked,
    onAcknowledged: (item) => acknowledged.push(item),
    clock,
  });
  function row(url) {
    const classes = new Set();
    const value = {
      isConnected: true,
      parentNode: { id: 'results' },
      classList: {
        toggle(name, enabled) {
          if (enabled) classes.add(name);
          else classes.delete(name);
        },
        contains: (name) => classes.has(name),
      },
      style: { setProperty() {}, removeProperty() {} },
      getBoundingClientRect: () => ({ top: 200 }),
      scrollIntoView() {
        revealed.push(value);
      },
      focus() {
        assert.fail('recovery must not take focus');
      },
    };
    rows.set(url, value);
    return value;
  }
  const frame = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((fn) => fn());
  };
  return {
    feedback,
    button,
    root,
    rows,
    row,
    frames,
    acknowledged,
    revealed,
    layout() {
      frame();
      frame();
    },
    block(value) {
      blocked = value;
    },
    click() {
      button.dispatchEvent(new Event('click'));
    },
    close() {
      root.dispatchEvent(new Event('close'));
    },
    destroy() {
      feedback.destroy();
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete globalThis[key];
        else globalThis[key] = value;
      }
    },
  };
}

test('automatic reveal retains the message; Show acknowledges once only after a successful deferred reveal of the current row', () => {
  const f = fixture();
  try {
    const old = f.row('a'),
      item = { url: 'a', urls: ['a', 'b'], tone: 'success' };
    f.row('b');
    f.feedback.show(item);
    f.layout();
    assert.deepEqual(f.revealed, [old]);
    assert.equal(f.acknowledged.length, 0);
    assert.equal(f.button.hidden, false);
    f.click();
    f.block(true);
    f.layout();
    assert.equal(f.acknowledged.length, 0);
    assert.equal(f.button.hidden, false);
    old.isConnected = false;
    const current = f.row('a');
    f.block(false);
    f.close();
    f.layout();
    assert.equal(f.revealed.at(-1), current);
    assert.deepEqual(f.acknowledged, [item]);
    assert.equal(f.button.hidden, true);
    assert.equal(current.classList.contains('recovery-success'), true);
    f.click();
    f.close();
    f.layout();
    assert.equal(f.acknowledged.length, 1);
  } finally {
    f.destroy();
  }
});

test('a missing or disconnected Show target is not acknowledged and can be retried after replacement', () => {
  const f = fixture();
  try {
    f.row('a');
    f.feedback.show({ url: 'a', tone: 'warning' });
    f.click();
    f.rows.get('a').isConnected = false;
    f.layout();
    assert.equal(f.acknowledged.length, 0);
    assert.equal(f.button.hidden, false);
    f.rows.delete('a');
    f.click();
    f.layout();
    assert.equal(f.acknowledged.length, 0);
    f.row('a');
    f.click();
    f.layout();
    assert.equal(f.acknowledged.length, 1);
    assert.equal(f.rows.get('a').classList.contains('recovery-attention'), true);
  } finally {
    f.destroy();
  }
});

test('new outcomes, recheck begin, group deletion and project teardown cancel stale Show actions and highlights', () => {
  const f = fixture();
  try {
    f.row('a');
    f.row('b');
    f.feedback.show({ url: 'a', tone: 'success' });
    f.click();
    f.feedback.show({ url: 'b', tone: 'warning' });
    f.layout();
    assert.equal(f.acknowledged.length, 0);
    assert.deepEqual(f.revealed, [f.rows.get('b')]);
    f.click();
    const queued = [...f.frames.values()];
    f.feedback.begin({ clearHighlights: true });
    queued.forEach((fn) => fn());
    f.layout();
    assert.equal(f.acknowledged.length, 0);
    assert.equal(f.button.hidden, true);
    assert.equal(f.rows.get('b').classList.contains('recovery-attention'), false);
    f.feedback.show({ url: 'a', urls: ['a', 'b'], tone: 'success' });
    f.click();
    f.feedback.forget('b');
    f.layout();
    assert.equal(f.acknowledged.length, 0);
    assert.equal(f.button.hidden, true);
    f.feedback.show({ url: 'a', tone: 'success' });
    f.click();
    f.feedback.destroy();
    f.layout();
    f.close();
    assert.equal(f.acknowledged.length, 0);
    assert.equal(f.button.hidden, true);
  } finally {
    f.destroy();
  }
});

test('a later document outcome preserves earlier row highlights until recheck clearing or normal expiry', () => {
  const f = fixture();
  try {
    const a = f.row('a'),
      b = f.row('b');
    f.feedback.show({ url: 'a', tone: 'success' });
    f.layout();
    f.feedback.show({ url: 'b', tone: 'warning' });
    f.layout();
    assert.equal(a.classList.contains('recovery-success'), true);
    assert.equal(b.classList.contains('recovery-attention'), true);
    f.feedback.begin({ clearHighlights: true });
    assert.equal(a.classList.contains('recovery-success'), false);
    assert.equal(b.classList.contains('recovery-attention'), false);
  } finally {
    f.destroy();
  }
});
