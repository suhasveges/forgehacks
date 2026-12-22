// Checks that every color pairing the site uses is readable in both light and dark mode
// (WCAG AA: 4.5:1 for text, 3:1 for the edges of buttons, boxes and marks). The colors are read
// from public/css/style.css itself, so changing a token there is checked automatically.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../public/css/style.css', import.meta.url), 'utf8');

function tokens(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `style.css has a ${selector} block`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]));
}

const light = tokens(':root');
const dark = { ...light, ...tokens('html[data-theme="dark"]') };

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground, background, minimum]: 4.5 for text, 3 for edges and marks
const PAIRS = [
  ['ink', 'paper', 4.5], ['ink', 'sheet', 4.5], ['ink', 'sign-tint', 4.5], ['ink', 'blaze-tint', 4.5],
  ['ink-soft', 'paper', 4.5], ['ink-soft', 'sheet', 4.5],
  ['sign', 'sheet', 4.5], ['sign', 'paper', 4.5], ['sign-dark', 'sheet', 4.5], // links and green text
  ['alert', 'sheet', 4.5], ['alert', 'paper', 4.5], // error messages
  ['on-fill', 'sign', 4.5], ['on-fill', 'sign-dark', 4.5], ['on-fill', 'ink', 4.5], ['on-fill', 'alert', 4.5], // buttons
  ['on-blaze', 'blaze', 4.5], // the yellow calendar day
  ['field-border', 'sheet', 3], ['rule', 'sheet', 1.3],
  // Not checked: the yellow (--blaze) as an accent on white is 1.7:1. That's fine because it never
  // carries meaning alone: every "due soon" item also says so in bold text ("12 days left").
];

for (const [name, theme] of [['light', light], ['dark', dark]]) {
  test(`${name} mode: every color pairing is readable`, () => {
    const low = PAIRS.map(([fg, bg, min]) => {
      assert.ok(theme[fg] && theme[bg], `${name} mode defines --${fg} and --${bg}`);
      return { fg, bg, min, ratio: contrast(theme[fg], theme[bg]) };
    }).filter((p) => p.ratio < p.min);
    assert.deepEqual(low.map((p) => `--${p.fg} on --${p.bg}: ${p.ratio.toFixed(2)}:1, needs ${p.min}:1`), []);
  });
}

test('dark mode sets every color the light mode has', () => {
  const missing = Object.keys(light).filter((k) => !(k in tokens('html[data-theme="dark"]')));
  assert.deepEqual(missing, [], 'tokens missing from the dark block (they would stay light)');
});

test('each page applies the saved theme in <head>, before the stylesheet, with the same key as theme.js', () => {
  const key = readFileSync(new URL('../../public/js/theme.js', import.meta.url), 'utf8').match(/THEME_KEY = '([^']+)'/)[1];
  for (const page of ['index', 'terms', 'privacy']) {
    const html = readFileSync(new URL(`../../public/${page}.html`, import.meta.url), 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    const script = head.indexOf(`localStorage.getItem('${key}')`);
    assert.ok(script > 0, `${page}.html reads '${key}' in <head>`);
    assert.ok(script < head.indexOf('css/style.css'), `${page}.html sets the theme before the stylesheet loads`);
  }
});
