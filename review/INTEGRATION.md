# Review report for G1-Academy-600.zip

**All 600 additions passed the application’s structural checks after metadata normalization. All remain pending.** The family site, guest site, hosted database and existing learner records were untouched during this intake. Independent factual and visual verification is outstanding. Keep this pull request in draft.

[Pending JSON](pending/questions.json) · [Concepts](pending/concepts.json) · [New SVGs](pending/public/art) · [Accessible descriptions](pending/alt.json) · [Source counts](intake/source-index.json) · [Provenance](intake/provenance.json) · [File hashes](intake/sha256.json)

## What arrived

The ZIP SHA-256 is `1c791369ddf58081fb1d7d02d955a411b189c01f533fc90b47f9cd5dbc405e3e`. All 42 entries were extracted and hashed. The package includes its README, preview HTML, reviewer CSV, Python validator, five JSON files and 33 SVGs. The instructions describe an additive, unofficial, independently unreviewed draft. The Git blob of the original 46 questions matches the supplied baseline `4a337f536784fc58e94f84ce80266d450b2ea1de`. No original question, key, artwork, version hash or archive entry changed.

The preview's question array and all 600 CSV rows match the supplied JSON, including the options, keyed answers, explanations and references. Reviewer decisions were blank. All 33 embedded illustrations match their files after removing surrounding whitespace. In isolated mobile Chromium, selecting every supplied key in the author's preview displayed its expected feedback and reference, without overflow. This establishes consistency only.

## Schema and images

The supplied validator passed standalone. Its checkout mode stopped at its schema equality check. The [submitted schema](intake/schema.json) requires a string date even for pending items. The [application schema](../content/schema.json) requires null until review. All 600 raw records had the same drafting date in that field. The pending JSON retains every ID, version, status, prompt, option, key, explanation, classification, difficulty, source and artwork reference. Only the date moved to [provenance](intake/provenance.json). An automated test restores the original field in memory and checks the exact SHA-256 of the submitted questions file.

The four supplied baseline SVGs differed only by a final newline. The existing files are reused. All 29 new SVGs are preserved byte for byte under review/pending/public/art. The package lacked an alt-text file. New descriptions were written after rendering the diagrams. All references, allowed SVG markup and browser decoding passed. No missing or unreferenced artwork was encountered. The intake uses the supplied 190 concepts and ten new Ontario source aliases with seven existing aliases. All 17 indexed URLs matched Ontario search results. Direct page retrieval was blocked in this environment. Source availability at release, current wording and support for each answer still require review.

## Coverage

| Topic | Existing | Pending | Combined | Pending concepts | Illustrated additions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Road signs | 20 | 160 | 180 | 80 | 11 |
| Signals & markings | 4 | 52 | 56 | 13 | 11 |
| Intersections | 5 | 32 | 37 | 8 | 7 |
| Lanes & passing | 2 | 64 | 66 | 16 | 1 |
| Parking | 3 | 40 | 43 | 10 | 0 |
| G1 licensing | 4 | 40 | 44 | 10 | 0 |
| Penalties | 2 | 40 | 42 | 10 | 0 |
| Defensive driving | 4 | 104 | 108 | 26 | 4 |
| Sharing the road | 2 | 68 | 70 | 17 | 6 |
| **Total** | **46** | **600** | **646** | **190** | **40** |

All additions are version 1, on-047 through on-646. Each has four distinct options, one valid answer key, a nonempty explanation, a topic, a difficulty and a mapped source and reference. The 2,400 options divide evenly by correct position with 150 keys each. Difficulty counts are 217 at level 1, 321 at level 2 and 62 at level 3. There are 160 sign and 440 rule additions. The combined pool has 180 signs and 466 rules.

## What the automated tests established

- All 18 automated tests passed. No duplicate IDs, normalized duplicate prompts or near duplicates at the 0.82 word-set Jaccard threshold were found in the combined pool. Paraphrases remain possible. The 190 draft coverage advisories reflect zero independently approved variants for each new concept.
- Both the client and the in-memory PostgreSQL marker accepted the supplied answer and rejected a wrong alternative for each of 646 keys. The review harness kept an existing graded session unchanged after expansion. A new wrong answer appeared in weak practice. The administrator saw the matching learner record. Both cross-learner reads and the administrator write were denied.
- Guest and SQL selection each ran 25 mocks against the actual combined data. Every mock had 20 signs, 20 rules, 40 distinct keys and 40 distinct study groups. All 180 signs appeared by mock 9 and all 466 rules by mock 24 in each path. Selection favors groups with unseen variants, then older exposure. A section with fewer than 20 groups uses the original distinct-key fallback.
- The isolated review client passed iPhone 13 and Pixel 5 touch emulation in Chromium for mock selection, reload, submission, progress, layout and decoding all 33 SVGs. Physical devices and native Safari remain untested. The existing SQL-backed browser suite also passed.
- Both ordinary builds contained 46 original IDs, zero pending IDs and only four baseline illustrations. The seed generator excluded the pending IDs and staging refused the batch. No hosted migration, seed or build was deployed.

## Open editorial decisions

1. Independently assess all 600 records and 33 drawings. In particular, verify the legal exceptions, measurements, penalties, road markings, school bus cases and child restraints identified for review by the author. Check all distractors and confirm visual origin and permission. Difficulty is an estimate.
2. Only 11 of 160 new sign items use any illustration. Three use sign artwork and eight use context diagrams. The other 149 are text-only. The package is insufficient for a comprehensive visual sign-recognition assessment.
3. Review the [12 provisional concept mappings](pending/study-groups.json). They join related older and newer objectives for sampling and weak-area analysis without renaming stored keys. For example, on-032 and on-305 both address downhill parking. Cross-category overlaps such as on-025 and on-235 are deliberately left for editorial judgment. Grouping is an application decision, not a finding of factual equivalence. The underlying 210 concept IDs remain intact.
4. Record per-ID decisions, supporting sources, dates, reviewer and unresolved issues in a review sidecar. Keep unresolved records pending. Review the original 46 separately. The full-curriculum readiness gate remains off.

## Reproduce without publishing

Use Node 24, Python 3 and Chromium. Run `npm ci`, `npm test`, `npm run validate:batch -- review/pending`, `npm run review:600 -- review/pending`, `npm run e2e`, `npm run family` and `npm run demo`. The isolated review command loads the draft into a disposable copy of the app and an in-memory PGlite database. It does not run the author's scripts, alter statuses or use live credentials. The older `npm run test:scale` remains a separate synthetic regression test.

The canonical draft lives in GitHub under review/pending. The proposed mock migration adds a study_group column. It must precede any use of the new seed generator on a future release database. The production mapping is empty. Only after explicit review and authorization should a release use approved mappings, stage approved records and illustrations, update version hashes, rehearse the complete seed in staging, and coordinate the frontend and database. Never seed a partial delivery.
