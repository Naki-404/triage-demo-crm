# ADR-0001: Frontend structure by feature and the UI rules of the stand

Status: Accepted
Date: 2026-12-20
Deciders: repository owner
Supersedes: none
Superseded by: none

## Context

The CRM is two things at once: a working sales desk and a stand whose errors and request log feed CSIP. The old frontend kept all
screens in `src/pages` with one stylesheet and one `api.ts`, and it had no screens for leads, tasks, documents, users, audit and
billing, which the backend already served. Course assignments and an ML module had to be added, and more will follow.

The stand sets limits a normal CRM does not have. Its deliberate vulnerabilities (`docs/VULN_FLAGS.md`) need certain UI behaviour to
stay as it is, and every avoidable 4xx from the UI is noise in the log that CSIP learns from.

## Decision

We rebuild the frontend by feature (`src/features/<module>`) over shared layers (`app`, `api`, `lib`, `ui`, `styles`), with no new
runtime dependencies, and we keep the following rules for every screen:

1. Note bodies are rendered by the only `dangerouslySetInnerHTML` in the app, `features/clients/components/NotesList.tsx`. It is the
   sink of the stored XSS flag.
2. The client never follows `X-Redirect-To`, and the profile form never sends `role`.
3. Lead sorting is sent only from the column whitelist in `api/leads.ts`.
4. There is no polling, and a screen does not call an endpoint its role may not use (`app/permissions.ts`).
5. Date-times from the API have no zone and mean UTC; `lib/format.ts` is the one place that converts them to local time.
6. A new assignment is an entry in `features/assignments/registry.ts` plus its own folder.

## Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| Keep the old frontend and add screens | least work | one stylesheet and one API file for twice as many screens | every new module would touch the same files |
| A component library and a data-fetching library | ready tables, dialogs, cache | new dependencies, background refetching | refetching adds requests nobody made to the log |
| Sanitise notes in the UI | safer | the stored XSS flag stops working | the flag is part of the stand |

## Consequences

Positive:
- A module can be added or removed without touching the others.
- Requests in the log come from what a person did, so they are usable as a baseline for anomaly scoring.

Negative:
- Tables, dialogs, tabs and data loading are our own code to maintain.
- Data on an open screen goes stale until the user reloads it or acts on it.
- The sink in `NotesList.tsx` looks like a bug to anyone who has not read this record. On the stand it must not be "fixed"; in
  `clean` mode the backend escapes the note body.

## Validation

`npm test` covers the API modules, the sort whitelist, the missing `role`, routes and permissions, and date conversion.
`backend/tests/test_vuln_pairs.py` covers each flag in clean and vuln mode. Review this record when a second assignment is added.
