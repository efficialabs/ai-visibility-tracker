# Statement of Work | AI Visibility Tracker for Marketing Agencies

**Prepared for EfficiaLabs**  
**Version 1.0 · 11 December 2026**  
**Project deliverable: a runnable open-source starter and a reproducible YouTube demo workflow**

## 1. Objective

Build a multi-client tool that helps a marketing agency research how AI answers recommend its clients and turn those findings into work. The starter will support two ways of delivering the service. The agency can own execution, or the client’s in-house team can write and publish while the agency owns diagnosis, prioritization, briefing, and follow-up.

The demo follows a visibility gap from the buyer’s question to an approved brief, through an agency or client handoff, and into a later review of sampled answers. The finished starter will let viewers reproduce the workflow with fictional data and adapt the rules to their own agency.

## 2. Users and operating model

| Role | Responsibilities in the workflow |
|---|---|
| Agency strategist | Owns prompt selection, validates findings, approves briefs, and reviews results after work ships. |
| Agency account manager | Maintains client priorities and ownership, coordinates handoffs, records status, and prepares the client recap. |
| Agency writer or in-house editor | Receives the approved brief and executes the work. The agency records progress reported by the brand. |

The starter is a local agency workspace. Roles describe who owns work. Separate client workspaces organize records, and agency users switch between them from one portfolio view. Client collaboration happens through exported briefs and recaps. The demo will use two fictional B2B payroll brands with five approved prompts per client. The two accounts use different execution owners.

## 3. Functional scope and acceptance criteria

| ID | Feature | Scope and expected behavior | Acceptance criteria |
|---|---|---|---|
| 01 | Client workspaces and playbooks | Create, edit, and switch client workspaces. Save the brand name, aliases, owned domains, target buyers and markets, priority services, competitors, approved brand facts, and execution and follow-up owners. Start both demo clients from one reusable industry template. | Editing one client’s service priorities or owner leaves the other client’s playbook intact. Switching clients loads that client’s prompts, runs, findings, and work. |
| 02 | High-intent prompt generator | Generate editable suggestions from selected client context and an optional intake note or sales objection. Cover shortlisting, competitor comparisons, and purchase constraints. Let a strategist approve individual prompts and tag them by service or intent. Preserve the exact wording used in historical runs. Provide editable templates in sample mode and AI-assisted suggestions with live credentials. | An operator can turn a hiring-in-Ireland objection into a relevant buyer question, edit it, and add it to the approved set. Editing an already-run prompt creates a new version while prior answers retain the original wording. |
| 03 | Repeatable answer checks | Provide an on-demand run against the client’s approved prompts. Support labelled seeded data and one live bring-your-own-key provider. Save the raw answer, visible citations, prompt version, timestamp, model, collection method, and per-prompt outcome. Show completed, partial, and failed runs. Allow retry of failed checks without duplicating successful results. | A fresh local setup runs the sample workflow without credentials. With valid live credentials, an operator can run a prompt and reopen its saved answer and any citations returned. A failed check is visible and can be retried. |
| 04 | Visibility and competitor evidence | Show client and competitor mention rates with successful sample counts, and show the rate of answers citing a client domain. Link each finding to the answer, question, and sources. Identify candidate gaps when a tracked competitor appears and the client is absent. Let the strategist verify whether the appearance was a recommendation. | Given four successful samples and one failed check, the denominator is four. A brand mention and its domain citation are independently inspectable. A gap opens the correct underlying answer. |
| 05 | Client-specific opportunity priorities | Rank gaps using the client’s service priority, recurrence across comparable checks, and a strategist’s assessment of whether there is an actionable fix. Display the contributing factors and allow an override with a note. | A recurring gap for a priority service rises above a comparable secondary-service gap. An operator can see the reasons and record a justified override. |
| 06 | Execution plans and briefs | Draft a brief for a page update, third-party outreach, or correction of an inaccurate brand claim. Include the buyer question, evidence, target page or publisher if known, recommended action, expected deliverable, and suggested effort. Use a model-assisted draft in live mode and an editable template in sample mode. Require human approval before handoff. | From a seeded gap, the strategist can draft, edit, and approve a brief that links to the underlying evidence. A draft stays in the review queue until approved. |
| 07 | Agency and in-house handoff | Route an approved brief using the client’s editable execution owner. Assign agency work internally or produce a client-ready Markdown brief for manual sharing. Preserve the agency strategist as the follow-up owner. Show the resolved route before the operator confirms a handoff or reassigns existing work. | The same kind of gap routes to the agency writer for one client and the brand editor for the other. Changing the owner and confirming reassignment updates the work item without creating a duplicate. |
| 08 | Work status tracking | Provide Draft, Approved, With owner, and Shipped states. Record the current owner, next action, dated notes, and when work is waiting on the client. The agency records updates from the brand in the tool. | The account manager can see a brief is waiting on the client, add a status update, and record shipment. The next action and ownership appear in the client view and portfolio queue. |
| 09 | Post-publication follow-up | Record the shipped URL and date, set a follow-up due date, and let the strategist rerun the original prompt versions on demand. Link the new answers to the brief and show relevant baseline and follow-up excerpts, mention counts, and citations. Flag changes in collection method or prompt wording that affect comparability. | A completed brief appears in the due queue, and a rerun links to the shipped work and original baseline. The comparison describes the sampled change and distinguishes sample history from live results. |
| 10 | Portfolio queue and client recap | Show accounts with pending approvals, actions with owners, and due follow-up checks. Export a client-specific Markdown recap with the agency’s diagnosis, each team’s contribution, observed changes, and next decisions. Include dates, successful sample counts, and collection method in the recap. | The portfolio displays work from both demo accounts. Exporting one account’s recap includes only that account’s records. The export identifies who executed the work and who owns the next action. |

### Measurement and collection rules

- **Mention rate** is successful answers containing the brand divided by successful answers in the selected sample. Count each brand once per answer and match saved names and aliases. Support a manual correction when the match is ambiguous.
- **Owned citation rate** is successful answers with a visible citation to a saved client domain divided by successful answers. Display zero successful answers as no data.
- Keep sample and live results identifiable in the dashboard and exports. Comparisons use the same prompt versions and collection method by default. A before-and-after change describes the selected sample and does not establish which action caused it.
- Use the OpenAI Responses API with web search as the default live integration. Keep the model configurable, store returned citation links, and label results as OpenAI API web-search samples. Keep keys in server-side environment configuration and accept only the fields required for the selected operation. [OpenAI web search documentation](https://developers.openai.com/api/docs/guides/tools-web-search)

## 4. Deliverables

1. **Runnable starter source code** with a local setup, persistent project data, a demo data loader, and one optional live provider integration.
2. **Two fictional client projects** with ten approved prompts total, seeded baseline and follow-up answers, representative citations, and examples of agency and in-house ownership.
3. **Editable project templates and rules** for buyer prompts, priority inputs, brief content, and execution ownership.
4. **Markdown exports** for an approved execution brief and a client review recap.
5. **Repository handoff documentation** with setup, sample and live mode instructions, environment configuration, metric definitions, a demo walkthrough, and an open-source license selected by EfficiaLabs before public release. The deliverable is a release-ready package.
6. **Verification record** covering the sample workflow, a live smoke check when valid credentials are available, failed or partial runs, and account-specific exports.

## 5. Delivery stages

| Stage | Completion checkpoint |
|---|---|
| 1. Client setup and evidence | Both fictional accounts load with saved playbooks and prompts. The sample run displays persisted answers, metrics, and citations. Live provider setup is documented. |
| 2. Prioritization and delivery | A strategist can review a gap, see its priority reasons, approve a brief, and route it to either execution owner. |
| 3. Follow-up and release handoff | An operator can record shipment, compare a follow-up run, and export the recap. A fresh setup reproduces the demo using the README. |

EfficiaLabs reviews the demo scenario and acceptance results, supplies a test API key for live verification if available, and chooses the repository license. The implementation team delivers the starter, fixtures, documentation, and verification record. Delivery dates, fees, and ongoing support are separate commercial decisions.

## 6. Scope boundaries

The starter includes manual runs and follow-up due dates, one live provider, internal records, and manual handoff via Markdown. Additional providers and automated job schedules, client logins and production permissions, cloud hosting, task-system and CMS integrations, PDF and white-label exports, CRM and search analytics integrations, automated outreach or publishing, and video production sit outside this delivery. Open-source publication is a separate release step. The [full feature inventory](<AI Visibility Tracker - Feature Inventory.md>) retains these options for later selection.

## 7. Final acceptance walkthrough

From a fresh setup using sample data, an agency operator opens the two client projects, runs the approved questions, inspects a competitor gap, and approves an evidence-linked brief. The operator shows how the same kind of gap routes to the agency writer for one account and the in-house editor for the other. They change the execution owner, confirm the revised handoff, record shipment, run a seeded follow-up, and export a recap for the selected client. The recap shows what changed in the sampled answers, who did the work, and who owns the next step.

The acceptance check also covers a failed request and a partial run. When valid live credentials are supplied, verify one real answer, any citations the provider returns, and persistence after reload. Record the live verification status separately from the sample walkthrough.

**Scope reference** · [Video and starter feature shortlist](<AI Visibility Tracker - Video and Starter Feature List.md>)
