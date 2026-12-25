# Mathematical specification for evidence-1

Every coefficient, threshold and interval here is an **engineering assumption**. The numbers keep behavior inspectable and bounded. No learner data were used to estimate them. Read [the evidence review](research.md) for the general findings and [the negative results](results/interpretation.md) before interpreting any index.

## 1. Unit of evidence

Work with one learner, one curriculum namespace and server milliseconds. A day is exactly 86,400,000 ms. Replay unique attempts in ascending order of (time, attempt ID), with UTF-16 code-unit order for ties. A question has one scored concept, one primary coverage objective, one section, a stable near-duplicate family, and zero or more related tags. Several different families may share a broad tag. Families partition evidence within a concept. Broad tags are a weaker cue-sharing signal across concepts.

For each concept-family pair keep positive and negative masses $p_f,n_f$, initially zero. At each exposure, including a practice mock, and finally at the query time, multiply both by

$$
d(\Delta)=2^{-\Delta/H}
$$

where $\Delta$ is the elapsed time in days since this family's last update and $H=14$ days by default. Half-life is configurable in [1,365]. This is loss of evidential relevance. It does not assert a physiological forgetting rate. Extremely old evidence may underflow harmlessly to zero. Retain exposure identity and due dates.

A mock records familiarity and group recency. Its outcome never updates the masses, stage, clean-success timestamp or error list. A concept with only mocks has no practice projection. All previous exposures, including mocks and hints, count for determining repeats. The first Learn row starts a schedule.

## 2. Observation weight

For a Learn attempt define the following quantities using history strictly before this attempt.

- $y=1$ for correct, 0 otherwise. $k\ge2$ is the number of single-key alternatives, default 4. Blind uniform choice has chance $1/k$. The multiplier $1-1/k$ deliberately discounts positive evidence. It is neither a likelihood correction nor a classifier of who guessed.
- A *massed* attempt follows any exposure in this concept-family by less than one day. A *clean* observation has no pre-answer hint, no revealed feedback and is not massed. Elapsed response time plays no role.
- Novelty $v$ is 0.35 for the same logical item in this concept, including a revised version. It is 0.6 for an unseen sibling of a known family and 1 for a new family.
- Related multiplier $r$ is 0.5 if any matching explicit related tag appeared within the previous ten minutes, otherwise 1. This check uses all prior exposures, including other concepts. Include the concept tag if a broad within-concept cue discount is desired.

Use the first applicable row.

| Condition | Weight $w$ |
| --- | ---: |
| Feedback was visible before commitment | 0 |
| Correct and clean | $(1-1/k)vr$ |
| Other correct | 0 |
| Wrong with a hint or massed | 0.5 |
| Other wrong | 1 |

For the touched family, after decay, update

$$
p_f \leftarrow (1-w)p_f + wy,\qquad
n_f \leftarrow (1-w)n_f + w(1-y).
$$

This is a bounded replacement rule. A fresh unassisted error can replace old favorable evidence in that family. Success after an error usually replaces only part of the negative evidence. A revealed answer adds no evidence in either direction. Giving corrective feedback **after** commitment leaves this answer eligible for its ordinary weight.

## 3. Concept projection

Sum the decayed masses $P=\sum_f p_f$, $N=\sum_f n_f$. The engine returns `successes` and `failures` in these units. Actual attempt counts are separate.

$$
M=\frac{1+P}{2+P+N},\qquad U=\frac{2}{2+P+N}.
$$

$M$ is a practice scheduling index shrunk toward 0.5. $U$ is the fraction of the denominator contributed by the two neutral units. It measures scarcity of evidence. It is blind to conflict at equal mass. Equally strong conflicting outcomes can produce $M=0.5$ with lower $U$ than a cold start. Neither output is a calibrated probability, confidence interval, causal effect or certificate. In particular, 0.5 means neutral, distinct from the four-choice blind baseline 0.25.

**Bound.** Initially each family sum is 0. Decay never increases it. The update sends a sum $s$ to $(1-w)s+w$, a convex combination of $s$ and 1. Thus $0\le p_f+n_f\le1$ by induction. For $F$ observed families, $1/(2+F)\le M\le(1+F)/(2+F)$ and $U\ge2/(2+F)$. Even endless correct siblings in a single cluster cannot push $M$ above 2/3. A concept with few families has a structurally lower ceiling. Do not compare these indices as normalized grades.

**Aging.** In an idle period both sums scale by the same $d$. Hence $M-0.5=d(P-N)/(2(2+d(P+N)))$. Favorable evidence falls toward neutral and unfavorable evidence rises toward neutral. $U$ rises toward 1. A rise from a low score reflects increasing uncertainty. An overdue concept stays due.

## 4. Calendar and error rules

At first Learn exposure set stage $j=0$ and due time to that instant. Process the following cases in order after the observation update.

1. A wrong answer without prior solution reveal sets stage zero, clears that family's clean timestamp and requests review ten minutes later. If unhinted, append the time, family and optional teacher-coded error tag. Repeated wrong attempts can renew this short delay. Do not interpret a hinted error as evidence of a specific misconception.
2. A clean correct answer records that family's clean timestamp and clears the concept's unresolved error list. If the concept is due, increment $j$ by one, capped at 5 when at least two families have clean timestamps within 30 days and the gap since the preceding concept exposure is at most 30 days. Otherwise cap at 1. Next review is the current time plus $2^{j-1}L$ days rounded to the nearest millisecond. Default $L=1$, configurable in [0.25,4]. Default intervals are 1, 2, 4, 8 and 16 days. An early clean success does not postpone review.
3. For remaining hinted or solution-revealed answers reset the stage to zero. Request an unaided check in ten minutes, preserving an earlier existing due date except on the first Learn attempt. Remaining massed correct answers leave the schedule alone.

At reporting time keep unresolved unassisted errors no more than 30 days old. `errors` counts these attempts including repeats. A tag becomes a `suspectedTags` entry only when represented in at least two distinct families in that list. Two different option letters may express one misconception. Two identical letters may express different ideas. The signal requests an explanation and another probe. A single clean success clears it as a conservative operational rule, without proving the misconception resolved. Tags never enter readiness scoring.

## 5. Selection

Apply positive admission and uniqueness checks in [the API contract](api.md) before ranking. Exclude previously answered IDs for the requested session and extra blocked IDs. If the canonical event count modulo 4 equals 3 and a candidate without a Learn concept projection exists, restrict this draw to such candidates. This gives discovery a place even when errors recur. The count includes mocks. No guarantee of complete coverage follows under changing filters, interruptions or catalog revisions.

For each remaining candidate let $D$ indicate that it is due, including equality. Let $A$ be nonnegative days overdue, $E$ the unresolved error count, $C$ the indicator for no Learn projection, $n_s,n_o$ the full historical exposure counts for its section and objective. Use $M=0.5,U=1,D=E=0$ for a cold concept. Sum all rows in order.

| Returned factor | Value |
| --- | --- |
| due | $D(4+\min(8,0.5A))$ |
| remediation | 0 if $E=0$, otherwise $0.2+D+\min(0.6,0.2E)$ |
| coverage | $4.5C+0.6/(1+n_s)+0.5/(1+n_o)$ |
| weakness | $1-M+0.3U$ |
| novelty | 1.2 for an unseen concept-family, else 0.5 for a globally unseen logical ID, else 0 |
| difficulty | $-0.3 \lvert d-t\rvert$ for editorial difficulty $d$ and target $t$ |
| interference | Add −3 if linked to the last exposure within ten minutes, −0.6 if linked to the penultimate within ten minutes, and −1.5 if this concept-family was seen less than one day ago |
| exploration | $0.2h/2^{32}$, with $h$ the unsigned 32-bit mix of seed and logical ID in [selection.ts](src/selection.ts) |

Target 1 for a cold concept, $M<0.5$ or any unresolved error. Otherwise target 2 below 0.7, and 3 at or above 0.7. A link means equal concept, equal family name or overlapping explicit related tags. Use globally namespaced family names. Evidence uses the stricter concept-family key. Recency boundaries are exclusive. Coverage and novelty counts do not expire.

Choose the maximum, breaking exact ties by ascending logical ID. Exploration cannot overturn a deterministic gap of 0.2 or more. It is a bounded nudge, with no uniform exploration guarantee. The reason describes the winner's condition, and the returned factor vector gives the actual tradeoff. Due dates are priorities, not deadlines or a hard ban on early review. Items with no eligible alternative may repeat across sessions.

## 6. Worked examples

**Timeline.** Use the first four synthetic items in fixture order, four choices each. The first pair shares a family. Each later item starts a distinct family. With defaults, at day 1 the first family contributes $0.75\times2^{-1/14}=0.713771$. The second family contributes 0.75. At day 3 decay both by another two days and add a new unit of negative evidence.

| Time | Response | P | N | M | U | Next due |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 0 | Correct | 0.750000 | 0 | 0.636364 | 0.727273 | Day 1 |
| 1 minute | Correct sibling | 0.749974 | 0 | 0.636360 | 0.727280 | Day 1 |
| Day 1 | Correct new family | 1.463771 | 0 | 0.711297 | 0.577405 | Day 3 |
| Day 3 | Wrong new family | 1.325772 | 1 | 0.537655 | 0.462345 | Day 3 plus 10 minutes |

**Cold selection.** With just those four items, no history and seed 19, `toy-signs-0-v0` scores $5.6+0.8+1.2+0.134898750484=7.734898750484$. It is the sole difficulty-1 variant. The next closest difficulty costs 0.3, larger than the exploration range. [Executable examples](tests/model.test.mjs) check the choice and all four rows.

**Readiness.** A first, complete, independent held-out form with 18/20 signs and 13/20 rules contributes those separate counts. A later perfect repeat contributes nothing. Another distinct qualifying form with 17/20 and 15/20 yields 35/40 and 28/40. These are descriptive totals. A small sample, form difficulty and nonrandom completion all limit interpretation.
