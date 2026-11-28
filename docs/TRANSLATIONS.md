# Translations

Uzero ships in 15 languages. English is the source. The other 14 are AI generated with Google
Gemini models through Antigravity, and every place that shows a translation says so.
People report a line that reads wrong through the "Report a mistranslation" link in Settings or in
the Safari app, which opens a prefilled [mistranslation issue](https://github.com/anvilnine/uzero/issues/new?template=mistranslation.yml).

## One table for every code base

All text lives in `i18n/`. Nothing else holds user-facing strings.

```
i18n/
  locales.json        the shipped languages: tag, native name, _locales folder, .lproj name
  en/app.json         every string in the extension, its manifest and the Safari container app
  en/store.json       store listing text for Chrome, Edge, Firefox and the App Store
  <tag>/app.json      one translation per language, same keys
  <tag>/store.json
  context.json        a note per app key: where it shows and how much room it has
  store.context.json  the same for store keys
  glossary/<tag>.md   the fixed word for each product term in that language
```

| Code base | How it gets the strings |
|---|---|
| Extension pages (popup, Settings, reorder, side panel, Safari overlay) | `src/lib/i18n.ts` imports `i18n/<tag>/app.json`. English is bundled, other languages load on demand. |
| Manifest name, description, shortcut names | `wxt.config.ts` adds `_locales/<folder>/messages.json` to every build from the `manifest.*` keys. They follow the browser language. |
| Safari container app (Mac, iPhone, iPad) | `scripts/i18n.mjs generate` writes `safari/Shared (App)/Resources/Strings.js` from the `safariApp.*` keys and `InfoPlist.xcstrings` for the language list. Every WXT build runs it, including `scripts/safari-build.sh`. |
| Store listings | Copied by hand from `i18n/<tag>/store.json` into each store dashboard. Each non-English listing ends with the `store.aiNotice` line. |

The Language setting in Settings stores `auto` (follow the browser) or a tag. Pages read it before
they render, and every open Uzero page reloads when it changes.

## Adding or changing a string

1. Add the key to `i18n/en/app.json` and a note to `i18n/context.json`.
2. Use it with `t('area.name', { placeholder })`. Whole sentences only, named placeholders, and a
   plural object (`{ "one": "...", "other": "..." }` with `{count}`) for anything counted.
3. Translate the new or changed keys:

   ```bash
   node scripts/i18n-translate.mjs app --keys area.name,area.other
   ```

4. `pnpm i18n:check` must pass. CI runs it. It fails on a missing key, a changed placeholder, a
   missing plural form for the language, a dropped product name, an em or en dash, a store field
   over its limit, or stale generated Safari files.

## Making the translations

`scripts/i18n-translate.mjs` runs every step through the `agy` CLI. Gemini 4 Hydrogen (XHigh) is the
translator. Gemini 4 Neon (High) takes only large calls, where a batch holds a string longer than
1,500 characters (the full store descriptions). Neon made the glossaries, the store listings and
the Czech, German, Spanish, French and Italian app strings, and drafted part of the other nine
languages' app strings before its quota ran out. Hydrogen drafted the rest, and its native-editor
pass reread every app string in those nine languages.
`.output/i18n-translate.jsonl` logs the model of every call.

1. `glossary`: one fixed word per product term per language, from `i18n/glossary/en.md`.
2. `app` and `store`: a draft per language, then a native-editor pass where the model rereads its
   draft beside the English and rewrites lines that sound translated, stiff or too long. Then the
   checks run, and any failing line goes back to the model with the problem, up to three rounds.

The script only moves text and runs checks. It never writes a translated line itself.

## Adding a language

Add it to `i18n/locales.json`, list its `.lproj` name under `localizations` in
`safari/Uzero.xcodeproj/project.xcproj`, then run `glossary`, `app` and `store` for that tag.
Right-to-left languages need layout work first.

## Checking layouts

`node scripts/i18n.mjs pseudo` writes `i18n/.pseudo/app.json`: English stretched by 40 percent
with accents, for finding clipped text before real translations land.
