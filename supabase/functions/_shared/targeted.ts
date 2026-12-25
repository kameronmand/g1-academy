import { replay, selectNext } from './adaptive/index.ts'
import type { Attempt, Item } from './adaptive/types.ts'

export interface SelectionContext {
  now: number
  seed: string
  issued: string[]
  allowed: string[]
  catalog: (Item | null)[]
  events: Attempt[]
}

// Never take a learner's grade, history, catalog, availability or clock from the browser.
export function chooseTargeted(
  learner: string,
  session: string,
  context: SelectionContext,
) {
  const { now, seed, issued, allowed, events } = context
  const catalog = context.catalog.filter((item): item is Item => item !== null)
  const state = replay(learner, events, now)
  const permitted = new Set(allowed)
  const issuedIds = new Set(issued.map((key) => key.split('@')[0]))
  const served = catalog.filter((item) => issuedIds.has(item.id))
  const families = new Set(served.map((item) => item.family))
  const protectedTags = new Set(
    served.flatMap((item) =>
      item.related.filter(
        (tag) => tag.startsWith('asset/') || tag.startsWith('audit/'),
      ),
    ),
  )
  const pair = ['on-009@2', 'on-163@2']
  const pairServed = issued.some((key) => pair.includes(key))
  const exclude = catalog
    .filter(
      (item) =>
        !permitted.has(item.id) ||
        issuedIds.has(item.id) ||
        families.has(item.family) ||
        (pairServed && pair.includes(item.id + '@' + item.version)) ||
        item.related.some((tag) => protectedTags.has(tag)),
    )
    .map((item) => item.id)
  const choice = selectNext(state, catalog, {
    seed: Number.parseInt(seed.slice(0, 8), 16),
    sessionId: session,
    exclude,
  })
  return choice.item
    ? {
        proposal: choice.item.id + '@' + choice.item.version,
        why: choice.reason,
      }
    : { proposal: null, why: choice.reason }
}
