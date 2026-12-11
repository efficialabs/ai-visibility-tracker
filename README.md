<p align="center">
  <a href="https://efficialabs.com/g/ai-visibility-tracker-description">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/efficialabs/ai-visibility-tracker/main/public/brand/logo-on-dark.svg">
      <img src="https://raw.githubusercontent.com/efficialabs/ai-visibility-tracker/main/public/brand/logo-on-light.svg" alt="EfficiaLabs" width="240">
    </picture>
  </a>
</p>

<p align="center">
  <strong>Your clients are thinking about moving the work in-house. Make that the worse deal.</strong><br>
  EfficiaLabs builds reliable and secure AI delivery systems that make your agency faster, cheaper to run and harder to replace by in-house teams or other agencies.
</p>

<p align="center">
  <a href="https://efficialabs.com/g/ai-visibility-tracker-description">See how EfficiaLabs works with agencies →</a>
</p>

---

# AI Visibility Tracker

An open-source starter for marketing agencies. It checks how AI answers recommend your clients, finds where competitors appear instead, and turns each gap into an approved brief. The brief goes to your own writer or to the client's in-house team, and a follow-up check shows what changed.

It runs locally with no AI credentials, using two fictional B2B payroll brands. Add an OpenRouter key to sample real answers from as many models as you like.

> All demo brands, people and domains are fictional. The domains use the reserved `.example` TLD.

## Quick start

Requires Node.js 20.9 or newer.

```bash
npm install
npm run seed      # creates data/tracker.db with the two demo clients
npm run dev       # http://localhost:3000
```

`npm run seed` resets the client records to the walkthrough's starting state at any time. The **Reset demo data** button on the portfolio page (admins only) does the same. Neither touches users or settings.

## Signing in

Every page, export and action needs a signed-in user.

On first start the app creates one admin, **test@efficialabs.com**. If `ADMIN_PASSWORD` is set in `.env.local`, that is the password. Otherwise a one-time password is printed in the terminal running `npm run seed` or `npm run dev`. After signing in with it, you are asked to choose your own. Set `ADMIN_EMAIL` to use a different address.

| Role | Can do |
|---|---|
| Admin | Everything, plus **Settings**: AI provider, models, users and access, and demo reset |
| Member | Run checks, edit playbooks and prompts, draft, approve, hand off and ship briefs |
| Viewer | Read-only: open every client, run and brief, and download exports |

Admins add people in **Settings → Users and access** with a temporary password. Each person must replace it at first sign-in. From the same page, admins can change a role, set a new temporary password, disable an account (this signs the person out at once) and delete a disabled account. The app always keeps at least one active admin, and admins cannot change their own access.

Passwords are hashed with scrypt. Sessions are random tokens in an `httpOnly` cookie, stored only as SHA-256 hashes, and they last 14 days. Middleware checks the session against the database on every request. After five failed sign-ins for an email, sign-in is locked for 15 minutes.

## Sample mode and live mode

| | Sample mode (default) | Live mode |
|---|---|---|
| Needs | Nothing | An OpenRouter API key and at least one enabled model |
| Answers come from | `fixtures/sample-answers.json` (seeded, labelled) | Each chosen model on OpenRouter, with the `openrouter:web_search` tool |
| Prompt suggestions | Editable templates in `templates/prompts/` | AI-assisted, from the client playbook |
| Brief drafts | Editable templates in `templates/briefs/` | AI-assisted, using only evidence and approved brand facts |
| Label | "Seeded sample (fixture playback)" | "OpenRouter web-search sample", plus the model id |

Every run, metric, comparison and export shows which mode produced it. Sample and live results are never silently mixed. If a selection or comparison combines them, the app says so.

### Enabling live mode

1. Create a key at [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys).
2. Sign in as an admin and open **Settings → AI provider and models**. Paste the key and click **Test connection**. You can also set `OPENROUTER_API_KEY` in `.env.local`. The environment variable takes precedence over a key saved in Settings.
3. Under **Models**, add any OpenRouter model id, such as `openai/gpt-5.5` or a model from `anthropic/…` or `google/…`. Once a key is saved, the field suggests ids from OpenRouter's catalogue, checks them, and shows token prices. `openai/gpt-5.5` is added on first start.
4. Choose which models are ticked by default on live runs, and which model drafts prompt suggestions and briefs.

On a client's **Runs** tab, tick one or more models and click **Run approved prompts (live)**. Each model gets its own run, so every metric and comparison stays within one model. A retry asks the same model again. A live follow-up asks the baseline's model by default, and the comparison flags a model change.

The key is used only on the server and is never sent to the browser. A key saved in Settings is stored in the local SQLite database. Live checks send the prompt text verbatim. For each answer the app stores the text, every `url_citation` returned, the model id and a timestamp. The web search engine (Auto, Native, Exa, Parallel, Perplexity or Firecrawl) and the number of results per query are set in Settings. OpenRouter bills search on top of token costs.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `OPENROUTER_API_KEY` | (empty) | Enables live mode. Takes precedence over a key saved in Settings |
| `ADMIN_EMAIL` | `test@efficialabs.com` | First admin, created when there are no users |
| `ADMIN_PASSWORD` | (empty: one-time password in the log) | Password for the first admin |
| `DATABASE_PATH` | `data/tracker.db` | SQLite file location |
| `APP_TIMEZONE` | `Asia/Kolkata` | Timezone for dates in the app and exports |
| `INSECURE_COOKIES` | (unset) | Set to `1` only to run `npm start` over plain http |

## Metric definitions

- **Mention rate**: successful answers that mention the brand ÷ successful answers in the selected sample. A brand counts once per answer, matched by name and saved aliases with whole-word, case-insensitive matching.
- **Owned citation rate**: successful answers with a visible citation to a saved client domain (or a subdomain of one) ÷ successful answers.
- **Failed and pending checks are excluded** from every denominator. With zero successful answers, the app shows "No data", not 0%.
- **Ambiguous matches**, such as a short alias or a casing mismatch like "orchard" for Orchardline, are flagged. A strategist can mark them as a mention or not; the correction updates metrics and gaps.
- **Gap**: a tracked competitor is mentioned in a successful answer and the client is not. The strategist then records whether the competitor was actually *recommended*.
- **Priority** = service weight + recurrence × weight + actionable-fix assessment + recommendation verification. All weights are in `templates/rules/priority.json`. Each factor is shown next to the gap, and a strategist can override the score with a required note.
- **Comparisons** use the same prompt version by default. The app flags changes in wording, collection method, model or sample/live mix, and small samples. A before-and-after change describes the sampled answers; it does not prove the shipped work caused it.

## Demo walkthrough (about 5 minutes)

1. **Sign in** as test@efficialabs.com. **Portfolio** (`/`): two accounts. Tallybird Payroll is executed by the agency; Orchardline Pay is executed by its in-house editor. Each already has a sample run from three weeks ago.
2. **Tallybird → Runs → Run approved prompts (sample)**. The run ends **Partial**: one check fails with a simulated timeout and is excluded from denominators (4 of 5). Click **Retry 1 failed check**; only that check is rerun, and the run becomes **Completed**.
3. **Gaps**: the employer of record question for Germany ranks first, because it is a primary service and recurs in 2 of 2 answers. Open the evidence links to see the saved answer and its citations. Mark *recommended* and *actionable*, or override with a note.
4. **Draft brief** (page update) → edit → **Approve as Maya Rao**. The draft stays in the review queue until approved.
5. The **route preview** shows "Assign internally to Leo Brandt (agency writer)". Click **Confirm handoff**.
6. **Orchardline → Runs → Run sample → Gaps**: the 12-state payroll question is the same kind of gap. Draft, approve, and the route resolves to **Priya Nair (in-house editor)** with a client-ready Markdown export. The brief is marked waiting on the client.
7. **Prompts → generator**: paste the objection "Prospects say they're about to start hiring in Ireland" and generate. Edit the suggestion and approve it. Editing a prompt that has already run creates v2, and older answers keep v1.
8. **Answer page** for the state-tax-registration question: "orchard operator" is flagged as an ambiguous Orchardline mention. Mark it *Not a mention* and two new gaps appear.
9. **Change the owner**: in Orchardline's **Playbook**, switch execution to the agency (Leo Brandt) and save. Open the Orchardline brief: the preview shows the new route, and **Confirm reassignment** updates the same work item.
10. **Ship**: on the Tallybird brief, add a status note, then **Mark shipped** with the page URL. It appears in the portfolio's follow-up queue.
11. **Run follow-up (sample)**: the brief now shows baseline vs follow-up excerpts, mention counts, owned citations and comparability notes.
12. **Recap → Export Markdown**: Tallybird's records only, with dates, successful sample counts, collection method, who executed the work and who owns the next action.

## Customising for your agency

| What | Where |
|---|---|
| Buyer prompt templates | `templates/prompts/buyer-prompts.json` |
| Brief templates per type | `templates/briefs/brief-templates.json` |
| Priority weights | `templates/rules/priority.json` |
| Follow-up delay, ambiguous alias length | `templates/rules/workflow.json` |
| Demo clients and seeded answers | `fixtures/demo-clients.json`, `fixtures/sample-answers.json` |

Client playbooks (aliases, domains, service priorities, competitors, approved facts, execution and follow-up owners) are edited in the app, one client at a time.

## Project structure

```
src/app/            Next.js pages, server actions, Markdown export routes
  settings/         AI provider and models, users and access, my account
src/middleware.ts   sign-in check on every request
src/lib/            Domain logic
  matching.ts       brand and owned-domain matching
  metrics.ts        mention and owned citation rates
  priority.ts       gap scoring with visible factors
  routing.ts        agency vs in-house handoff
  comparability.ts  baseline vs follow-up caveats
  runs.ts           run execution, retries, evidence capture
  workflow.ts       approval, handoff, reassignment, shipment, follow-up
  providers/        sample playback and OpenRouter web search
  auth/             users, passwords, sessions, roles
  settings.ts       API key, models, web search options
  generate/         prompt and brief generators (template and AI-assisted)
  export/           brief and recap Markdown
src/db/             SQLite schema and connection
src/styles/         EfficiaLabs design tokens and components
templates/          editable rules and templates
fixtures/           fictional demo data
tests/              Vitest unit and workflow tests
e2e/                Playwright acceptance walkthrough
```

## Tests

```bash
npm test            # unit and workflow tests (in a temporary database)
npm run test:e2e    # sign-in, access and SOW walkthrough in Chrome, port 3200, fresh data/e2e.db
```

`test:e2e` uses your installed Google Chrome. To use Playwright's bundled Chromium instead, run `npx playwright install chromium` and set `PW_CHANNEL=chromium`.

## Scope

Included: manual runs, follow-up due dates, live checks through OpenRouter with any number of models, sign-in with admin, member and viewer roles, local records, and manual handoff via Markdown.

Not included in this starter: scheduled runs, per-client access limits, client-facing logins, single sign-on, cloud hosting, task-system, CMS and CRM integrations, PDF and white-label exports, automated outreach or publishing.

## License

The license will be chosen by EfficiaLabs before public release. See `LICENSE.md`.
