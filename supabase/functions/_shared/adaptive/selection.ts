import {authorized, check, compare, DAY, id, integer, metadata, MINUTE} from './guards.ts'
import type {Choice, Factors, Item, Request, State} from './types.ts'

// A stable unsigned mix for tie exploration. No randomness is needed from the host.
function jitter(seed: number, name: string): number {
  let x = seed ^ 0x811c9dc5
  for (let k = 0; k < name.length; k++) x = Math.imul(x ^ name.charCodeAt(k), 0x01000193)
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return 0.2 * ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

function linked(a: Item, b: Item): boolean {
  return a.concept === b.concept || a.family === b.family ||
    a.related.some(g => b.related.includes(g))
}

function increment(counts: Map<string, number>, key: string): void {
  counts.set(key, 1 + (counts.get(key) ?? 0))
}

/** Pass a full current catalog with exactly one row per logical ID, before session filters. */
export function selectNext(state: State, catalog: readonly Item[], request: Request): Choice {
  const {seed, sessionId, section, exclude = []} = request
  integer(seed, 0, 0xffffffff)
  id(sessionId)
  if (section !== undefined) id(section)
  check(Array.isArray(exclude) && Array.isArray(catalog), 'Expected arrays')
  const blocked = new Set(Array.from(exclude, id))
  const byConcept = new Map(state.concepts.map(c => [c.concept, c]))
  const sections = new Map<string, number>()
  const objectives = new Map<string, number>()
  const latest = new Map<string, Item>()
  const stable = new Map<string, string>()
  const families = new Map<string, number>()
  const now = state.now
  for (const {item: i, sessionId: session, at} of state.events) {
    if (session === sessionId) blocked.add(i.id)
    const old = latest.get(i.id)
    if (!old || old.version < i.version) latest.set(i.id, i)
    stable.set(JSON.stringify([i.concept, i.id]), i.family)
    families.set(JSON.stringify([i.concept, i.family]), at)
    increment(sections, i.section)
    increment(objectives, i.objective)
  }

  const ids = new Set<string>()
  const variants = new Map<string, number>()
  const approved: Item[] = []
  for (const row of catalog) {
    check(!ids.has(id(row.id)), 'Ambiguous current catalog')
    ids.add(row.id)
    if (!authorized(row)) continue
    const i = metadata(row)
    const previous = latest.get(i.id)
    if (previous) {
      check(i.version >= previous.version, 'Catalog predates attempt')
      check(i.version !== previous.version || JSON.stringify(i) === JSON.stringify(previous), 'Conflicting revision')
      const priorFamily = stable.get(JSON.stringify([i.concept, i.id]))
      check(!priorFamily || i.family === priorFamily, 'Changed family within logical item')
    }
    increment(variants, i.concept)
    approved.push(i)
  }
  const eligible = approved.filter(i => variants.get(i.concept)! >= 2 && (!section || section === i.section))
  if (!eligible.length) return {item: null, reason: 'no-eligible'}
  const available = eligible.filter(i => !blocked.has(i.id))
  if (!available.length) return {item: null, reason: 'exhausted'}

  // Every fourth exposure is reserved for discovery if a new concept is available.
  const unseen = available.filter(i => !byConcept.has(i.concept))
  const candidates = state.events.length % 4 === 3 && unseen.length ? unseen : available
  const last = state.events.at(-1)
  const previous = state.events.at(-2)
  let best: Extract<Choice, {item: Item}> | undefined
  for (const i of candidates) {
    const c = byConcept.get(i.concept)
    const familyAt = families.get(JSON.stringify([i.concept, i.family]))
    const due = !!c && c.dueAt <= now
    const m = c?.mastery ?? 0.5
    const target = !c || m < 0.5 || c.errors ? 1 : m < 0.7 ? 2 : 3
    const factors: Factors = {
      due: c && due ? 4 + Math.min(8, (now - c.dueAt) / DAY * 0.5) : 0,
      remediation: c?.errors ? (due ? 1.2 : 0.2) + Math.min(0.6, 0.2 * c.errors) : 0,
      coverage: (c ? 0 : 4.5) + 0.6 / (1 + (sections.get(i.section) ?? 0))
        + 0.5 / (1 + (objectives.get(i.objective) ?? 0)),
      weakness: 1 - m + 0.3 * (c?.uncertainty ?? 1),
      novelty: familyAt === undefined ? 1.2 : !latest.has(i.id) ? 0.5 : 0,
      difficulty: -0.3 * Math.abs(i.difficulty - target),
      interference: (last && now - last.at < 10 * MINUTE && linked(last.item, i) ? -3 : 0)
        + (previous && now - previous.at < 10 * MINUTE && linked(previous.item, i) ? -0.6 : 0)
        + (familyAt !== undefined && now - familyAt < DAY ? -1.5 : 0),
      exploration: jitter(seed, i.id)
    }
    const score = Object.values(factors).reduce((s, x) => s + x, 0)
    if (!best || score > best.score || (score === best.score && compare(i.id, best.item.id) < 0)) {
      const reason = !c ? 'coverage' : due && c.errors ? 'remediation' : due ? 'due' : 'practice'
      best = {item: i, reason, factors, score, candidates: candidates.length}
    }
  }
  return best!
}
