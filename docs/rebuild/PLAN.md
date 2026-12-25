# Qazaq CRM frontend rebuild: plan

Branch `feat/crm-rebuild`. Workflow: Plan -> Work -> Checkup -> Cleaning -> Restructuring -> Report.

## Goal
Rebuild the frontend from scratch (new shell, design system, routing), add screens for every backend module including
the six backend-only ones (leads, tasks, documents, audit, billing, users), add an extensible **Assignments** section
whose backend logs unreadable artifacts in ECS, and a **Security / ML** skeleton: backend contract, a stub model with
natural failures, and a page.

**Out of scope:** vulnerability, fault and stand behaviour; `logging_ecs.py` / `observe.py`; existing endpoint shapes;
migrations; `Deep Learning/`; `.private/`; model training.

## Stand-sensitive rules (must survive the rebuild)
- `ClientNotesPanel` renders note bodies with the **single** `dangerouslySetInnerHTML` (`docs/VULN_FLAGS.md`, stored XSS flag).
  Port it unchanged; there must be exactly one such sink in the SPA.
- The SPA never follows `X-Redirect-To` (open-redirect flag is an imitation).
- The profile form never sends `role` (mass-assignment flag).
- Leads `sort` is sent only from a whitelist of columns (backend puts it into raw SQL).
- Task comments are requested only for tasks the user can see.
- No polling; no calls a role cannot make (avoids 4xx noise in CSIP).
- ECS: a warning on a 200 response must pass `**{"log.level": "warning"}` explicitly (`logging_ecs.py:144`).

## Screen and endpoint inventory
A = admin, M = manager (own records, 404 otherwise), V = viewer (read only).

| Screen | Endpoints |
|---|---|
| Login | POST `/api/auth/login`, GET `/api/auth/me`, POST `/api/auth/logout`, GET `/api/stand/public` |
| Profile (new) | PATCH `/api/auth/me`, POST `/api/auth/password`, GET/DELETE `/api/auth/sessions[/{id}]` (AMV); POST `/api/auth/me/webhook/test` (AM) |
| Overview | GET `/api/dashboard`, `/api/leads/funnel`, `/api/tasks?scope=mine&overdue=true` (AMV) |
| Clients | GET `/api/customers`, `/search` (AMV); POST, GET `/export?fmt=` (AM) |
| Client card | GET `/{id}` (AMV); PATCH, GET `/{id}/tax` (AM); notes GET (AMV) / POST (AM); documents GET + file (AMV), multipart POST + DELETE (AM); enrollments GET (AMV) / POST (AM); contracts GET, POST, installments (AM); tasks by client |
| Contracts | GET list, detail (AMV); sign, payments, export 1C, share (AM); refunds GET (AMV) / POST (AM, manager over 100 000 ₸ gets 403) |
| Payments, Courses | GET `/api/payments`; GET `/api/courses`, `/api/packages` |
| Catalogue changes (A) | POST/PATCH `/api/courses`, `/api/packages`; `?include_withdrawn=true` also lists what is off sale |
| Timetable, Groups | GET `/api/schedule?from&to`, `/api/groups`, `/api/groups/{id}` (AMV); POST/PATCH groups and lessons, DELETE a future lesson (A); GET `/api/groups/{id}/candidates`, PUT `/api/enrollments/{id}/group` (AM, own clients) |
| Leads (new) | GET list, funnel, sources, detail (AMV); export, POST, PATCH, DELETE, convert (AM); `/api/users/directory` |
| Tasks (new) | GET list/detail (AMV, non-admin: assigned or created); POST, PATCH (AM); DELETE (author or A); comments GET/POST |
| Users (new, A) | GET/POST `/api/users`, PATCH `/{id}`, POST `/{id}/reset-password` (temp password shown once) |
| Audit (new, A) | GET `/api/audit`, `/api/audit/export` |
| Stand (A, `stand_ui`) | GET/PATCH `/api/stand`, GET/POST `/api/stand/simulate`, POST `/simulate/custom` |
| Assignments / DL-1 | GET `/api/deep-learning/results` (AMV) |
| Security / ML (new) | see W6 |

No UI on purpose: `/api/payments/webhook`, `/api/integrations/1c/import`.

## Target architecture (no new dependencies)
```
src/main.tsx
src/app/      App.tsx, Shell.tsx, routes.tsx (path, lazy page, nav group, roles, standOnly), session.tsx (user, lang, standUi, can()), guards.tsx
src/api/      client.ts (ApiError{status, detail, requestId}; FormData without JSON header; 401 -> session reset), types.ts, one module per router
src/lib/      useResource.ts, format.ts (tr, kzt, dates)
src/ui/       Button, Field, DataTable, DataState, StatusPill, Pager, Dialog, Tabs, Toast, PageHeader, Stat, Money, BarChart, LabSurface (*.module.css)
src/styles/   tokens.css (--q-* variables, both themes), base.css
src/features/<module>/   pages, components, label tables, *.test.ts
```

## Phases
1. **Shell and design system** (one worker): owns `index.html`, `main.tsx`, `App.tsx`, `app/`, `api/`, `lib/`, `ui/`, `styles/`, `theme.ts`, `format.ts`, tests.
   Placeholder pages at their final paths; existing screens keep routing to legacy `pages/*` until replaced.
2. **Parallel workers** (shared layers frozen; change requests go to the coordinator):
   - W1 Clients: `features/clients/**` (notes sink ported unchanged; no tax call for V; multipart upload).
   - W2 Money: `features/{contracts,payments,courses,overview}/**`.
   - W3 Leads and Tasks: `features/{leads,tasks}/**` (keyboard stage change, sort whitelist).
   - W4 Admin: `features/{users,audit,profile,stand}/**` (no `role`, no redirect handling, Stand ported 1:1).
   - W5 Assignments: `features/assignments/**` with `registry.ts`; backend `routers/deep_learning.py` logs unreadable artifacts
     (`assignments.artifact_unreadable`, warning; OSError = error; missing file stays silent); `tests/test_assignments.py`.
   - W6 Security / ML (backend done, see Decision 6): `backend/app/ml/{contract,errors,features,stub_model,runtime,middleware}.py`,
     `ml/models/request_anomaly_v1.json` (hand-set, `"trained": false`), `routers/security_ml.py`, `tests/test_ml.py`.
     `GET /api/ml/status` (AMV), `POST /api/ml/score` (A), `POST /api/ml/score/recent` (A, body `{limit}`).
     Failures via `emit("ml.<kind>")`: model_unavailable 503, schema_mismatch 500, input_invalid 422, timeout 504, overloaded 503.
     Frontend part: `features/security-ml/**`; the draft types in `src/api` must be aligned with the backend contract
     (`MlStatus {model_id, version, features, loaded, load_error, buffer_size, ...}`, `ScoreResult {score, band, top_features, model_id, model_version, latency_ms}`,
     `RecentScoresResult {items[{request_id, at, features, score, band, top_features}], buffer_size, model_id, model_version, latency_ms}`).
3. **Checkup**: frontend, security, Python and code reviewers.
4. **Cleaning**: delete legacy `pages/*`, `components/clients/*`, `components/ui.tsx`, `api.ts`, `styles.css`, the `format.ts` shim.
5. **Restructure**: tree against this plan, README update, ADR on frontend structure and stand-sensitive UI rules.

## Verification (every worker)
```
backend\.venv\Scripts\python -m pytest backend/tests simulator/tests -q
backend\.venv\Scripts\python -m ruff check backend simulator
cd frontend; npx tsc -b; npm test; npm run build
```

## Decisions (user, 2026-12-18)
1. Scope: frontend rebuilt from scratch; backend API unchanged except small additive changes.
2. Git: baseline committed on `feat/workspace-hardening`; the rebuild lives on `feat/crm-rebuild`.
3. Stand: vulnerabilities, stand modes, faults and the ECS log contract stay exactly as they are. Nobody reads `.private/`.
4. Diploma: Security / ML module skeleton now; the Deep Learning tab moves under Assignments.
5. Design: **"Steppe ledger"** (warm charcoal and paper, amber-gold for money, turquoise secondary, mono numerals; the lab side
   (Stand, Security / ML) uses a terminal register with a hazard rule). The v3 violet is dropped.
6. **ML first use case: anomaly scoring of the CRM's own requests** (replaces lead scoring in W6). A bounded in-memory buffer of
   request features (method, route template, status, latency, response size, role, hour) is filled by a small additive middleware;
   `logging_ecs.py` / `observe.py` are not changed. The stub model uses hand-set baseline statistics; a trained local model replaces it later.
   Contract: `GET /api/ml/status` (AMV), `POST /api/ml/score` (A, one feature vector), `POST /api/ml/score/recent` (A, last N buffered requests).
   Natural failures as in W6 (model unavailable 503, schema mismatch 500, invalid input 422, timeout 504, overloaded 503), all via `emit("ml.<kind>")`.
7. Fonts: self-hosted woff2 in `frontend/public/fonts` (OFL, downloaded from Google Fonts), must cover Kazakh letters ә ғ қ ң ө ұ ү һ і.
8. Assignments: a missing artifact stays silent ("not run yet"); unreadable JSON is a warning, OSError an error.
   1C import, the public contract page and the payment webhook keep no UI.

## Execution order
- Now, in parallel: Phase 1 (frontend shell) and the backend half of W5 + W6 (disjoint files).
- Then Phase 2 frontend workers W1–W6 in parallel, then Checkup, Cleaning, Restructure, Report.
