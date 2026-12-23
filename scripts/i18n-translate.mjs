#!/usr/bin/env node
// Translate i18n/en/*.json into every locale with Antigravity (agy). Gemini 4 Hydrogen (XHigh) is
// the translator. Gemini 4 Neon (High) takes only large calls: a batch holding a string longer than
// LARGE_TEXT characters, such as a full store description. Every line comes from one of these models. This script only moves text around
// and runs the mechanical checks in scripts/i18n.mjs; a line that fails goes back to the model.
//
//   node scripts/i18n-translate.mjs glossary [tags...]   draft i18n/glossary/<tag>.md
//   node scripts/i18n-translate.mjs app [tags...]        draft + native-editor pass for app.json
//   node scripts/i18n-translate.mjs store [tags...]      draft + native-editor pass for store.json
//   node scripts/i18n-translate.mjs fix [tags...]        send failing lines back until checks pass
//
// Options: --keys a,b,c   only these keys (new or changed English lines)
//          --jobs N       parallel agy runs (default 4)
//          --log FILE     JSONL log of every call: locale, step, model, conversation id
// No tag means every locale except English. Needs `agy` signed in.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEEP_WORDS, catalog, checkLocale, locales } from './i18n.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const I18N = path.join(ROOT, 'i18n');
export const MODEL = 'Gemini 4 Hydrogen (XHigh)';
export const LARGE_MODEL = 'Gemini 4 Neon (High)';
const LARGE_TEXT = 1500;

/** Neon for a batch with a long text in it, Hydrogen for everything else. */
function modelFor(texts) {
  const longest = Math.max(0, ...texts.flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v ?? {}))).map((s) => String(s).length));
  return longest > LARGE_TEXT ? LARGE_MODEL : MODEL;
}
const AGY = process.env.AGY_BIN || 'agy';
const CHUNK = 60;

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const JOBS = Number(opt('jobs', '4'));
const ONLY_KEYS = opt('keys', '')?.split(',').filter(Boolean);
const LOG = opt('log', path.join(ROOT, '.output', 'i18n-translate.jsonl'));
const [cmd, ...tagArgs] = args;

const ALL = locales().filter((l) => l.tag !== 'en');
const targets = tagArgs.length ? ALL.filter((l) => tagArgs.includes(l.tag)) : ALL;

function readJson(p, fallback = {}) {
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback;
}
function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
}
function log(entry) {
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

/** One agy run in print mode, plan mode (no tools), JSON output. Resolves the model's text. */
// Without this line, Hydrogen in plan mode writes an implementation_plan.md instead of answering.
const DIRECT = 'This is a direct writing request, not a coding task. Do not create files, plans or artifacts and do not use tools. Answer in your reply only.\n\n';

function agy(prompt, meta, model = MODEL) {
  meta = { ...meta, model };
  prompt = DIRECT + prompt;
  return new Promise((resolve, reject) => {
    const child = spawn(AGY, ['--mode', 'plan', '--model', model, '--output-format', 'json', '-p', prompt], {
      cwd: fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'uzero-i18n-')),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => {
      let parsed;
      try {
        parsed = JSON.parse(out);
      } catch {
        log({ ...meta, ok: false, code, error: (err || out).slice(0, 500) });
        reject(new Error(`agy exit ${code}: ${(err || out).slice(0, 300)}`));
        return;
      }
      log({ ...meta, ok: parsed.status === 'SUCCESS', conversation: parsed.conversation_id, usage: parsed.usage, error: parsed.error || undefined });
      if (parsed.status !== 'SUCCESS') reject(new Error(`agy status ${parsed.status}: ${String(parsed.error || parsed.response || err).slice(0, 300)}`));
      else resolve(String(parsed.response ?? ''));
    });
  });
}

/** First JSON object in the model's reply. */
function jsonFrom(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error(`no JSON in reply: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(start, end + 1));
}

async function retry(fn, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (/quota|exhausted|rate.?limit|429/i.test(String(e))) throw e;
    }
  }
  throw last;
}

async function pool(items, fn) {
  const queue = [...items];
  const failures = [];
  await Promise.all(Array.from({ length: Math.max(1, JOBS) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      try {
        await fn(item);
      } catch (e) {
        failures.push(`${item.tag ?? item}: ${e.message}`);
        if (/quota|exhausted|rate.?limit|429/i.test(String(e))) queue.length = 0;
      }
    }
  }));
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}

function chunks(obj, size = CHUNK) {
  const entries = Object.entries(obj);
  const out = [];
  for (let i = 0; i < entries.length; i += size) out.push(Object.fromEntries(entries.slice(i, i + size)));
  return out;
}

const glossaryPath = (tag) => path.join(I18N, 'glossary', `${tag}.md`);
const contextFor = (file) => readJson(path.join(I18N, file === 'app' ? 'context.json' : 'store.context.json'));

function pluralNote(tag) {
  const forms = new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
  return `Plural messages are JSON objects. In ${tag} each one must have exactly these keys: ${forms.join(', ')}.`;
}

const VOICE = `Voice: write like a native speaker who writes app interfaces for a living. Short, plain, friendly, direct.
Humanize: no word-for-word calques of English, no stiff or bureaucratic register, no filler, no invented facts.
Use the terms the browser and the operating system already use in this language for their own menus and settings
(for example Safari's "Allow in Private Browsing" and "Extensions", Chrome's "side panel").
Address the user the way popular apps in this language do. Avoid gendered forms for the user where the language allows.
Never use em dashes or en dashes. Never use words meaning "donate".`;

const RULES = `Hard rules:
- Keep every {placeholder} exactly as written, same name, same braces. Never translate what is inside braces.
- Keep these exactly as written when the English has them: ${KEEP_WORDS.join(', ')}. Also keep email addresses, URLs and keyboard shortcuts.
- Keep line breaks (\\n), bullet characters and the order of sections.
- Uzero is the product name. Never translate or decline it in a way that changes its spelling.`;

async function glossary(l) {
  const en = fs.readFileSync(path.join(I18N, 'glossary', 'en.md'), 'utf8');
  const sample = Object.fromEntries(Object.entries(catalog('en')).slice(0, 80));
  const prompt = `You are a native ${l.name} (${l.tag}) software localizer. Build the translation glossary for the browser extension Uzero.

${en}

Sample UI strings for tone:
${JSON.stringify(sample, null, 1)}

${VOICE}

Reply with Markdown only, no preamble: first a line "Register: ..." describing the form of address and tone you chose for ${l.tag}, then one table with columns | English | ${l.tag} | keep EN | note | covering every term above.`;
  const text = await retry(() => agy(prompt, { locale: l.tag, step: 'glossary' }));
  const body = text.replace(/^```(?:markdown)?\n?|\n?```\s*$/g, '').trim();
  fs.mkdirSync(path.dirname(glossaryPath(l.tag)), { recursive: true });
  fs.writeFileSync(glossaryPath(l.tag), `# ${l.name} (${l.tag})\n\nAI generated with ${MODEL} through Antigravity.\n\n${body}\n`);
  console.log(`${l.tag}: glossary`);
}

function sourceFor(file) {
  const en = catalog('en', file);
  return ONLY_KEYS?.length ? Object.fromEntries(Object.entries(en).filter(([k]) => ONLY_KEYS.includes(k))) : en;
}

async function draft(l, file) {
  const src = sourceFor(file);
  const ctx = contextFor(file);
  const gloss = fs.existsSync(glossaryPath(l.tag)) ? fs.readFileSync(glossaryPath(l.tag), 'utf8') : '';
  const out = catalog(l.tag, file);
  // Resume: without --keys, lines already drafted are kept (a quota stop leaves a partial file).
  const todo = ONLY_KEYS?.length ? src : Object.fromEntries(Object.entries(src).filter(([k]) => out[k] === undefined));
  for (const part of chunks(todo)) {
    const notes = Object.fromEntries(Object.keys(part).filter((k) => ctx[k]).map((k) => [k, ctx[k]]));
    const prompt = `Translate these UI strings of the browser extension Uzero from English into ${l.name} (${l.tag}).
Uzero lets people choose the order of their signed-in Google accounts, pin a default account for Google links, switch a tab to another account, and reorder Google's own /u/0, /u/1 numbers with a guided sign-out and sign-in.

Glossary (follow it):
${gloss}

Notes on where each string shows:
${JSON.stringify(notes, null, 1)}

${VOICE}
${RULES}
${pluralNote(l.tag)}

Reply with one JSON object only, same keys, translated values:
${JSON.stringify(part, null, 1)}`;
    const reply = await retry(async () => jsonFrom(await agy(prompt, { locale: l.tag, step: `draft-${file}` }, modelFor(Object.values(part)))));
    for (const k of Object.keys(part)) if (reply[k] !== undefined) out[k] = reply[k];
    writeJson(path.join(I18N, l.tag, `${file}.json`), orderLike(catalog('en', file), out));
  }
  console.log(`${l.tag}: ${file} drafted`);
}

/** Native-editor pass: the model rereads its own draft beside the English and rewrites what sounds translated. */
async function edit(l, file) {
  const src = sourceFor(file);
  const ctx = contextFor(file);
  const gloss = fs.existsSync(glossaryPath(l.tag)) ? fs.readFileSync(glossaryPath(l.tag), 'utf8') : '';
  const out = catalog(l.tag, file);
  let changed = 0;
  for (const part of chunks(src)) {
    const pairs = Object.fromEntries(Object.keys(part).map((k) => [k, { en: part[k], [l.tag]: out[k], note: ctx[k] }]));
    const prompt = `You are a native ${l.name} (${l.tag}) editor for app interfaces. Below are English UI strings of the browser extension Uzero with their current ${l.tag} translation.
Read each translation as a ${l.tag} user would. Rewrite every line that sounds machine translated, stiff, too long for its place, inconsistent with the glossary, or unnatural, so it reads as if a native ${l.tag} writer wrote it first. Keep the meaning. Leave good lines alone.

Glossary:
${gloss}

${VOICE}
${RULES}
${pluralNote(l.tag)}

Reply with one JSON object only: keys are the strings you rewrote, values are the new ${l.tag} text (same shape as the current value). Reply {} if every line is good.
${JSON.stringify(pairs, null, 1)}`;
    const reply = await retry(async () => jsonFrom(await agy(prompt, { locale: l.tag, step: `edit-${file}` }, modelFor(Object.values(part)))));
    for (const [k, v] of Object.entries(reply)) {
      if (k in part) {
        out[k] = v;
        changed++;
      }
    }
    writeJson(path.join(I18N, l.tag, `${file}.json`), orderLike(catalog('en', file), out));
  }
  console.log(`${l.tag}: ${file} edited, ${changed} line(s) rewritten`);
}

/** Send lines that fail the checks back to the model with the problem, up to three rounds. */
async function fix(l, file) {
  for (let round = 1; round <= 3; round++) {
    const problems = checkLocale(l.tag, file);
    if (!problems.length) {
      console.log(`${l.tag}: ${file} passes`);
      return;
    }
    const en = catalog('en', file);
    const out = catalog(l.tag, file);
    const bad = {};
    for (const p of problems) {
      const token = p.replace(/^[^:]+: (missing )?/, '').split(' ')[0];
      const key = token in en ? token : token.replace(/\.[a-z]+$/, '');
      if (!(key in en)) continue;
      (bad[key] ??= { en: en[key], current: out[key] ?? null, problems: [] }).problems.push(p.replace(`${l.tag}: `, ''));
    }
    const extra = problems.filter((p) => p.includes('is not in English')).map((p) => p.split(' ')[1]);
    for (const k of extra) delete out[k];
    if (!Object.keys(bad).length) {
      writeJson(path.join(I18N, l.tag, `${file}.json`), orderLike(en, out));
      continue;
    }
    const prompt = `These ${l.name} (${l.tag}) UI strings of the browser extension Uzero fail automatic checks. Fix each one so it passes, keeping natural native ${l.tag}.
${VOICE}
${RULES}
${pluralNote(l.tag)}

Reply with one JSON object only: key to fixed ${l.tag} value (string, or plural object).
${JSON.stringify(bad, null, 1)}`;
    const reply = await retry(async () => jsonFrom(await agy(prompt, { locale: l.tag, step: `fix-${file}`, round }, modelFor(Object.values(bad).map((b) => b.en)))));
    for (const [k, v] of Object.entries(reply)) if (k in en) out[k] = v;
    writeJson(path.join(I18N, l.tag, `${file}.json`), orderLike(en, out));
  }
  const left = checkLocale(l.tag, file);
  if (left.length) throw new Error(`still failing after 3 rounds:\n  ${left.join('\n  ')}`);
}

function orderLike(en, out) {
  return Object.fromEntries(Object.keys(en).filter((k) => k in out).map((k) => [k, out[k]]));
}

// Each language records which steps finished, so a rerun after a quota stop skips them.
const donePath = path.join(I18N, '.progress.json');
const progress = readJson(donePath);
async function once(l, step, fn) {
  if (!ONLY_KEYS?.length && progress[l.tag]?.includes(step)) return;
  await fn();
  if (!ONLY_KEYS?.length) {
    const now = readJson(donePath);
    now[l.tag] = [...new Set([...(now[l.tag] ?? []), step])];
    writeJson(donePath, now);
  }
}

const steps = {
  glossary: (l) => glossary(l),
  app: async (l) => {
    await once(l, 'draft-app', () => draft(l, 'app'));
    await once(l, 'edit-app', () => edit(l, 'app'));
    await fix(l, 'app');
  },
  store: async (l) => {
    await once(l, 'draft-store', () => draft(l, 'store'));
    await once(l, 'edit-store', () => edit(l, 'store'));
    await fix(l, 'store');
  },
  fix: async (l) => { await fix(l, 'app'); await fix(l, 'store'); },
};

if (!steps[cmd]) {
  console.error('Usage: node scripts/i18n-translate.mjs glossary|app|store|fix [tags...] [--keys a,b] [--jobs N]');
  process.exit(2);
}
await pool(targets, steps[cmd]);
