# G1 Academy — Ontario Driving Knowledge Training Platform

## Mission

Build a complete, secure, mobile-first educational application that prepares my family members to pass the Ontario G1 knowledge examination.

The objective is demonstrable learning and examination readiness, not merely producing an attractive quiz website.

This application should operate independently once deployed, with automatic marking, persistent progress tracking and adaptive revision. It must not require ChatGPT or manual marking during normal use.

## 1. Working context and continuity

Consult the private continuity reference supplied separately by the owner (address omitted from this public copy).

Read:

- Continuity/Global-AGENTS.md
- INDEX.md
- Projects/G1-Academy.md

Consult additional relevant notes selectively.

I have already created the following GitHub repository and its Codex Cloud environment:

https://github.com/kameronmand/g1-academy

Use this repository. Do not create a duplicate.

Inspect my existing Recall Player and Writing Sprints applications for useful reusable components, but do not modify them.

Maintain:

- AGENTS.md
- PROJECT_SPEC.md
- PROJECT_STATUS.md
- DECISIONS.md
- README.md

Save this specification in the repository. Keep project documentation current so that a fresh Codex session can resume development without access to this conversation.

## 2. Architecture

Preferred architecture:

- React and TypeScript with Vite, unless a simpler alternative is demonstrably better.
- Responsive, mobile-first Progressive Web Application.
- GitHub for source control.
- Supabase for authentication, database and backend services.
- Static frontend hosting.
- No runtime AI dependency.
- Deterministic marking, scheduling and analytics.

I have already established Supabase. Check whether you can access my intended Supabase project through the available integration. Verify the target project before modifying anything. Do not create duplicate projects unnecessarily.

Use secure environment configuration. Never expose database credentials, secret keys or service-role keys in frontend code or commit them to GitHub.

Prefer free or inexpensive infrastructure. Ask before incurring costs or changing repository visibility.

## 3. Authoritative curriculum

Use the official Ontario Ministry of Transportation Driver's Handbook:

https://www.ontario.ca/document/official-mto-drivers-handbook

Verify the official examination format using:

https://drivetest.ca/tests/knowledge-tests/

Consult Ontario legislation and other authoritative government sources where necessary.

Create a curriculum map and source manifest. Verify current rules, restrictions, penalties and numerical thresholds before publishing questions.

Do not use commercial quiz websites as the primary source. Generate original questions rather than copying proprietary question banks.

## 4. Question bank

Target approximately 600 high-quality multiple-choice questions.

Provisional distribution:

- Road signs: 150
- Traffic lights and road markings: 60
- Right of way and intersections: 80
- Speed, overtaking and lane usage: 70
- Parking and stopping: 40
- G1 restrictions and licensing: 50
- Penalties, alcohol and demerit points: 50
- Defensive driving and emergencies: 60
- Sharing the road: 40

Adjust the distribution after auditing the curriculum.

Every question must have exactly four distinct answer options and one unambiguous correct answer.

Include factual, scenario-based, practical and visual questions.

Store questions independently of application logic in version-controlled JSON files.

Each question requires:

- Stable question ID and version.
- Examination section.
- Category and subcategory.
- Underlying knowledge concept ID.
- Question text.
- Four options with stable IDs.
- Correct option ID.
- Explanation.
- Difficulty.
- Optional visual asset.
- Authoritative source URL and relevant section.
- Verification status and date.

Randomise answer ordering without compromising answer mapping.

Use multiple meaningful variations to test an underlying concept. Avoid superficial duplicates.

## 5. Visual assets

Create accurate road sign SVGs or use official graphics where reuse is permitted.

Do not use generative AI to approximate road signs.

Verify shape, colour, symbols, text and proportions.

Include original intersection diagrams and traffic scenarios where these improve understanding.

## 6. Accounts and security

Support multiple independent student accounts and a supervisor account.

Each student must have separate:

- Learning history.
- Question attempts.
- Examination results.
- Mastery records.
- Weakness profiles.
- Revision schedules.
- Study time.

Use invitation-based or administrator-controlled access.

Collect minimal personal information because the initial learners are minors. Make supervisor monitoring transparent to learners and their guardians.

Implement secure Supabase Row Level Security policies. Students must not be able to access or modify other students' records or assign themselves supervisor privileges.

Test access control using separate student and supervisor test accounts before introducing real learner data.

Use server-side or database-controlled marking and role-sensitive operations where necessary to prevent tampering with stored examination results.

Keep identifiable student information and performance records out of GitHub.

## 7. Learning mode

Allow students to select categories, concepts and question counts.

Show one question at a time, with immediate automatic feedback and an explanation.

Support optional confidence ratings:

- Guessed.
- Unsure.
- Confident.

Support bookmarking, revision and resuming unfinished sessions.

Record incorrect answers as well as correct answers.

Prioritise understanding rather than speed in this mode.

## 8. Custom practice and timed test mode

Allow configurable sessions with:

- Any reasonable question count.
- Quick presets of 5, 10, 20, 40 and 60.
- Specific categories or all topics.
- Unseen questions.
- Previously incorrect questions.
- Weak concepts.
- Bookmarked questions.
- Random mixed questions.
- Timed or untimed sessions.
- Configurable overall time allowance or per-question timing.

Provide a visible timer, progress indicator, navigation and flagging for review.

In test mode, withhold feedback until submission.

Automatically submit when time expires.

Preserve session state during accidental refreshes. Refreshing the page must not reset the timer.

Automatically mark completed and expired sessions and produce detailed reports.

Distinguish unanswered questions from incorrect answers.

## 9. Official-format mock examination

Verify the current Ontario G1 examination format.

The expected format is 20 road sign questions and 20 rules-of-the-road questions, requiring at least 16 correct in each section.

The pass requirement must be applied independently to both sections.

Do not assume a training time limit is an official examination requirement.

Record section scores, total score, pass/fail and examination history.

Minimise repetitive question overlap between mock examinations when practical.

## 10. Adaptive weakness and mastery engine

This is one of the project's most important features.

Track proficiency at both question level and knowledge concept level.

Repeatedly answering an identical memorised question correctly must not automatically demonstrate mastery of the concept.

Use deterministic, documented mastery and scheduling logic.

Distinguish:

- Unseen.
- Weak.
- Developing.
- Mastered.
- Review due.

Consider:

- First-attempt correctness.
- Recent accuracy.
- Repeated mistakes.
- Confidence.
- Distinct question variations.
- Successful delayed retrieval.
- Time since previous attempts.
- Performance with and without immediate feedback.

A guessed correct answer provides weaker evidence than a confident correct answer.

Immediate repetition after an explanation provides weaker evidence than successful delayed retrieval.

Prioritise weak concepts using alternative questions where possible.

Implement configurable spaced-retrieval intervals, initially considering 1, 3, 7, 14 and 30 days.

Generate recommended revision sessions automatically.

## 11. Automatic logging

Record every question attempt, including:

- Student and session IDs.
- Question ID and question version.
- Underlying concept ID.
- Selected answer.
- Correctness.
- Timestamp.
- Response duration.
- Confidence, where provided.
- Session mode.
- Whether feedback was previously available.

Record session start and end times, configuration, completion status, section scores and overall result.

Maintain historical attempts. Use idempotent writes to avoid duplicate records.

Distinguish active study time from idle time where reasonably practical.

Synchronise records across devices. Clearly indicate unsynchronised or failed writes.

## 12. Student dashboard

Display:

- Question and concept coverage.
- Mastered concepts.
- Road sign and road rule accuracy.
- Study time.
- Recent results.
- Weakest concepts.
- Revision due.
- Recommended next session.
- Exam readiness.

Provide straightforward entry points to:

- Learn.
- Custom practice.
- Timed tests.
- Weakness training.
- Mock examinations.

Make it accessible and engaging for teenagers without unnecessary gamification.

## 13. Supervisor dashboard

Allow the supervisor to monitor multiple learners independently.

Display:

- Daily and weekly activity.
- Total active study time.
- Attempts and unique questions seen.
- Curriculum coverage.
- First-attempt accuracy.
- Accuracy by category and knowledge concept.
- Weakness rankings.
- Mastery distribution.
- Mock examination performance.
- Consecutive passes.
- Performance trends.
- Average response times.
- Examination readiness.
- Recent activity.

Allow inspection of individual sessions and question attempts, including original question, selected answer, correct answer, explanation and response duration.

Support filtering and CSV/JSON export.

Consider configurable study targets and assigned revision sessions.

## 14. Examination readiness

Create a transparent readiness assessment rather than an invented probability of passing.

Proposed initial criteria:

- At least 90% question bank coverage.
- At least 90% knowledge concept coverage.
- At least 90% recent examination accuracy in each section.
- Five consecutive full mock examinations with at least 18/20 in each section.
- Previously weak concepts successfully retested after a delay of at least 24 hours.

Make these thresholds configurable.

Clearly explain which criteria are satisfied or outstanding.

## 15. User experience

Build a polished, modern and distinctive application.

Requirements:

- Mobile-first design.
- PWA installation.
- Desktop, Android and iOS browser compatibility.
- Light and dark modes.
- Large touch targets.
- Accessible contrast.
- Clear timers and progress indicators.
- Readable road signs.
- Keyboard navigation.
- Reliable session recovery.

Offline learning is desirable where practical, but must not compromise the integrity or synchronization of progress records.

Avoid unnecessary decorative elements.

The application should be sufficiently intuitive that my family members can start using it without needing me to explain the interface.

## 16. Quality assurance

Create automated validation scripts for the question bank.

Check:

- JSON schema.
- Unique and stable IDs.
- Valid concept references.
- Exactly four distinct options.
- Valid correct answer references.
- Source references.
- Existing image assets.
- Duplicate and near-duplicate questions.
- Curriculum and section coverage.

Perform a separate factual verification pass.

Do not confuse successful structural validation with factual accuracy.

Exclude unresolved or unverified questions from scored mock examinations.

Test:

- Authentication and authorisation.
- Student data isolation.
- Supervisor access.
- Automatic marking.
- Timer expiry.
- Session recovery.
- Synchronisation.
- Mastery calculations.
- Examination readiness.
- Responsive layouts.
- PWA behaviour.

Specifically prove that a mock examination with 20/20 in one section and 15/20 in the other fails.

Perform real end-to-end testing before claiming completion.

## 17. Development workflow

Work in phases.

**Phase 1:** Inspect existing resources, verify official examination requirements, establish architecture, and prepare the repository.

**Phase 2:** Define curriculum, question schema, concept taxonomy and database architecture.

**Phase 3:** Build a working end-to-end vertical slice with approximately 30 verified questions. Demonstrate authentication, automatic marking, timed practice, persistent logging and remote supervisor monitoring.

**Phase 4:** Implement remaining learning modes, adaptive revision, mastery calculations and analytics.

**Phase 5:** Expand and verify the complete question bank.

**Phase 6:** Perform comprehensive testing, security review, visual refinement and deployment.

At each meaningful milestone, update PROJECT_STATUS.md with completed work, verification evidence, outstanding work and the exact next action.

Commit coherent changes to GitHub throughout development. Do not leave important work solely in a temporary cloud workspace.

## 18. Autonomy and priorities

Work autonomously on reversible and low-risk decisions.

Ask for my involvement when credentials, external account access, financial commitments, destructive changes or consequential decisions require it.

If cloud environment restrictions prevent access to Supabase, official sources or deployment services, identify the exact blocker and propose a practical alternative. Do not silently substitute mock data for a working production integration.

Prioritise:

1. Factual correctness.
2. Educational effectiveness.
3. Student privacy and security.
4. Reliability.
5. Usability and visual quality.

The final application should demonstrate the value of a genuinely personalised educational system, not simply replicate a commercially available G1 quiz.

Begin implementation rather than stopping at a proposed architecture. Complete and verify the initial functional vertical slice before spending substantial effort expanding the question bank.
## Final handoff addendum

Learn defaults to Standard with fixed 72-hour concept spacing. Targeted Practice is optional and shares Learn history, while its selection uses canonical committed evidence. Mock draws 20 signs and 20 rules without adaptive weighting and defaults to untimed. The countdown remains an optional training tool. Readiness uses separate server-controlled forms, with 16/20 per section as the internal minimum. Its higher target requires 18/20 per section on three fresh valid forms. Keep its content outside practice, the public repository and static builds. Content requiring legal or exposure review stays unavailable. Production deployment needs separate owner approval after staging.
