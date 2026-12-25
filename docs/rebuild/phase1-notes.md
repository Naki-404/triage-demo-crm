# Phase 1 notes: shell, design system, API layer, routing

> Written after Phase 1. The shims, the legacy bridge and the old `pages/` and `components/` described below were removed in Phase 4;
> the current structure and rules are in [ADR-0001](../adr/0001-frontend-structure-and-stand-rules.md).

Branch `feat/crm-rebuild`, frontend only. Nothing in `backend/`, `Deep Learning/` or `.private/` was touched.

## Design direction: Steppe ledger

- Product: the settlement desk of a Kazakh training academy (clients, contracts, payments in tenge) plus a lab side for the CSIP stand.
- Character: exact, warm, unhurried.
- World: an accountant's ledger book; charcoal at night, paper by day.
- Moments: money figures (gold), the login ledger sheet, the lab terminal with its hazard rule.
- Signature: the accountant's double rule (`--q-double-rule`) under table headers, stat figures and dialog titles.

### Palette (`src/styles/tokens.css`, all `--q-*`)

| Token | Dark (default) | Light |
|---|---|---|
| bg / surface / surface-2 / sunken | #141311 / #1a1916 / #221f1b / #0f0e0c | #f3eee3 / #faf7f0 / #ece6d8 / #e9e2d3 |
| ink / ink-2 / ink-3 | #ece6da / #b0a898 / #8f8879 | #1f1c17 / #4f493f / #6b6457 |
| gold (money, primary action) / gold-ink | #d9a441 / #1b1405 | #8a5a0f / #fffaf0 |
| kok (turquoise: links, selection, focus) | #5fb8ad | #17716a |
| ok / warn / danger | #8fb174 / #d6893a / #e07a6a | #3d6a2f / #94520f / #a63a2e |
| lab bg / surface / ink / dim / hazard | #0b0c0b / #121411 / #cdd6c8 / #8a9486 / #e2b23c (same in both themes) | |

WCAG contrast, computed with the relative-luminance formula: ink-3 on bg 5.27:1 (dark, 4.66:1 on surface-2) and 5.06:1 (light);
gold on bg 8.26:1 / 5.11:1; gold-ink on gold 8.13:1 / 5.69:1; kok on bg 7.91:1 / 5.03:1; danger 6.33:1 / 5.56:1;
lab-dim on lab-bg 6.22:1.

Spacing on a 4 px grid (`--q-1`..`--q-12`), radii 4/6/10, one easing curve and two durations (120/180 ms) that drop to 0 under
`prefers-reduced-motion`. No decorative gradients, glows or emoji; the only `linear-gradient`s are patterns (hazard stripes,
ledger ruling, the select caret).

## Fonts (self-hosted, OFL)

Files in `frontend/public/fonts/` with `OFL-*.txt` licences, `@font-face` in `src/styles/fonts.css`, CDN link removed from `index.html`.

| Role | Family | Files | Bytes |
|---|---|---|---|
| UI | Golos Text, variable 400–600 | latin, latin-ext, cyrillic, cyrillic-ext | 96 636 |
| Display | Literata, regular, optical-size axis | same four subsets | 117 484 |
| Figures, lab | IBM Plex Mono 400 and 500 | same four subsets × 2 weights | 86 972 |

Total 301 KB on disk; `unicode-range` means a Russian page loads about four files (Golos latin + cyrillic, Plex Mono latin + cyrillic,
Literata latin + cyrillic, roughly 150 KB). Golos cyrillic and latin are preloaded.

### Kazakh glyph check

Method: a small Node script (no dependencies) decompresses each WOFF2 with `zlib.brotliDecompressSync`, walks the table directory,
reads the `cmap` (formats 4 and 12) and checks every code point of `әғқңөұүһі ӘҒҚҢӨҰҮҺІ ₸`.
Google's subsets split Kazakh across two files: і І ұ Ұ live in `cyrillic` (U+0400-045F, U+04B0-04B1), the rest in `cyrillic-ext`
(U+0460-052F); the tenge sign ₸ (U+20B8) is in `latin-ext` (U+20AD-20C4), which is why latin-ext is shipped too.

Result for the chosen families: Golos Text, Literata, IBM Plex Mono 400 and 500: all 19 characters present.

Rejected after the check:
- JetBrains Mono (the original candidate): missing ә ғ қ ң ұ һ Ә Ғ Қ Ң Ұ Һ and ₸ (its cyrillic-ext subset has 10 code points).
- PT Serif, PT Mono, Roboto Mono, Fira Code: Kazakh letters present but no ₸.
- Also full coverage, not chosen: Source Code Pro, Noto Sans Mono (heavier), Ubuntu Sans Mono.

## Structure

```
src/main.tsx            styles.css (legacy) -> styles/fonts, tokens, base, legacy-bridge
src/App.tsx             re-export of app/App (remove in Phase 4)
src/format.ts           shim -> lib/format (remove in Phase 4)
src/app/                App, Shell, routes, session, permissions, guards, LoginPage, NotFound, Preferences, Placeholder
src/api/                client, types, one module per router (+ assignments, ml)
src/lib/                format, useResource, storage
src/ui/                 primitives, *.module.css, index.ts
src/styles/             fonts.css, tokens.css, base.css, legacy-bridge.css
src/features/<module>/  one page per route at its final path (legacy bridge or placeholder)
```

`styles/legacy-bridge.css` points the legacy variables (`--bg`, `--ink`, `--accent`, `--font`, ...) at the new tokens so the old
screens render in the new palette and fonts inside the new shell. Delete it with `styles.css` in Phase 4.

## Routing during migration

Every route points at its final file under `src/features`. Existing screens are thin bridges that render the legacy
`src/pages/*` component with `lang` and `canWrite` from the session; new modules render `InProgress` (PageHeader + "Раздел в
разработке"). Phase 2 workers replace the file content and keep the export name; `routes.tsx` does not need to change.
`/deep-learning` redirects to `/assignments/dl-1`.

## Stand-sensitive rules as implemented

- `X-Redirect-To`: the client reads only `X-Request-ID`; `login()` sends no `next` and returns the user only (tested).
- Profile PATCH: `ProfilePatch` has no `role`, and `profileBody()` copies only email, phone, full_name, webhook_url (tested with a
  smuggled `role`).
- Leads `sort`: `LEAD_SORT_COLUMNS` whitelist; anything else is dropped before the request (tested).
- Task comments: `listTaskComments(task)` takes a Task object the user already received.
- No polling: `useResource` runs once per dependency change; `enabled: false` skips a call the role may not make.
- One `dangerouslySetInnerHTML` sink: now only in `features/clients/components/NotesList.tsx`.
- 401: any 401 except login and the boot-time `/me` resets the session to the login screen.

## Verification

`npx tsc -b`, `npm test` (6 files, 126 tests), `npm run build` pass. Manual check on 5174/9000: login error with request id,
overview, stand (admin) and NotFound for `/admin/users` as viewer, both themes, RU/EN with `<html lang>`, self-hosted fonts loaded.
