import type {Attempt, Item, Policy} from './types.ts'

export const DAY = 86_400_000
export const MINUTE = 60_000
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RangeError(message)
}
export function id(s: string): string {
  check(typeof s === 'string' && s.trim() === s && s.length > 0, 'Expected a nonblank canonical identifier')
  return s
}
export function integer(n: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  check(Number.isSafeInteger(n) && n >= min && n <= max, 'Integer out of range')
  return n === 0 ? 0 : n
}
export function time(n: number, now = 8_640_000_000_000_000): number {
  return integer(n, 0, now)
}
export function flag(value: boolean): boolean {
  check(typeof value === 'boolean', 'Expected a Boolean')
  return value
}
export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
export function chronological(a: {at:number, attemptId:string}, b: {at:number, attemptId:string}): number {
  return a.at - b.at || compare(a.attemptId, b.attemptId)
}

export function policy(p: Partial<Policy>): Policy {
  check(p !== null && typeof p === 'object' && !Array.isArray(p), 'Policy must be a record')
  const {halfLifeDays = 14, intervalScale = 1} = p
  check(Number.isFinite(halfLifeDays) && halfLifeDays >= 1 && halfLifeDays <= 365, 'Invalid half-life')
  check(Number.isFinite(intervalScale) && intervalScale >= 0.25 && intervalScale <= 4, 'Invalid interval scale')
  return {halfLifeDays, intervalScale}
}

/** Positive checks also apply to archived authorizations at event time. */
export function authorized(i: Item): boolean {
  return i.pool === 'practice' && i.status === 'verified' && i.eligible === true && i.gatePassed === true
}

/** Copy only declared fields. Prompts, answers and arbitrary extensions cannot be forwarded. */
export function metadata(i: Item): Item {
  check(authorized(i), 'Unapproved practice item')
  check(Array.isArray(i.related), 'Missing interference groups')
  integer(i.difficulty, 1, 3)
  return {
    id: id(i.id), version: integer(i.version, 1), section: id(i.section),
    concept: id(i.concept), objective: id(i.objective), family: id(i.family),
    related: [...new Set(Array.from(i.related, id))].sort(compare),
    difficulty: i.difficulty, choices: integer(i.choices === undefined ? 4 : i.choices, 2),
    pool: 'practice', status: 'verified', eligible: true, gatePassed: true
  }
}

/** Stable idempotency on both keys. Full ledger required to check all transport aliases. */
export function canonical(userId: string, input: readonly Attempt[], now: number): Attempt[] {
  id(userId)
  time(now)
  check(Array.isArray(input), 'An event array is required')
  const attempts = new Map<string, Attempt>()
  const transports = new Map<string, string>()
  const revisions = new Map<string, string>()
  for (const raw of input) {
    check(raw.userId === userId, 'Foreign attempt')
    check(raw.mode === 'learn' || raw.mode === 'mock', 'Unknown practice mode')
    const eventId = id(raw.eventId)
    const attemptId = id(raw.attemptId)
    const item = metadata(raw.item)
    const revision = JSON.stringify([item.id, item.version])
    const signature = JSON.stringify(item)
    check(!revisions.has(revision) || revisions.get(revision) === signature, 'Inconsistent metadata for revision')
    revisions.set(revision, signature)
    const row: Attempt = {
      userId, eventId, attemptId, sessionId: id(raw.sessionId), at: time(raw.at, now), mode: raw.mode,
      item, correct: flag(raw.correct), hinted: flag(raw.hinted), feedbackBefore: flag(raw.feedbackBefore),
      ...(raw.errorTag === undefined ? {} : {errorTag: id(raw.errorTag)}),
      ...(raw.responseMs === undefined ? {} : {responseMs: integer(raw.responseMs)})
    }
    check(!row.correct || row.errorTag === undefined, 'Error tag on correct response')
    check(!transports.has(eventId) || transports.get(eventId) === attemptId, 'Event ID collision')
    transports.set(eventId, attemptId)
    const old = attempts.get(attemptId)
    if (old) {
      check(JSON.stringify({...old, eventId}) === JSON.stringify(row), 'Conflicting retry')
      if (compare(old.eventId, eventId) <= 0) continue
    }
    attempts.set(attemptId, row)
  }
  return [...attempts.values()].sort(chronological)
}
