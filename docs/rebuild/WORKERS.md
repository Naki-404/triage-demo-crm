# Phase 2: rules for every frontend worker

Repo `D:\SIP\triage-demo-crm`, branch `feat/crm-rebuild`. Six workers run **at the same time** in the same working tree.

## Read first
1. `docs/rebuild/PLAN.md`: contract, inventory, stand-sensitive rules, decisions.
2. `docs/rebuild/phase1-notes.md`: design system "Steppe ledger", tokens, fonts, structure.
3. The Phase 1 code you build on: `frontend/src/app/` (routes, session, `can()` in `permissions.ts`), `frontend/src/api/`, `frontend/src/ui/` (with `index.ts`), `frontend/src/lib/` (`useResource`, `format`, `tr`).
4. The legacy page you replace (under `frontend/src/pages/` or `frontend/src/components/`), so that no behaviour is lost.

Load and follow these skills with the Skill tool: `unslop:unslop`, `naki-react`, `naki-typescript`, `naki-accessibility`, `naki-frontend-testing`.

## Ownership
- You edit **only** the files listed in your brief. Everything else is read-only for you.
- **Frozen:** `frontend/src/app/**`, `frontend/src/api/**`, `frontend/src/ui/**`, `frontend/src/styles/**`, `frontend/src/lib/**`,
  `frontend/index.html`, `frontend/src/main.tsx`, `frontend/public/**`, all of `backend/`, `Deep Learning/`, `docs/` (except your own notes file).
  The only exception is W6, which owns the ML parts of `src/api/types.ts` and `src/api/ml.ts`.
- Do **not** delete legacy files (`src/pages/*`, `src/components/*`, `src/api.ts`, `styles.css`): Phase 4 does that.
- A component you need that is not in `ui/` goes into your own feature folder (`features/<module>/components/`).
  If you think it belongs in `ui/`, say so in your report as a change request.
- If you need an API function, type or backend change that does not exist, do not add it. Work around it if you safely can
  and report it as a change request.
- Never open `.private/`.

## Product rules
- Every user-visible string goes through `tr(lang, ru, en)`. Language comes from the session.
- Gate every action and every API call with `can(...)` from the session, so that a role never calls an endpoint it cannot use.
  The backend stays authoritative.
- Every data view has loading, empty and error states (`DataState`; errors show the request id).
- Keyboard and screen reader: labelled controls, real buttons and links, focus visible, dialogs with `ui/Dialog`.
- Money uses `ui/Money` (₸, tabular numerals). The design follows phase1-notes; no new colours outside the tokens,
  no decorative gradients, glows or emoji.
- No polling and no background refresh loops.

## Stand-sensitive rules (do not break)
- The only `dangerouslySetInnerHTML` in the SPA is the note body (W1 moves it, unchanged, with its comment).
- Never read or follow `X-Redirect-To`. Never send `role` from the profile form.
- Leads `sort` comes only from the whitelist in `api/leads.ts`.
- Task comments are loaded only for a task object the user already received.

## Verification (no shared outputs)
- Type check: `cd frontend; npx tsc -p tsconfig.json --noEmit` (do **not** use `tsc -b` or `npm run build`, which write shared files).
- Your tests: `cd frontend; npx vitest run src/features/<your-module>` (pure-function tests for your labels, helpers, mappers).
- Do not start dev servers (ports 9000/5174 are shared); the coordinator checks every screen in the browser afterwards.
- Other workers edit other folders at the same time: if `tsc` reports errors only in files you do not own, mention them and move on.
- A CPU-heavy job may be running; keep commands sequential.
- Do not commit.

## Report (final message)
Files created or changed; what each screen does per role (A / M / V); which endpoints it calls; test and tsc output tails;
change requests for frozen files; anything not done.
