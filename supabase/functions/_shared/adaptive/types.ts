/** Metadata only. The caller is an authoritative server, never a browser client. */
export interface Item {
  readonly id: string
  readonly version: number
  readonly section: string
  readonly concept: string
  readonly objective: string
  /** Stable near-duplicate cluster. Keep stable across cosmetic revisions. */
  readonly family: string
  readonly related: readonly string[]
  readonly difficulty: 1 | 2 | 3
  readonly choices?: number
  readonly pool: 'practice' | 'readiness'
  readonly status: 'verified' | 'pending' | 'deferred' | 'retired'
  readonly eligible: boolean
  /** Positive attestation of the caller's verified-variant gate at this revision. */
  readonly gatePassed: boolean
}

export interface Attempt {
  readonly userId: string
  readonly eventId: string
  readonly attemptId: string
  readonly sessionId: string
  /** Server time, integral milliseconds since the Unix epoch. */
  readonly at: number
  readonly mode: 'learn' | 'mock'
  readonly item: Item
  readonly correct: boolean
  readonly hinted: boolean
  /** A solution or revealing explanation was available before this response. */
  readonly feedbackBefore: boolean
  readonly errorTag?: string
  readonly responseMs?: number
}

export interface Policy {
  readonly halfLifeDays: number
  readonly intervalScale: number
}

export interface ConceptState {
  readonly concept: string
  readonly exposures: number
  readonly items: number
  readonly families: number
  readonly cleanFamilies: number
  readonly successes: number
  readonly failures: number
  readonly mastery: number
  readonly uncertainty: number
  readonly lastAt: number
  readonly dueAt: number
  readonly stage: number
  /** Trailing errors in the unresolved 30-day window. */
  readonly errors: number
  readonly suspectedTags: readonly string[]
}

export interface State {
  readonly schema: 2
  readonly model: 'evidence-1'
  readonly userId: string
  readonly now: number
  readonly policy: Policy
  readonly events: readonly Attempt[]
  readonly concepts: readonly ConceptState[]
}

export interface Legacy {
  readonly schema: 1
  readonly userId: string
  readonly attempts: readonly Attempt[]
}

export interface Request {
  readonly seed: number
  readonly sessionId: string
  readonly section?: string
  /** Additional in-flight or otherwise unavailable logical IDs. */
  readonly exclude?: readonly string[]
}

export interface Factors {
  readonly due: number
  readonly remediation: number
  readonly coverage: number
  readonly weakness: number
  readonly novelty: number
  readonly difficulty: number
  readonly interference: number
  readonly exploration: number
}

export type Choice =
  | { readonly item: null, readonly reason: 'no-eligible' | 'exhausted' }
  | { readonly item: Item, readonly reason: 'coverage' | 'remediation' | 'due' | 'practice',
      readonly score: number, readonly factors: Factors, readonly candidates: number }

export interface SectionScore {
  readonly section: string
  readonly correct: number
  readonly total: number
}

export interface Form {
  readonly userId: string
  readonly attemptId: string
  /** Stable exposure family, shared by reorders and cosmetic revisions. */
  readonly formId: string
  readonly at: number
  readonly heldOut: boolean
  readonly firstExposure: boolean
  readonly independent: boolean
  readonly complete: boolean
  readonly sections: readonly SectionScore[]
}

export interface Blueprint {
  readonly section: string
  readonly total: number
}

export interface Report {
  readonly forms: readonly Form[]
  readonly sections: readonly SectionScore[]
  readonly excluded: readonly {attemptId: string, reason: 'repeat' | 'invalid-conditions' | 'stale'}[]
}
