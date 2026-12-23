# Pending 600-question integration

**Blocked on the source archive.** No submission was present with the handover message. The 600 additional questions and their illustrations have not been received, inspected, validated or merged. Independent factual and visual review remains open. No new educational text was created for this branch.

## Scope and release boundary

The reference release contains 46 questions (20 signs and 26 rules). The expected submission is 600 additional IDs, giving 646 total in the isolated review environment. No baseline ID may be revised, deleted or recycled by this intake. GitHub JSON is the canonical source. Keep the original archive outside the working tree, inspect it before executing any supplied tool and document normalization changes. Store the pending JSON and artwork under review/ outside content/ and public/. Never run the review batch against hosted accounts.

The normal application accepts only verified questions. Existing staging and seed checks exclude pending rows. The review command writes only to a disposable test directory and an in-memory PGlite database. It changes the bank selection in a temporary copy of the client and preserves the pending flags and null verification dates. The review build has no account access. The mock migration is for local review only and has not been applied to production.

## Evidence on a synthetic workload

The test fixture uses 600 generated IDs, placeholder prompts and copies of existing metadata in the nine planned topic counts. No generated fixture is committed as study material. Synthetic evidence establishes software behavior only.

| Check | Result |
| --- | --- |
| Baseline structure, versions and handover | 46 current items preserved |
| Temporary database | All 646 keys matched the expected answer, section and concept |
| Marking | Every key accepted its correct answer and rejected a wrong answer in the client. SQL scoring checked on submitted sessions. |
| Progress | An existing graded attempt was unchanged after expansion. A missed addition appeared in weak-topic practice. |
| Rotation | In 25 mocks per selector, both guest and SQL paths used 20 distinct signs and 20 distinct rules per exam. Each section exhausted unseen keys before reusing older keys. |
| Mobile | Chromium touch emulation for iPhone 13 and Pixel 5 passed selection, reload, submission, progress totals, layout and decoding the four baseline SVGs. Physical devices remain untested. |
| Actual submission | No evidence yet. All 600 questions, artwork, supplied documentation and review provenance remain outstanding. |

## Reproduction and intake

1. Use Node 24, Python 3 and Chromium. Run `npm ci`, `npm test`, `npm run e2e` and `npm run test:scale`. The last command explicitly labels its data synthetic.
2. When the original ZIP arrives, record its checksum and full manifest, review documentation, source and artwork provenance, validate all archive paths and inspect the supplied tooling. Report missing files, unexpected formats, ID collisions and conflicting claims before changing content.
3. Follow [the authoring contract](../content/HANDOFF.md) for a normalized pending batch. Run `npm run validate:batch -- DIR`, then `npm run review:600 -- DIR`. The second command requires 600 additions, all pending with null verification dates. It reports issues and coverage before exercising the temporary database and browser. Keep each rejected record traceable. The duplicate detector uses normalized text and token overlap and needs human review for meaning.
4. Replace the outstanding rows of this report with actual results per topic, image inventory, duplicates, answer errors, source references and unresolved questions. Keep this pull request in draft until the scope is clear. A structural pass never certifies factual accuracy or authorizes release.
