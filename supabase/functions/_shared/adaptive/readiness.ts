import {check, chronological, compare, DAY, flag, id, integer, time} from './guards.ts'
import type {Blueprint, Form, Report, SectionScore} from './types.ts'

/** No items, keys, practice scores or official pass thresholds enter this report. */
export function readiness(userId: string, rows: readonly Form[], now: number,
  blueprint: readonly Blueprint[], maxAgeDays = 30): Report {
  id(userId)
  time(now)
  integer(maxAgeDays, 1, 3650)
  check(Array.isArray(blueprint) && blueprint.length && Array.isArray(rows), 'Invalid report inputs')
  const totals = new Map<string, {section: string, total: number, correct: number}>()
  const size = new Map<string, number>()
  for (const b of blueprint) {
    check(!size.has(id(b.section)), 'Duplicate blueprint section')
    size.set(b.section, integer(b.total, 1))
    totals.set(b.section, {section: b.section, correct: 0, total: 0})
  }
  const attempts = new Map<string, Form>()
  for (const f of rows) {
    check(f.userId === userId, 'Foreign form')
    check(Array.isArray(f.sections), 'Missing section scores')
    const sections: SectionScore[] = Array.from(f.sections, (s: SectionScore) => ({
      section: id(s.section), correct: integer(s.correct, 0, integer(s.total, 1)), total: s.total
    })).sort((a, b) => compare(a.section, b.section))
    const snapshot: Form = {
      userId, attemptId: id(f.attemptId), formId: id(f.formId), at: time(f.at, now),
      firstExposure: flag(f.firstExposure), heldOut: flag(f.heldOut),
      independent: flag(f.independent), complete: flag(f.complete), sections
    }
    const old = attempts.get(snapshot.attemptId)
    check(!old || JSON.stringify(old) === JSON.stringify(snapshot), 'Conflicting form retry')
    attempts.set(snapshot.attemptId, snapshot)
  }

  const seen = new Set<string>()
  const forms: Form[] = []
  const excluded: Array<Report['excluded'][number]> = []
  for (const f of [...attempts.values()].sort(chronological)) {
    const repeat = seen.has(f.formId) || !f.firstExposure
    seen.add(f.formId) // Even an abandoned or stale exposure consumes a form.
    const valid = f.heldOut && f.independent && f.complete && f.sections.length === size.size &&
      new Set(f.sections.map(s => s.section)).size === size.size &&
      f.sections.every(s => size.get(s.section) === s.total)
    if (repeat || !valid || now - f.at > maxAgeDays * DAY) {
      excluded.push({attemptId: f.attemptId, reason: repeat ? 'repeat' : !valid ? 'invalid-conditions' : 'stale'})
      continue
    }
    forms.push(f)
    for (const s of f.sections) {
      const target = totals.get(s.section)!
      target.total = integer(target.total + s.total)
      target.correct += s.correct
    }
  }
  return {forms, sections: forms.length ? [...totals.values()] : [], excluded}
}
