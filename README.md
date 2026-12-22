# G1 Academy
Independent Ontario G1 study tool. This is a training aid, unaffiliated with the province or DriveTest. See [status](PROJECT_STATUS.md), [requirements](PROJECT_SPEC.md) and [decisions](DECISIONS.md).

[Family sign-in](https://g1-academy-family.kameron-m.chatgpt.site) is a separate account-only build. Use **Use a setup code** with an individual invitation card on first use. Choose a password of at least six characters and save the username from the card. The **Supervisor dashboard** is the administrator view. It covers all learners in this one family. Review [deployment and access](FAMILY.md) before operating the service.

[Try the public prototype](https://g1-academy-demo.kameron-m.chatgpt.site) with **Start quick practice**. The guest demo keeps answers in this tab and never connects to the family database. Run `npm run demo` to generate dist-demo/ independently of the account-enabled build. The demo is published manually.

## Content handoff

[QUESTION_BANK_HANDOVER.json](QUESTION_BANK_HANDOVER.json) contains the exact schema, current questions, taxonomy, coverage, source mappings, SVG artwork, alt text and import instructions in one file. Share this reference with ChatGPT. Return only new or revised records as a batch. Regenerate the reference with `npm run handoff` after any content change. `npm test` checks for drift with `npm run handoff:check`.

[Authoring, review and staging instructions](content/HANDOFF.md) · [question schema](content/schema.json) · [current bank](content/questions.json) · [taxonomy](content/concepts.json)

Run `npm run handoff` with Node 24 and Python 3 to create a ChatGPT-ready JSON and ZIP in test-results/handoff/. Use `npm run validate:batch -- DIR` to check proposals without importing them. Use `npm run stage:batch -- DIR NEW_OUTPUT` only for reviewed content. No draft, test fixture, learner record, secret or database connection belongs in a handoff. Use `npm run test:published` to exercise the public guest URL with Chromium.

## Try it locally

Use Node 24, npm and a recent Chromium. Run `npm ci`, then `npm run dev`. Without local configuration, only guest practice is available. Progress stays in the current tab. Select **Start quick practice** or choose a study mode. Use keys 1–4 to answer and left/right to navigate when permitted. Use **Progress** for past results, topic breakdown and revision.

For a combined local test build run `npm run build` followed by `npm run preview`. Serve the contents of dist/ over HTTPS or localhost, including sw.js and app.webmanifest. Relative asset paths work under a repository subdirectory. Opening index.html with file:// is unsupported. Install from your browser's install or Add to Home Screen command. After the first successful online load, guest practice can run offline. Sign out before sharing a device.

## Manual setup for a separate test environment

1. The existing project already has the migration and starter keys. For a **new isolated test database only**, apply the migrations in order and run the output of `node scripts/seed.mjs` in one transaction against Supabase. The academy schema must remain private. Expose only the public RPC through the Data API.
2. Copy .env.example to .env.local. Supply the project URL and the **publishable** browser key. Never put a secret, service-role key, database password or user credential in a VITE_ variable. Rebuild after changing configuration.
3. In Supabase Auth disable public sign-ups for the private deployment. Use the dashboard to create confirmed test users without sending invitations. Auth alone grants no application access. For each approved UUID, the database administrator inserts a row using the pattern below in the private SQL editor. Use pseudonyms. The last value is true only for the designated supervisor. No client can edit roles. Deleting a member cascades to that member's history, so do not use deletion to pause access.
4. Complete the checks below before enrolling anyone. Explain monitoring to learners and their guardians. Every supervisor can inspect and export all learner history in this installation. Keep downloads on a private device and out of Git. Sign out when finished.

```sql
insert into academy.members (id, alias, supervisor)
values ('<confirmed Auth UUID>'::uuid, '<pseudonym>', false);
```

### Tests and release gates

- `npm run validate` checks content structure and ID hashes. See [curriculum review](content/AUDIT.md) and [source URLs](content/sources.json) for the separate editorial pass. Record reviewed versions via `node scripts/validate.mjs --record`.
- `npm test` runs the deterministic engine tests and a transient PGlite database. The SQL tests use synthetic identities and roll back. Only run them against a hosted database within a transaction that ends in ROLLBACK.
- `npm run e2e` on Linux uses Chromium at /usr/bin/chromium (or set CHROMIUM). It builds a separate test app under test-results/, uses a fixture Auth transport and executes the actual database code in PGlite. It never needs a hosted key.
- `npm run live` builds the configured application and drives a real browser without interception. Use a clean test setup and three disposable synthetic accounts with addresses matching g1-smoke-…@example.invalid. Give the two learners the aliases Smoke A and Smoke B. Assign the third the supervisor role. Set G1_A_EMAIL, G1_A_PASSWORD, G1_B_EMAIL, G1_B_PASSWORD, G1_SUP_EMAIL and G1_SUP_PASSWORD in the ignored .env.local, never in chat or version control. The test creates a timed session for Smoke A, checks saved work after reload, submits it, signs in again separately and checks learner isolation and supervisor visibility. It also lets a one-question session expire for Smoke B and checks the deadline and score through the supervisor account. It leaves the synthetic results for inspection until the administrator removes the temporary accounts. Do not use real student credentials.
- When the live gate passes, exercise installation and recovery on actual Android and iOS devices. Before release, review Auth settings, the curriculum audit and unresolved items in PROJECT_STATUS.md. Repository pushes do not trigger deployment.
