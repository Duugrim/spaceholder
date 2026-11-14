/**
 * Smoke tests for the floating status text. Plain Node, no Foundry globals needed:
 *   node module/helpers/status-toast.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import {
  TOAST_DURATION_MS,
  TOAST_FILL,
  TOAST_FONT_SIZE,
  ToastStack,
  buildStatusToast,
  statusToastText,
} from './status-toast.mjs';

let failed = 0;

function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

const anchors = { CENTER: 0, BOTTOM: 1, TOP: 2, LEFT: 3, RIGHT: 4 };
const token = { center: { x: 500, y: 300 }, height: 100, anchors };

// Text
assert('gained: plus and the name', statusToastText(true, 'Движется') === '+ Движется');
assert('lost: minus sign and the name', statusToastText(false, 'Движется') === '− Движется');
assert('the name is trimmed, a missing one does not print «undefined»',
  statusToastText(true, '  В укрытии ') === '+ В укрытии' && statusToastText(true, undefined) === '+ ');

// Place
const on = buildStatusToast({ enabled: true, name: 'Движется', ...token });
const off = buildStatusToast({ enabled: false, name: 'Движется', ...token });
assert('gained text starts above the token, centred on it', on.origin.x === 500 && on.origin.y < 300 - 50, on.origin);
assert('lost text starts below the token', off.origin.x === 500 && off.origin.y > 300 + 50, off.origin);
assert('gained text sits on top of the origin and rises', on.options.anchor === anchors.TOP && on.options.direction === anchors.TOP);
assert('lost text hangs from the origin and sinks', off.options.anchor === anchors.BOTTOM && off.options.direction === anchors.BOTTOM);
assert('the text starts outside the portrait (4 px off the edge)', on.origin.y === 300 - 50 - 4 && off.origin.y === 300 + 50 + 4, [on.origin, off.origin]);
assert('travel is half the token height, but not less than 36 px',
  on.options.distance === 50
  && buildStatusToast({ enabled: true, name: 'x', ...token, height: 40 }).options.distance === 36);

// Look
assert('small, not the stock 28 px', on.options.fontSize === TOAST_FONT_SIZE && TOAST_FONT_SIZE < 28);
assert('gained is brighter than lost', on.options.fill === TOAST_FILL.gained && off.options.fill === TOAST_FILL.lost
  && TOAST_FILL.gained > TOAST_FILL.lost);
assert('shorter than the stock 2 s', on.options.duration === TOAST_DURATION_MS && TOAST_DURATION_MS < 2000);
assert('no random jitter (stacking replaces it)', !('jitter' in on.options));

// Stack
const line0 = buildStatusToast({ enabled: true, name: 'a', ...token, line: 0 });
const line2 = buildStatusToast({ enabled: true, name: 'b', ...token, line: 2 });
assert('later lines of a gained stack go further up', line2.origin.y < line0.origin.y, [line0.origin.y, line2.origin.y]);
const lost2 = buildStatusToast({ enabled: false, name: 'b', ...token, line: 2 });
assert('later lines of a lost stack go further down', lost2.origin.y > off.origin.y);
assert('lines are a font size and a bit apart', Math.abs(line0.origin.y - buildStatusToast({ enabled: true, name: 'b', ...token, line: 1 }).origin.y)
  > TOAST_FONT_SIZE);
assert('the UI scale scales the gap', buildStatusToast({ enabled: true, name: 'a', ...token, line: 1, uiScale: 2 }).origin.y
  < buildStatusToast({ enabled: true, name: 'a', ...token, line: 1, uiScale: 1 }).origin.y);

const stack = new ToastStack(700);
assert('first claim is line 0', stack.claim('t1:on', 1000) === 0);
assert('a claim in the window goes to the next line', stack.claim('t1:on', 1300) === 1 && stack.claim('t1:on', 1600) === 2);
assert('another token or direction has its own stack', stack.claim('t2:on', 1600) === 0 && stack.claim('t1:off', 1600) === 0);
assert('the stack empties after the window', stack.claim('t1:on', 5000) === 0);
assert('a claim after only part of the stack expired counts the rest only', (() => {
  const s = new ToastStack(700);
  s.claim('k', 0);
  s.claim('k', 500);
  return s.claim('k', 800) === 1;
})());

assert('a gained status starts above what stands on the token',
  buildStatusToast({ enabled: true, name: 'x', ...token, above: 50 }).origin.y === on.origin.y - 50);
assert('a lost status goes down and does not care', buildStatusToast({ enabled: false, name: 'x', ...token, above: 50 }).origin.y === off.origin.y);

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nall passed');
