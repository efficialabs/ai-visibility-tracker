# Verification record

Recorded 11 Dec 2026, about 12:15 IST, on macOS with Node 25.2.1, Next.js 15.5, better-sqlite3 13.2 and Chrome (Playwright 1.66).

## Sample workflow: passed

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run build` (production) | Pass |
| `npm test`: 30 unit and workflow tests | 30 / 30 pass (8 consecutive runs after fixing a timestamp-ordering flake) |
| `npm run test:e2e`: SOW §7 walkthrough, 8 steps | 8 / 8 pass |
| Manual UI walkthrough in Chrome | Run → partial → retry → gap → draft → approve → route preview → handoff → ship → follow-up → comparison, all working |

### Acceptance criteria covered by automated tests

| SOW | Criterion | Test |
|---|---|---|
| 01 | Editing one client's playbook leaves the other intact; switching loads that client's records | `tests/workflow.test.ts` › seeded workspaces; e2e portfolio |
| 02 | Ireland objection → edited buyer question → approved; editing an already-run prompt creates v2, old answers keep v1 | workflow › prompt versions |
| 03 | Fresh setup runs without credentials; failed check visible and retryable without duplicates | workflow › answer checks; e2e step 2 |
| 04 | 4 successes + 1 failure → denominator 4; mention and owned citation inspectable separately; gap opens the right answer | logic › metrics; workflow › answer checks; e2e step 3 |
| 05 | Recurring priority-service gap outranks a secondary-service gap; reasons shown; override with note | logic › priority; workflow › priorities |
| 06 | Draft stays in review until approved; links to evidence | workflow › briefs; e2e steps 4–5 |
| 07 | Same kind of gap routes to the agency writer (Tallybird) and the in-house editor (Orchardline); reassignment updates without duplicates | workflow › briefs; e2e steps 4–6 |
| 08 | Waiting on client, status update, shipment; next action and owner visible | workflow › status; e2e step 7 |
| 09 | Shipped brief in due queue; rerun links to shipped work and baseline; caveats shown | workflow › follow-up; e2e step 7 |
| 10 | Portfolio shows both accounts; recap contains only the selected client's records, with dates, sample counts, collection method, executor and next owner | workflow › recap; e2e step 8 |

### Failed and partial runs

Tallybird's cost question simulates a provider timeout on its first attempt, so every in-app baseline run for Tallybird ends **Partial** (4 of 5). Retry reruns only that check and the run becomes **Completed**. The check keeps both attempts in its history. A run where every check fails is marked **Failed**; this is covered by the run-status logic in `src/lib/runs.ts`.

### Account-specific exports

Verified that the Tallybird recap contains no Orchardline records or people, and that the Orchardline brief export names Priya Nair as the in-house executor.

## Update: OpenRouter, sign-in and settings: passed

Recorded 11 Dec 2026, about 14:10 IST, same environment as above.

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run build` (production) | Pass. Middleware is built for the Node.js runtime |
| `npm test` | 44 / 44 pass: the 30 earlier tests plus 14 for passwords, sign-in lockout, sessions, roles, the last-admin guard, models, key precedence, web-search settings, citation parsing and the model-change flag |
| `npm run test:e2e` | 13 / 13 pass: admin sign-in setup, 4 access tests, and the 8-step SOW walkthrough, now signed in |

The access tests cover these cases:

- A signed-out visitor is sent to the sign-in page, and the export API returns 401.
- A wrong password shows a generic error.
- An admin adds, disables and removes a model.
- An admin adds a viewer. The viewer must replace the temporary password, then sees "View only". The viewer's run is refused and the users page is blocked.
- Disabling the viewer ends their session on the next request.
- The admin cannot change their own role or status.

## Live smoke check: not run

No OpenRouter key was available in this environment, so the live provider has not been tested against the real API. Per SOW §5, EfficiaLabs supplies a test key. To complete this item:

1. Sign in as an admin. In **Settings → AI provider and models**, paste the key and click **Test connection**. Add a second model if you want to check multi-model runs.
2. On any client, go to **Runs**, tick one or more models, and click **Run approved prompts (live)**.
3. Open one answer from each run. Confirm the text is saved and the citations returned by the provider are listed.
4. Reload the page and confirm the answer and citations persist.
5. Draft one brief with **AI-assisted** to check structured output on the drafting model.
6. Record the date, models and result here, separately from the sample walkthrough above.

OpenRouter's `openrouter:web_search` server tool is labelled beta in its docs. Citation parsing accepts both annotation shapes OpenRouter documents (see `tests/auth.test.ts`), but the exact shape of a live response is the main thing this check confirms.
