import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUIEffects, createHighlights, revealTarget } from '../src/ui-effects.js';
import { dialogDecision } from '../src/dialog-session.js';

function fixture() {
  let time = 0, next = 0;
  const timers = new Map(), frames = new Map();
  const clock = { setTimeout(fn, delay) { timers.set(++next, { fn, at: time + delay }); return next; }, clearTimeout(id) { timers.delete(id); }, requestAnimationFrame(fn) { frames.set(++next, fn); return next; }, cancelAnimationFrame(id) { frames.delete(id); } };
  function tick(ms) { time += ms; for (const [id, timer] of [...timers]) if (timer.at <= time) { timers.delete(id); timer.fn(); } }
  function frame() { const queued = [...frames.values()]; frames.clear(); for (const fn of queued) fn(); }
  return { clock, timers, frames, tick, frame, now: () => time };
}
function target() {
  const classes = new Set(), properties = new Map();
  return { isConnected: true, classList: { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }, contains: name => classes.has(name) }, style: { setProperty: (key, value) => properties.set(key, value), removeProperty: key => properties.delete(key), getPropertyValue: key => properties.get(key) || '' } };
}

test('UI teardown cancels nested layout work, timers and listeners, including already queued callbacks', () => {
  const f = fixture(), effects = createUIEffects({ clock: f.clock }), node = new EventTarget(); let calls = 0;
  effects.listen(node, 'click', () => calls++); node.dispatchEvent(new Event('click'));
  effects.afterLayout(() => calls++); f.frame();
  const queued = [...f.frames.values()]; effects.later(() => calls++, 10);
  effects.destroy(); node.dispatchEvent(new Event('click')); queued.forEach(fn => fn()); f.tick(20);
  assert.equal(calls, 1); assert.equal(f.frames.size, 0); assert.equal(f.timers.size, 0);
  effects.afterLayout(() => calls++); effects.later(() => calls++, 1); assert.equal(calls, 1);
});
test('repeated highlights replace tones and timers; replacement rows inherit remaining lifetime and teardown clears both nodes', () => {
  const f = fixture(), effects = createUIEffects({ clock: f.clock }); let row = target(); const first = row;
  const highlights = createHighlights({ getTarget: () => row, classes: ['success', 'attention'], effects, now: f.now, durationProperty: '--duration' });
  highlights.show('url', 'success'); f.tick(1000); highlights.show('url', 'attention');
  assert.equal(row.classList.contains('success'), false); assert.equal(f.timers.size, 1);
  f.tick(1000); row = target(); highlights.apply(row, 'url');
  assert.equal(row.style.getPropertyValue('--duration'), '1000ms'); assert.equal(first.classList.contains('attention'), false);
  f.tick(1000); assert.equal(row.classList.contains('attention'), false); assert.equal(row.style.getPropertyValue('--duration'), '');
  highlights.show('url', 'success'); const second = row; row = target(); highlights.apply(row, 'url');
  effects.destroy(); highlights.destroy(); assert.equal(second.classList.contains('success'), false); assert.equal(row.classList.contains('success'), false);
  highlights.show('url', 'success'); assert.equal(f.timers.size, 0);
});
test('reveal focus is explicit and disconnected rows cannot scroll or take focus', () => {
  const calls = [], row = { scrollIntoView: value => calls.push(['scroll', value]), focus: value => calls.push(['focus', value]) };
  revealTarget(row); assert.equal(calls.length, 1);
  revealTarget(row, { focus: true }); assert.deepEqual(calls.at(-1), ['focus', { preventScroll: true }]);
  row.isConnected = false; assert.equal(revealTarget(row, { focus: true }), false); assert.equal(calls.length, 3);
});
test('dialog decision removes session listeners and custom cleanup on failed opening', async () => {
  const dialog = new EventTarget(); let cleanups = 0;
  dialog.returnValue = 'confirm'; dialog.showModal = () => { throw new Error('Unavailable'); };
  await assert.rejects(dialogDecision(dialog, { cleanup: () => cleanups++ }), /Unavailable/);
  assert.equal(dialog.returnValue, 'cancel'); dialog.dispatchEvent(new Event('close')); assert.equal(cleanups, 1);
});
