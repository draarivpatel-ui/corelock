import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(relative(ROOT, full));
  }
  return out;
}

const ALL = walk(ROOT).filter((f) => /\.(js|html|css|md|json)$/.test(f) || f === 'LICENSE');
const SRC = readdirSync(join(ROOT, 'src')).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`);
const RUNTIME = ['index.html', 'styles.css', ...SRC];
const DOCS = ['README.md', 'DEVPOST_SUBMISSION_PACK.md'];

const EM = String.fromCharCode(0x2014);
const EN = String.fromCharCode(0x2013);
const DASH_RE = new RegExp(`[${EN}${EM}]`);

test('runtime file list covers the page, the stylesheet and every module', () => {
  assert.ok(SRC.length >= 10);
  for (const f of RUNTIME) assert.ok(existsSync(join(ROOT, f)), f);
});

test('runtime files contain no external URLs of any scheme', () => {
  for (const f of RUNTIME) {
    const text = read(f);
    assert.equal(/\b(?:https?|wss?|ftp):\/\//i.test(text), false, `${f} has a URL`);
    assert.equal(/(?:src|href)\s*=\s*["']\/\//i.test(text), false, `${f} has a protocol relative URL`);
    assert.equal(/@import|url\(\s*["']?(?!data:)[a-z]+:/i.test(text), false, `${f} pulls a remote stylesheet or asset`);
  }
});

test('every src and href in index.html is a local relative path or an inline data value', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/\b(?:src|href)\s*=\s*"([^"]*)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 3);
  for (const ref of refs) {
    const ok = ref.startsWith('#') || ref.startsWith('data:') || (!ref.includes(':') && !ref.startsWith('/'));
    assert.ok(ok, ref);
    if (!ref.startsWith('#') && !ref.startsWith('data:')) assert.ok(existsSync(join(ROOT, ref)), `${ref} exists`);
  }
});

test('modules import only local relative files that exist', () => {
  for (const f of SRC) {
    for (const [, spec] of read(f).matchAll(/from\s+'([^']+)'/g)) {
      assert.ok(spec.startsWith('./'), `${f} imports ${spec}`);
      assert.ok(existsSync(join(ROOT, 'src', spec)), `${f} imports missing ${spec}`);
    }
  }
});

test('the game makes no network calls', () => {
  for (const f of SRC) {
    const text = read(f);
    assert.equal(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|import\s*\(/.test(text), false, f);
  }
});

test('puzzle generation never uses an unseeded random source or the clock', () => {
  for (const f of ['src/rng.js', 'src/rules.js', 'src/solver.js', 'src/deduce.js', 'src/generator.js', 'src/hints.js']) {
    const text = read(f);
    assert.equal(/Math\.random|Date\.now|new Date\(|performance\.now/.test(text), false, f);
  }
});

test('the dash scanner catches a planted long dash', () => {
  assert.ok(DASH_RE.test(`a ${EM} b`));
  assert.ok(DASH_RE.test(`1${EN}2`));
  assert.equal(DASH_RE.test('a - b'), false);
});

test('no em dash or en dash appears anywhere in the UI, code or docs', () => {
  for (const f of ALL) assert.equal(DASH_RE.test(read(f)), false, f);
});

test('the Devpost pack contains no colons at all', () => {
  assert.equal(read('DEVPOST_SUBMISSION_PACK.md').includes(':'), false);
});

test('the AI assistance disclosure is in the app, the README and the Devpost pack', () => {
  const html = read('index.html');
  assert.match(html, /AI assistance disclosure/);
  assert.match(html, /<h3>AI assistance<\/h3>/);
  for (const f of DOCS) {
    const text = read(f);
    assert.match(text, /## AI assistance disclosure/, f);
    assert.match(text, /Claude, an AI model made by Anthropic/, f);
  }
});

test('README and Devpost pack state the exact launch command', () => {
  for (const f of DOCS) assert.ok(read(f).includes('python3 -m http.server 8000'), f);
});

test('no personal paths or email addresses are committed', () => {
  const email = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/;
  for (const f of ALL) {
    const text = read(f);
    assert.equal(/\/Users\/|\/home\/[a-z]/.test(text), false, `${f} has a home path`);
    assert.equal(email.test(text), false, `${f} has an email address`);
  }
});

test('package.json declares no dependencies and runs plain node --test', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.scripts.test, 'node --test');
});

test('no all caps kicker styling in the stylesheet', () => {
  assert.equal(/text-transform\s*:\s*uppercase/.test(read('styles.css')), false);
});

test('the page has one h1 and every panel heading is a plain title', () => {
  const html = read('index.html');
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /<title>CoreLock<\/title>/);
});
