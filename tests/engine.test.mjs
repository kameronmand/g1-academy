import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  day,
  local,
  grade,
  lookup,
  mastery,
  analyse,
  blank,
  pool,
  bank,
  key,
  config,
} from '../src/engine.ts'
const time = Date.now()
function score(a, b) {
  const s = local(blank(), { action: 'start', mode: 'Mock', id: 'x' })
    .sessions[0]
  assert.equal(s.ids.length, 40)
  assert.equal(new Set(s.ids).size, 40)
  s.ids.forEach((k, i) => {
    if (i < 20 ? i < a : i - 20 < b)
      s.answers[k] = { choice: lookup[k].correct }
  })
  grade(s, time)
  return s
}
test('independent section boundaries and blanks', () => {
  assert(!score(20, 15).score.passed)
  assert(!score(15, 20).score.passed)
  assert(score(16, 16).score.passed)
  assert.equal(score(16, 16).score.missing, 8)
})
test('expiry on reload and stale commands', () => {
  let state = local(
    blank(),
    {
      action: 'start',
      mode: 'Timed',
      id: '1',
      clock: 'Each',
      seconds: 10,
      ids: bank.slice(0, 2).map(key),
    },
    time,
  )
  const late = { action: 'save', id: '1', q: key(bank[0]), rev: 0, choice: 'a' }
  state = local(state, late, time + 10001)
  assert.equal(state.sessions[0].idx, 1)
  assert.deepEqual(state.sessions[0].answers, {})
  state = local(state, { action: 'load' }, time + 90000)
  assert.equal(state.sessions[0].ended, time + 20000)
  assert.equal(state.sessions[0].score.missing, 2)
})
test('distinguish guesses, repetition, novel retrieval and overdue concepts', () => {
  const row = (
    i,
    d,
    ok = true,
    confidence = 'Confident',
    mode = 'Practice',
  ) => ({
    k: key(bank[i]),
    q: bank[i],
    ok,
    a: { confidence },
    s: { mode },
    at: time + d * day,
  })
  assert.equal(
    mastery([row(0, 0), row(0, 2)], time + 2 * day).status,
    'Developing',
  )
  assert.equal(
    mastery([row(0, 0), row(1, 0.5)], time + day).status,
    'Review due',
  )
  assert.equal(
    mastery([row(0, 0), row(1, 2)], time + 2 * day).status,
    'Mastered',
  )
  assert.equal(
    mastery([row(0, 0), row(1, 2, true, 'Guessed')], time + 2 * day).status,
    'Review due',
  )
  assert(mastery([row(0, 0, false), row(1, 0.1)], time + day).unresolved)
  assert(!mastery([row(0, 0, false), row(1, 1)], time + day).unresolved)
  assert.equal(
    mastery([row(0, 0), row(1, 1, true, 'Confident', 'Learn')], time + day)
      .status,
    'Developing',
  )
})
test('weak pool favours alternatives, incomplete bank cannot certify readiness', () => {
  const s = score(20, 20)
  s.mode = 'Practice'
  const k = s.ids[0]
  s.answers[k].ok = false
  for (const a of Object.values(s.answers)) a.at = time
  const state = { ...blank(), sessions: [s] }
  const [other] = pool(state, 'Weak & due')
  assert.notEqual(other, k)
  assert.equal(lookup[k].concept, lookup[other].concept)
  assert(!analyse(state).checks.every((x) => x[1]))
  const full = {
    ...blank(),
    sessions: Array.from({ length: 5 }, () => score(20, 20)),
  }
  assert.equal(analyse(full).passes, 5)
  assert.equal(analyse(full).checks[5][1], true)
  assert.equal(config.fullCurriculum, false)
})

test('new versions of one question are not distinct mastery evidence', () => {
  const sample = (k, at) => ({
    k,
    at,
    ok: true,
    a: { confidence: 'Confident' },
    s: { mode: 'Practice' },
  })
  const rows = [sample('on-001@1', time), sample('on-001@2', time + day)]
  assert.equal(mastery(rows, time + day).status, 'Developing')
})
test('topic coverage counts unique items, not repeated answers or blanks', () => {
  const current = blank()
  const q = bank[0],
    id = key(q)
  current.sessions = ['first', 'second'].map((name, i) => ({
    id: name,
    mode: 'Learn',
    ids: [id, key(bank[1])],
    answers: { [id]: { ok: true, at: time + i, choice: q.correct } },
  }))
  const summary = analyse(current)
  const topic = summary.topicStats.find((x) => x.category === q.category)
  assert.equal(summary.seen, 1)
  assert.equal(topic.seen, 1)
  assert.equal(topic.remaining, pool(current, 'Unseen', q.category).length)
  assert.equal(
    summary.topicStats.reduce((n, t) => n + t.total, 0),
    bank.length,
  )
})
test('recurring misses group marked answers by concept, excluding blanks and pending exams', () => {
  const q = bank[0],
    k = key(q),
    wrong = Object.keys(q.options).find((v) => v !== q.correct)
  const sessions = [false, undefined, null, false].map((ok, i) => ({
    id: String(i),
    mode: 'Practice',
    ids: [k],
    answers: {
      [k]: { ok, at: time + i, choice: ok === null ? undefined : wrong },
    },
  }))
  const state = { ...blank(), sessions }
  const got = analyse(state)
  assert.equal(got.recurring.length, 1)
  assert.equal(got.recurring[0].count, 2)
  assert.equal(got.recurring[0].sessions, 2)
  assert.equal(got.recurring[0].latest.s.id, '3')
  assert.equal(got.recurring[0].unresolved, true)
  assert.equal(
    got.topicStats.find((x) => x.category === q.category).mastered,
    0,
  )
  assert.equal(
    analyse({ ...state, sessions: sessions.slice(0, 3) }).recurring.length,
    0,
  )
})
