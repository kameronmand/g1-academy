import {canonical, check, compare, DAY, MINUTE, policy, time} from './guards.ts'
import type {Attempt, ConceptState, Legacy, Policy, State} from './types.ts'

interface Family {
  last: number
  positive: number
  negative: number
  lastClean: number | null
}

interface Track {
  concept: string
  learned: boolean
  exposures: number
  items: Set<string>
  families: Map<string, Family>
  lastAt: number
  dueAt: number
  stage: number
  mistakes: {at: number, tag?: string, family: string}[]
}

const horizon = 30 * DAY

function cleanCount(t: Track, now: number) {
  let n = 0
  for (const f of t.families.values()) {
    if (f.lastClean !== null && now - f.lastClean <= horizon) n++
  }
  return n
}

function decay(f: Family, at: number, p: Policy): void {
  const keep = 2 ** (-(at - f.last) / (p.halfLifeDays * DAY))
  f.positive *= keep
  f.negative *= keep
  f.last = at
}

function summarize(t: Track, now: number, p: Policy): ConceptState {
  let successes = 0
  let failures = 0
  for (const f of t.families.values()) {
    decay(f, now, p)
    successes += f.positive
    failures += f.negative
  }
  const evidence = 2 + successes + failures
  const mistakes = t.mistakes.filter(x => now - x.at <= horizon)
  const tags = new Map<string, Set<string>>()
  for (const x of mistakes) {
    if (!x.tag) continue
    const families = tags.get(x.tag) ?? new Set<string>()
    families.add(x.family)
    tags.set(x.tag, families)
  }
  return {
    concept: t.concept, exposures: t.exposures, items: t.items.size,
    families: t.families.size, cleanFamilies: cleanCount(t, now),
    successes, failures, mastery: (1 + successes) / evidence, uncertainty: 2 / evidence,
    lastAt: t.lastAt, dueAt: t.dueAt, stage: t.stage, errors: mistakes.length,
    suspectedTags: [...tags].filter(([, set]) => set.size >= 2).map(([tag]) => tag).sort(compare)
  }
}

/** Recompute from authoritative observations. No global state, implicit time or mutation of inputs. */
export function replay(userId: string, input: readonly Attempt[], now: number, options: Partial<Policy> = {}): State {
  const p = policy(options)
  const events = canonical(userId, input, now)
  const tracks = new Map<string, Track>()
  const stable = new Map<string, string>()
  const related = new Map<string, number>()
  for (const e of events) {
    const {item: i, at} = e
    const key = JSON.stringify([i.concept, i.id])
    check(!stable.has(key) || stable.get(key) === i.family, 'Changed family within logical item')
    stable.set(key, i.family)
    const t: Track = tracks.get(i.concept) ?? {
      concept: i.concept, learned: false, exposures: 0, items: new Set(), families: new Map(),
      lastAt: at, dueAt: at, stage: 0, mistakes: []
    }
    tracks.set(i.concept, t)
    const prior = t.families.get(i.family)
    const f: Family = prior ?? {last: at, positive: 0, negative: 0, lastClean: null}
    const massed = prior !== undefined && at - prior.last < DAY
    const recentlyRelated = i.related.some(g => at - (related.get(g) ?? -Infinity) < 10 * MINUTE)
    const repeat = t.items.has(i.id)
    const gap = at - t.lastAt
    decay(f, at, p)
    t.families.set(i.family, f)
    t.exposures++
    t.items.add(i.id)
    t.lastAt = at
    for (const g of i.related) related.set(g, at)

    // Mocks count for exposure, but their scores live outside the practice estimator.
    if (e.mode === 'mock') continue
    const firstLearn = !t.learned
    if (firstLearn) {
      t.learned = true
      t.dueAt = at
    }
    const clean = !e.hinted && !e.feedbackBefore && !massed
    const novelty = repeat ? 0.35 : prior ? 0.6 : 1
    const w = e.correct
      ? clean ? (1 - 1 / (i.choices ?? 4)) * novelty * (recentlyRelated ? 0.5 : 1) : 0
      : e.feedbackBefore ? 0 : e.hinted || massed ? 0.5 : 1
    f.positive = (1 - w) * f.positive + (e.correct ? w : 0)
    f.negative = (1 - w) * f.negative + (e.correct ? 0 : w)

    if (!e.correct && !e.feedbackBefore) {
      if (!e.hinted) t.mistakes.push({at, family: i.family, ...(e.errorTag ? {tag: e.errorTag} : {})})
      f.lastClean = null
      t.stage = 0
      t.dueAt = at + 10 * MINUTE
    } else if (e.correct && clean) {
      f.lastClean = at
      t.mistakes.length = 0
      // Extra early successes do not push the due date away.
      if (at >= t.dueAt) {
        const cap = cleanCount(t, at) >= 2 && gap <= horizon ? 5 : 1
        t.stage = Math.min(cap, t.stage + 1)
        t.dueAt = at + Math.round(DAY * p.intervalScale * 2 ** (t.stage - 1))
      }
    } else if (e.hinted || e.feedbackBefore) {
      // Seek an unaided check before resuming long intervals.
      t.stage = 0
      t.dueAt = Math.min(firstLearn ? Infinity : t.dueAt, at + 10 * MINUTE)
    }
  }
  const concepts = [...tracks.values()].filter(t => t.learned).sort((a, b) => compare(a.concept, b.concept))
    .map(t => summarize(t, now, p))
  return {schema: 2, model: 'evidence-1', userId, now, policy: p, events, concepts}
}

/** Trust the ledger, never serialized aggregates. Unknown versions fail closed. */
export function restore(userId: string, data: State | Legacy, now: number): State {
  check(data.userId === userId, 'Foreign checkpoint')
  if (data.schema === 1) return replay(userId, data.attempts, now)
  check(data.schema === 2 && data.model === 'evidence-1', 'Unsupported checkpoint')
  // Restoring a persisted projection is forward only. For a historical view, replay
  // an explicitly cut ledger instead. Never infer a lost policy value from defaults.
  time(data.now, time(now))
  check(Array.isArray(data.events), 'Missing checkpoint ledger')
  for (const row of data.events) time(row.at, data.now)
  check(!!data.policy && Object.hasOwn(data.policy, 'halfLifeDays') &&
    Object.hasOwn(data.policy, 'intervalScale') && Number.isFinite(data.policy.halfLifeDays) &&
    Number.isFinite(data.policy.intervalScale), 'Incomplete checkpoint policy')
  return replay(userId, data.events, now, data.policy)
}
