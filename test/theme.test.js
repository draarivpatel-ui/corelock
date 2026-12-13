import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Reads the shipped stylesheet itself, so the test fails if a token changes.
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function tokens(selectorPattern) {
  const re = new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`);
  const m = css.match(re);
  assert.ok(m, `missing block ${selectorPattern}`);
  const out = {};
  for (const [, name, value] of m[1].matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) out[name] = value;
  return out;
}

function luminance(hex) {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = ch.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const THEMES = {
  dark: tokens(':root,\\s*:root\\[data-theme="dark"\\]'),
  light: tokens(':root\\[data-theme="light"\\]'),
};

// Every foreground and background pair the stylesheet actually uses for text or glyphs.
const PAIRS = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['text', 'surface-2'],
  ['text', 'empty-bg'],
  ['muted', 'bg'],
  ['muted', 'surface'],
  ['muted', 'surface-2'],
  ['accent-text', 'surface'],
  ['accent-text', 'bg'],
  ['primary-fg', 'primary-bg'],
  ['btn-fg', 'btn-bg'],
  ['fuel-fg', 'fuel-bg'],
  ['cool-fg', 'cool-bg'],
  ['danger', 'surface'],
  ['danger', 'bg'],
  ['good', 'surface'],
  ['link-fg', 'link-bg'],
];

test('the contrast formula matches known WCAG values', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff') * 100) / 100, 21);
  assert.equal(contrast('#777777', '#777777'), 1);
  assert.ok(Math.abs(contrast('#767676', '#ffffff') - 4.54) < 0.01);
});

test('both themes define the same complete set of colour tokens', () => {
  const darkKeys = Object.keys(THEMES.dark).sort();
  const lightKeys = Object.keys(THEMES.light).sort();
  assert.deepEqual(darkKeys, lightKeys);
  for (const [fg, bg] of PAIRS) {
    assert.ok(THEMES.dark[fg] && THEMES.dark[bg], `${fg} or ${bg} missing`);
  }
});

for (const theme of Object.keys(THEMES)) {
  for (const [fg, bg] of PAIRS) {
    test(`${theme} theme: --${fg} on --${bg} reaches 7:1 (WCAG AAA)`, () => {
      const ratio = contrast(THEMES[theme][fg], THEMES[theme][bg]);
      assert.ok(ratio >= 7, `${theme} ${fg} ${THEMES[theme][fg]} on ${bg} ${THEMES[theme][bg]} is ${ratio.toFixed(2)}:1`);
    });
  }
}

// Conflict cells lay translucent black stripes over the rod colour, under the glyph
// and the "!" mark. Composite the stripe and check the darkest part still reaches 7:1.
function darken(hex, alpha) {
  return `#${[1, 3, 5]
    .map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - alpha)).toString(16).padStart(2, '0'))
    .join('')}`;
}

const conflictRule = css.match(/\.cell\.conflict\s*\{([^}]*)\}/);
const stripeAlpha = Number((conflictRule ? conflictRule[1] : '').match(/rgba\(0,\s*0,\s*0,\s*([0-9.]+)\)/)?.[1]);

test('conflict stripes are found in the stylesheet', () => {
  assert.ok(stripeAlpha > 0 && stripeAlpha < 1, `stripe alpha ${stripeAlpha}`);
});

for (const theme of Object.keys(THEMES)) {
  for (const [fg, bg] of [['fuel-fg', 'fuel-bg'], ['cool-fg', 'cool-bg']]) {
    test(`${theme} theme: --${fg} over a striped conflict cell still reaches 7:1`, () => {
      const ratio = contrast(THEMES[theme][fg], darken(THEMES[theme][bg], stripeAlpha));
      assert.ok(ratio >= 7, `${ratio.toFixed(2)}:1`);
    });
  }
}

test('stylesheet uses no raw hex colours outside the theme token blocks', () => {
  const outside = css
    .replace(/:root,\s*:root\[data-theme="dark"\]\s*\{[^}]*\}/, '')
    .replace(/:root\[data-theme="light"\]\s*\{[^}]*\}/, '');
  assert.equal(outside.match(/#[0-9a-fA-F]{3,8}\b/g), null);
});
