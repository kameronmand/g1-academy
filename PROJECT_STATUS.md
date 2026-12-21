# Handover · 2026-12-21 · work
Phase 1. Inspected existing resources, checked DriveTest format (see decisions), confirmed target and copied the brief with its private link omitted. Cloud proxy returns CONNECT 403 for the project API. Environment grant unavailable under the published configuration. Supabase management connector works. Next build versioned content, session storage and tests. Do not enrol learners yet.

Phase 2. 46 starter questions, 20 concepts, nine categories and four diagrams. See content/AUDIT.md for the factual pass. npm run validate checks structure and versions. Next verify marking, authentication boundaries and persistence.

Phase 3 database. Applied academy migration via connector, loaded 46 answer keys. tests/roles.sql passed in a rollback transaction on the live project and locally in PGlite. Verified zero users and sessions afterwards. Advisor reports default-deny RLS (intentional), two warnings for a pre-existing public.rls_auto_enable() unrelated to Academy, and no performance findings. Review with owner before altering that function. Still need an Auth/API smoke test. Next run the frontend against the same SQL locally.
