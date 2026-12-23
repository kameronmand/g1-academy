import groups from './study-groups.json' with { type: 'json' }
import topics from '../content/topics.json' with { type: 'json' }
import data from '../content/questions.json' with { type: 'json' }
import archive from '../content/archive.json' with { type: 'json' }
export type Question = (typeof data)[number]
export const key = (q: Question) => q.id + '@' + q.version
export const bank = data.filter((q) => q.status === 'verified')
export const lookup: Record<string, Question> = Object.fromEntries(
  [...data, ...archive].map((q) => [key(q), q]),
)
// Alias equivalent knowledge objectives without changing a stored attempt or ID.
export const groupOf = (q: Question) =>
  Object.hasOwn(groups, q.concept)
    ? (groups as Record<string, string>)[q.concept]
    : q.concept
export const groupNames = new Map<string, string>()
for (const q of bank) {
  const id = groupOf(q)
  if (groupNames.has(id)) continue
  const ambiguous = bank.some(
    (other) => other.subcategory === q.subcategory && groupOf(other) !== id,
  )
  groupNames.set(
    id,
    ambiguous
      ? q.subcategory +
          ' · ' +
          id.replace(/^(sign|on)-/, '').replaceAll('-', ' ')
      : q.subcategory,
  )
}
const currentKeys = new Set(bank.map(key))
export const categories = Object.keys(topics)
export const sectionSizes = {
  signs: bank.filter((q) => q.section === 'signs').length,
  rules: bank.filter((q) => q.section === 'rules').length,
}
export type Mode = 'Learn' | 'Practice' | 'Timed' | 'Mock'
export type Answer = {
  choice?: string
  ok?: boolean | null
  flag?: boolean
  confidence?: string
  at?: number
  ms?: number
  prior?: boolean
}
export type Score = {
  signs: number
  rules: number
  missing: number
  total: number
  passed: boolean | null
}
export type Session = {
  id: string
  mode: Mode
  ids: string[]
  clock: 'Total' | 'Each' | 'Off'
  seconds: number
  started: number
  ended: number | null
  deadline: number | null
  idx: number
  rev: number
  answers: Record<string, Answer>
  score: Score | null
  settings: string
}
export type State = {
  alias: string
  student: string
  supervisor: boolean
  people: { id: string; alias: string }[]
  bookmarks: string[]
  sessions: Session[]
  now: number
}
export type Packet = {
  action: 'load' | 'start' | 'save' | 'finish' | 'bookmark'
  id?: string
  student?: string
  q?: string
  on?: boolean
  choice?: string
  flag?: boolean
  ms?: number
  confidence?: string
  to?: number
  rev?: number
} & Partial<Pick<Session, 'ids' | 'mode' | 'clock' | 'seconds' | 'settings'>>
export const blank = (): State => ({
  alias: 'Guest',
  student: '',
  supervisor: false,
  people: [],
  bookmarks: [],
  sessions: [],
  now: Date.now(),
})
export function shuffle<T>(values: T[]) {
  const v = values.slice()
  for (let i = v.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[v[i], v[j]] = [v[j], v[i]]
  }
  return v
}
export function grade(s: Session, t: number) {
  let signs = 0,
    rules = 0,
    missing = 0
  for (const k of s.ids) {
    const a = (s.answers[k] ??= {}),
      q = lookup[k]
    a.ok = a.choice ? a.choice === q.correct : null
    if (a.ok) q.section === 'signs' ? signs++ : rules++
    if (a.ok === null) missing++
  }
  s.ended = Math.min(t, s.deadline ?? t)
  s.score = {
    signs,
    rules,
    missing,
    total: signs + rules,
    passed: s.mode === 'Mock' ? signs >= 16 && rules >= 16 : null,
  }
}
// Guest work lives in the current tab. It can never become a server result.
export function local(old: State, p: Packet, now = Date.now()) {
  const state = structuredClone(old)
  state.now = now
  const s = state.sessions.find((x) => !x.ended)
  if (s?.deadline && now >= s.deadline) grade(s, now)
  if (s && !s.ended && s.clock === 'Each') {
    const pos = Math.floor((now - s.started) / 1000 / s.seconds)
    if (pos > s.idx) {
      s.idx = pos
      s.rev++
    }
  }
  if (
    p.action === 'start' &&
    !state.sessions.some((x) => x.id === p.id || !x.ended)
  ) {
    const { mode, seconds = 0, clock = 'Off', settings = '' } = p
    let ids = p.ids!
    if (mode === 'Mock') {
      const lastSeen = new Map<string, number>()
      for (const session of state.sessions) {
        if (session.mode !== 'Mock') continue
        for (const id of session.ids)
          lastSeen.set(id, Math.max(lastSeen.get(id) ?? 0, session.started))
      }
      ids = ['signs', 'rules'].flatMap((section) => {
        const age = (k: string) => lastSeen.get(k) ?? 0
        const candidates = shuffle(
          bank.filter((q) => q.section === section).map(key),
        ).sort((a, b) => age(a) - age(b))
        const buckets = Object.groupBy(candidates, (k) => groupOf(lookup[k]))
        // Small starter pools need repeats. Larger pools get a single
        // variant from each group, prioritizing groups with more unseen keys.
        if (Object.keys(buckets).length < 20)
          return shuffle(candidates.slice(0, 20))
        const choices = Object.values(buckets).map((items) => ({
          key: items![0],
          unseen: items!.filter((k) => !lastSeen.has(k)).length,
          recent: age(items!.at(-1)!),
        }))
        choices.sort(
          (a, b) =>
            b.unseen - a.unseen ||
            age(a.key) - age(b.key) ||
            a.recent - b.recent,
        )
        return shuffle(choices.slice(0, 20).map((x) => x.key))
      })
    }
    state.sessions.unshift({
      id: p.id!,
      ids,
      mode: mode!,
      seconds,
      clock,
      settings,
      started: now,
      ended: null,
      deadline: seconds
        ? now + seconds * 1000 * (clock === 'Each' ? ids.length : 1)
        : null,
      idx: 0,
      rev: 0,
      answers: {},
      score: null,
    })
  }
  if (p.action === 'bookmark') {
    state.bookmarks = state.bookmarks.filter((k) => k !== p.q)
    if (p.on) state.bookmarks.push(p.q!)
  }
  if (
    s &&
    !s.ended &&
    s.id === p.id &&
    s.rev === p.rev &&
    s.ids[s.idx] === p.q &&
    (p.action === 'save' || p.action === 'finish')
  ) {
    const k = p.q!,
      a = (s.answers[k] ??= {})
    if (p.choice && !(s.mode === 'Learn' && a.choice)) {
      a.choice = p.choice
      a.at = now
      a.prior = state.sessions.some((x) => !!x.ended && !!x.answers[k])
      if (s.mode === 'Learn') a.ok = a.choice === lookup[k].correct
    }
    if (p.flag !== undefined) a.flag = p.flag
    if (p.confidence) a.confidence = p.confidence
    a.ms = (a.ms || 0) + (p.ms || 0)
    s.idx = p.to ?? s.idx
    s.rev++
    if (p.action === 'finish') grade(s, now)
  }
  return state
}
export const day = 86400000
export const config = {
  intervals: [1, 3, 7, 14, 30],
  coverage: 0.9,
  conceptCoverage: 0.9,
  accuracy: 0.9,
  streak: 5,
  section: 18,
  retest: day,
  fullCurriculum: false,
}
export const ratio = (vals: boolean[]) =>
  vals.length ? vals.filter(Boolean).length / vals.length : 0
export const percent = (n: number) => Math.round(n * 100) + '%'
export const duration = (ms: number) =>
  ms < 60000
    ? Math.floor(ms / 1000) + 's'
    : Math.floor(ms / 60000) + 'm ' + Math.floor((ms / 1000) % 60) + 's'
export function attempts(sessions: Session[]) {
  return sessions
    .flatMap((s) =>
      s.ids
        .filter(
          (k) => !!s.answers[k]?.choice && typeof s.answers[k].ok === 'boolean',
        )
        .map((k) => ({
          k,
          q: lookup[k],
          s,
          a: s.answers[k],
          at: s.answers[k].at!,
          ok: !!s.answers[k].ok,
        })),
    )
    .sort((a, b) => a.at - b.at)
}
export type Attempt = ReturnType<typeof attempts>[number]
export function mastery(rows: Attempt[], now: number) {
  let due = 0,
    step = 0,
    lastGood = 0,
    lastWrong = 0,
    delayed = false
  const successes = new Set<string>()
  for (const { k, a, s, ok, at } of rows) {
    if (!ok) {
      lastWrong = at
      step = 0
      successes.clear()
      delayed = false
      due = at + day
      continue
    }
    if (a.confidence === 'Guessed' || a.confidence === 'Unsure') {
      due = Math.min(due || Infinity, at + day)
      continue
    }
    if (at - lastWrong < config.retest || at - lastGood < day) continue
    const variant = k.split('@')[0]
    if (lastGood && at >= due && s.mode !== 'Learn' && !successes.has(variant))
      delayed = true
    successes.add(variant)
    lastGood = at
    if (at >= due) step = Math.min(step + 1, config.intervals.length)
    due = at + config.intervals[Math.max(0, step - 1)] * day
  }
  const recent = rows.slice(-5)
  const evidence: number[] = recent.map(({ ok, a, s }) =>
    !ok
      ? 0
      : a.confidence === 'Guessed'
        ? 0.25
        : a.confidence === 'Unsure'
          ? 0.6
          : s.mode === 'Learn'
            ? 0.85
            : 1,
  )
  const strength = evidence.reduce((a, b) => a + b, 0) / (recent.length || 1)
  const unresolved = lastWrong > 0 && lastGood < lastWrong + config.retest
  const status = !rows.length
    ? 'Unseen'
    : unresolved || strength < 0.6
      ? 'Weak'
      : due <= now
        ? 'Review due'
        : delayed && successes.size >= 2 && strength >= 0.8
          ? 'Mastered'
          : 'Developing'
  return {
    status,
    unresolved,
    due,
    first: rows[0]?.ok,
    strength,
    last: (unresolved ? rows.findLast((x) => !x.ok) : rows.at(-1))?.k,
  }
}
export function analyse(state: State, now = state.now) {
  const rows = attempts(state.sessions),
    byConcept = [...groupNames.keys()]
      .map((id) => {
        const list = rows.filter((x) => groupOf(x.q) === id)
        return {
          id,
          name: groupNames.get(id)!,
          list,
          ...mastery(list, now),
        }
      })
      .sort((a, b) => a.strength - b.strength)
  const first = [
    ...new Map(
      rows
        .slice()
        .reverse()
        .map((x) => [x.k, x]),
    ).values(),
  ]
  const mocks = state.sessions.filter((s) => s.mode === 'Mock' && s.score)
  const streak = (fn: (s: Session) => boolean) => {
    const i = mocks.findIndex((s) => !fn(s))
    return i < 0 ? mocks.length : i
  }
  const recent = mocks.slice(0, config.streak)
  const current = first.filter((x) => currentKeys.has(x.k))
  const topicStats = categories.map((category) => {
    const total = bank.filter((q) => q.category === category).length
    const seen = current.filter((x) => x.q.category === category).length
    const ids = new Set(
      bank.filter((q) => q.category === category).map(groupOf),
    )
    const mastered = byConcept.filter(
      (c) => ids.has(c.id) && c.status === 'Mastered',
    ).length
    return {
      category,
      total,
      seen,
      remaining: total - seen,
      mastered,
      objectives: ids.size,
    }
  })
  const coverage = current.length / bank.length,
    concepts = byConcept.filter((c) => c.list.length).length / byConcept.length
  const high = streak(
    (s) => s.score!.signs >= config.section && s.score!.rules >= config.section,
  )
  const checks: [string, boolean][] = [
    ['Full curriculum available', config.fullCurriculum],
    [
      percent(config.coverage) + ' question coverage',
      coverage >= config.coverage,
    ],
    [
      percent(config.conceptCoverage) + ' concept coverage',
      concepts >= config.conceptCoverage,
    ],
    ...(['signs', 'rules'] as const).map(
      (k) =>
        [
          percent(config.accuracy) + ' in recent mocks · ' + k,
          !!recent.length &&
            recent.reduce((n, s) => n + s.score![k], 0) /
              (20 * recent.length) >=
              config.accuracy,
        ] as [string, boolean],
    ),
    [
      config.streak +
        ' consecutive mocks with ' +
        config.section +
        '/20 or better in both sections',
      high >= config.streak,
    ],
    [
      'Retest missed concepts after 24 hours',
      rows.length > 0 && !byConcept.some((c) => c.unresolved),
    ],
  ]
  const recurring = byConcept
    .flatMap((c) => {
      const misses = c.list.filter((x) => !x.ok)
      return misses.length < 2
        ? []
        : [
            {
              id: c.id,
              name: c.name,
              status: c.status,
              unresolved: c.unresolved,
              count: misses.length,
              latest: misses.at(-1)!,
              sessions: new Set(misses.map((x) => x.s.id)).size,
            },
          ]
    })
    .sort(
      (a, b) =>
        Number(b.unresolved) - Number(a.unresolved) ||
        b.count - a.count ||
        b.latest.at - a.latest.at,
    )
  const focus = byConcept.filter(
    (c) => c.status === 'Weak' || c.status === 'Review due',
  )
  return {
    rows,
    byConcept,
    recurring,
    topicStats,
    seen: current.length,
    first,
    mocks,
    passes: streak((s) => !!s.score!.passed),
    checks,
    focus,
    coverage,
    concepts,
    active: state.sessions.reduce(
      (n, s) =>
        n + Object.values(s.answers).reduce((m, a) => m + (a.ms || 0), 0),
      0,
    ),
  }
}
export function pool(
  state: State,
  filter: string,
  category = '',
  topic = '',
  now = state.now,
) {
  const { rows, focus } = analyse(state, now)
  const available = bank
    .filter(
      (q) =>
        (!category || q.category === category) &&
        (!topic || topic === groupOf(q)),
    )
    .map(key)
  const seen = new Set(rows.map((x) => x.k))
  const weak = focus.map((c) => c.id)
  const eligible = shuffle(available).filter((k) =>
    filter === 'Unseen'
      ? !seen.has(k)
      : filter === 'Mistakes'
        ? rows.some((x) => x.k === k && !x.ok)
        : filter === 'Bookmarks'
          ? state.bookmarks.includes(k)
          : filter === 'Weak & due'
            ? weak.includes(groupOf(lookup[k]))
            : true,
  )
  if (filter === 'Weak & due') {
    const rank = (k: string) => {
      const i = weak.indexOf(groupOf(lookup[k]))
      return i + (seen.has(k) ? 100 : 0) + (focus[i].last === k ? 500 : 0)
    }
    eligible.sort((a, b) => rank(a) - rank(b))
  }
  return eligible
}
