# G1 Academy question bank handoff

## Assignment for ChatGPT

Produce original, source-grounded Ontario G1 questions and arrange independent factual and visual review. Codex owns the app, staging, database and deployments. Do not wait for the full curriculum to return a reviewed batch. Start by increasing sign variety. The starter has exactly 20 sign items, so every 20-sign mock repeats them.

The single-file JSON is a **reference bundle**. Use its `schema` to author each question. Its `questions` array is the current bank. Return only new or revised records in a bare JSON array. Never return the entire reference bundle as an import. The ZIP also includes the individual files and a local checker. Use the current repository snapshot before allocating more IDs. Use the current version registry before allocating new IDs. The staging release includes current and archived published versions. Coordinate new IDs with the project owner and keep confidential assessments in the separate server-side workflow.

## Deliver one directory per batch

- **questions.json** is required. UTF-8, nonempty JSON array. No markdown, comments, duplicate keys, trailing commas or extra record fields. Each object must satisfy content/schema.json (JSON Schema draft-07). Use the first record of content/questions.json as an exact shape example.
- **concepts.json**, **sources.json** and **alt.json** are optional objects containing additions only, in the same formats as the corresponding content files. Omit them for existing mappings. Do not overwrite existing keys.
- **public/art/** contains only new referenced SVGs. Existing diagrams may be reused by key.
- **REVIEW.md** is an editorial sidecar for the human handoff, outside the question schema. For each ID and version, record the authoritative page, heading or statutory section, access date, rationale for the one correct option and rejection of distractors, visual origin and reuse permission if applicable, independent review outcome and any unresolved issue. Never put personal learner data here. This file does not ship automatically.

Send unresolved material as a separate draft batch. Do not call a draft verified. For the initial 46, `verified` records the original source check only. Independent accuracy review is still outstanding. Review those records too. State any conflict between the law and handbook explicitly and withhold the affected material pending resolution.

## Fields and release rules

| Field | Requirement |
| --- | --- |
| id, version | Stable ID matching on- followed by at least three digits. Start at integer 1. For a correction keep the ID and advance exactly one version. Never recycle retired IDs. |
| section | Exactly signs for Road signs, rules for all eight other categories. |
| concept | A stable lowercase slug in concepts.json. One learning objective per concept. Use distinct IDs for meaningful variations. |
| category, subcategory | Exact values from that concept, including case and spacing. The categories and provisional targets are in topics.json. |
| source, reference | Exact URL and specific heading from that concept. The URL must also be a value in sources.json. Use official HTTPS pages under www.ontario.ca. For a new source, add an unused lowercase slug and URL. If the source or heading differs, propose the mapping separately. Record supplemental evidence in REVIEW.md. |
| prompt | A clear standalone question that is original across the whole bank. Specify relevant conditions. |
| options | Object of four distinct nonempty strings under a, b, c, d. Never use an array. No positional references such as “both A and C”. The app shuffles the display. |
| correct | A single lowercase option key, independent of display order. |
| explanation | Explain the rule and why it applies in plain language. Do not depend on displayed option letters or positions. |
| difficulty | Integer 1 for recall, 2 for application, 3 for multi-condition reasoning. |
| asset | Required. Either null or the SVG filename stem described below. |
| status, verified | Use pending with null while drafting. After review use verified and an actual nonfuture YYYY-MM-DD date. Only reviewed batches are eligible for staging. Do not fabricate a review or date. |

Check time limits, distances, penalties, licence conditions and exceptions against current government sources. The app's 20 signs plus 20 rules and 16-per-section threshold are training settings. Do not cite them as evidence of official test rules. A validation pass checks structure, references and counts. It cannot decide what is true, whether a diagram is accurate or whether an independent review occurred.

## Taxonomy and coverage

Use content/concepts.json for the current mapping and content/topics.json for the category names, sections and provisional distribution. The supplied coverage.json reports verified counts by section, topic and concept. The 600 total is a planning target. All nine topics must remain represented. Each concept needs at least two verified variants for release. Provide genuinely different scenarios, avoid cosmetic substitutions, and test both recognition and application. Pending records are never part of a release. Keep a paired set for each new concept in its first approved batch.

For a new concept, add one entry to batch concepts.json with exactly category, subcategory, source and reference. Concept and source keys start with a lowercase ASCII letter, followed by lowercase letters, digits or hyphens. The session settings field has a 250-character limit for the combined filter, category and concept. Keep slugs short. Discuss changes to existing mappings or new root categories with Codex first.

## Artwork

For example, asset "yield" resolves to public/art/yield.svg at build time and ./art/yield.svg in the app. Use only lowercase ASCII letters and hyphens for stems. Never include a path, extension, URL, base64 data or HTML in asset. Provide a descriptive, nonempty alt.json entry under the same stem. Describe the visible sign or spatial relationships without explaining the answer. Corrections to published artwork require a new stem and a revised question. Keep prior files for historical reports.

Use accurate original vectors or official graphics with documented permission. No generative approximations of signs. Validate proportions, shape, wording, symbols, colour and Ontario applicability. SVGs must be well-formed, with the SVG namespace and a positive viewBox. Use svg, g, title, desc, path, rect, circle, ellipse, line, polyline, polygon, text and tspan only. Use presentation attributes. No scripts, event handlers, styles, links, external resources, processing instructions or DOCTYPE. The checker verifies files and markup. It does not inspect the depicted traffic rule.

## Validation and import

In the ZIP root or repository, use Node 24 and run `npm ci` once. Keep delivery files outside the tracked content directory.

1. `npm run validate` checks the installed snapshot against recorded hashes and prints coverage.
2. `npm run validate:batch -- /absolute/path/to/batch` checks a batch against the snapshot without changing it. Duplicate checks apply across the combined current prompts after case and punctuation normalization. A word-set Jaccard similarity of at least 0.82 also fails. This is a heuristic. Pending batches report verified coverage gaps as advisories. Resolve those gaps before staging. Check all facts and visual references separately.
3. After independent review, `npm run stage:batch -- /absolute/path/to/batch /absolute/path/to/new-candidate` writes a separate content/ and public/art/ tree. The output directory must not exist. The command preserves old revisions and records the new hashes after validation. It cannot publish or touch a database. Supply the original batch and REVIEW.md to Codex.
4. Codex reviews the diff, merges approved files, runs the tests and both builds, and coordinates the answer-key update with the matching frontend. Only Codex handles deployment. No access token, database credential or service role is needed by the content team.

## Application and storage constraints

The versioned key is id@version. The full prompts, explanations, stable answer text, alt text and artwork are static app data. The database stores key, section, concept, correct and current_version. Historical attempts reference their exact keys. Do not reorder properties on frozen records, change keys in place, delete archived questions or silently replace images. Do not edit versions.json manually. The SQL generator validates the complete bank, preserves retired keys and fails on collisions. Never seed a partial delivery. New content needs both an app rebuild and an aligned database release to work for signed-in learners. The guest prototype is a separate static build with no database access.

Mocks require at least 20 verified items per section. Custom sessions use up to 100 distinct active questions. Analytics operate by concept and key. The readiness assessment remains gated while broader coverage and review are incomplete. Do not infer factual accuracy from counts, schema success or an exam score.
