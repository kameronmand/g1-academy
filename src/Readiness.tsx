import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

type Score = {
  signs: number
  rules: number
  unanswered: number
  minimum: boolean
  high: boolean
}
type Summary = {
  used: number
  available: number
  high: number
  resumable: boolean
  scores: { date: string; score: Score }[]
}
type Active = {
  state: 'active'
  attempt: string
  revision: number
  position: number
  answered: number
  item: string
  section: 'signs' | 'rules'
  prompt: string
  choices: { token: string; text: string }[]
  answer: string | null
  image: string | null
  alt: string | null
}
type View =
  | Active
  | {
      state: 'ready' | 'exhausted' | 'complete' | 'unavailable' | 'abandoned'
      summary: Summary
      score?: Score
    }
type Command = {
  action: 'load' | 'start' | 'save' | 'submit' | 'abandon'
  to?: number
  choice?: string
  confirm?: boolean
}

function Results({ summary }: { summary: Summary }) {
  return (
    <div>
      <p>
        {summary.used} used · {summary.available} fresh forms available
      </p>
      <p>
        {summary.high >= 3
          ? 'Internal readiness target reached.'
          : `${summary.high} of 3 forms at the higher target.`}{' '}
        The higher target is 18/20 in each section on three fresh forms.
      </p>
      {summary.high < 3 &&
        summary.high + summary.available + Number(summary.resumable) < 3 && (
          <p>
            There are too few fresh forms to reach the higher target at present.
          </p>
        )}
      {summary.scores.length > 0 && (
        <ul>
          {summary.scores.map(({ date, score }, index) => (
            <li key={date + index}>
              {new Date(date).toLocaleDateString('en-CA')} · Signs {score.signs}
              /20 · Rules {score.rules}/20
              {' · '}
              {score.high
                ? 'Higher target'
                : score.minimum
                  ? 'Minimum met'
                  : 'Below minimum'}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ReadinessSummary({
  api,
  learner,
}: {
  api: SupabaseClient
  learner: string
}) {
  const [summary, set] = useState<Summary>()
  useEffect(() => {
    const control = new AbortController()
    void api
      .rpc('g1_readiness', { p: { action: 'summary', student: learner } })
      .abortSignal(control.signal)
      .then(({ data, error }) => {
        if (!error && !control.signal.aborted) set(data)
      })
    return () => control.abort()
  }, [api, learner])
  return summary ? (
    <section className="panel">
      <h2>Readiness assessments</h2>
      <Results summary={summary} />
    </section>
  ) : null
}

export function Readiness({
  api,
  home,
}: {
  api: SupabaseClient
  home: () => void
}) {
  const [view, show] = useState<View>()
  const [busy, wait] = useState(false)
  const [problem, alert] = useState('')
  const [pending, retry] = useState<Command>()
  const [confirm, ask] = useState<'submit' | 'abandon'>()
  const lock = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  async function send(p: Command) {
    if (lock.current) return
    lock.current = true
    wait(true)
    alert('')
    try {
      const active = view?.state === 'active' && view
      const { data, error } = await api
        .rpc('g1_readiness', {
          p: {
            ...p,
            ...(active
              ? {
                  attempt: active.attempt,
                  item: active.item,
                  revision: active.revision,
                }
              : {}),
          },
        })
        .abortSignal(AbortSignal.timeout(15000))
      if (error) throw error
      show(data)
      retry(undefined)
      ask(undefined)
    } catch {
      alert('Could not sync the assessment. Check your connection and retry.')
      retry(p)
    } finally {
      lock.current = false
      wait(false)
    }
  }
  useEffect(() => {
    void send({ action: 'load' })
  }, [])
  const position = view?.state === 'active' ? view.position : undefined
  useEffect(() => {
    if (position) heading.current?.focus()
  }, [position])
  return (
    <section className="narrow">
      <div className="between">
        <button onClick={home}>Home</button>
        <h1>Readiness assessment</h1>
      </div>
      {problem && (
        <div role="alert" className="alert">
          {problem}
          {pending && (
            <button disabled={busy} onClick={() => send(pending)}>
              Retry
            </button>
          )}
        </div>
      )}
      <div className="panel">
        {!view && !problem && <p role="status">Checking assessment access…</p>}
        {view?.state === 'active' ? (
          <>
            <p>
              Question {view.position} of 40 ·{' '}
              {view.section === 'signs' ? 'Road signs' : 'Rules of the road'}
              {' · '}
              {view.answered} answered
            </p>
            <h2 ref={heading} tabIndex={-1}>
              {view.prompt}
            </h2>
            {view.image && (
              <img
                className="diagram"
                src={'data:image/png;base64,' + view.image}
                alt={view.alt ?? ''}
              />
            )}
            <div className="quiz">
              {view.choices.map(({ token, text }, index) => (
                <button
                  key={token}
                  disabled={busy || !!pending || !!confirm}
                  aria-pressed={view.answer === token}
                  onClick={() => send({ action: 'save', choice: token })}
                  className={
                    'option ' + (view.answer === token ? 'selected' : '')
                  }
                >
                  <span>{index + 1}</span>
                  {text}
                </button>
              ))}
            </div>
            <div className="row actions">
              <button
                disabled={busy || !!pending || !!confirm || view.position === 1}
                onClick={() => send({ action: 'save', to: view.position - 1 })}
              >
                Previous
              </button>
              <button
                disabled={
                  busy || !!pending || !!confirm || view.position === 40
                }
                onClick={() => send({ action: 'save', to: view.position + 1 })}
              >
                Next
              </button>
              <button
                className="primary"
                disabled={busy || !!pending || !!confirm}
                onClick={() => ask('submit')}
              >
                Finish assessment
              </button>
              <button
                className="link"
                disabled={busy || !!pending || !!confirm}
                onClick={() => ask('abandon')}
              >
                Abandon form
              </button>
            </div>
            {confirm && (
              <div
                className="alert"
                role="group"
                aria-label="Confirm assessment action"
              >
                <p>
                  {confirm === 'submit'
                    ? `${40 - view.answered} unanswered. Blank answers score zero.`
                    : 'Abandoning uses this form. You can leave and resume later from Home instead.'}
                </p>
                <div className="row">
                  <button disabled={busy} onClick={() => ask(undefined)}>
                    Keep working
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => send({ action: confirm, confirm: true })}
                  >
                    {confirm === 'submit'
                      ? 'Submit assessment'
                      : 'Confirm abandon'}
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          view && (
            <>
              <p>
                Untimed. This assessment uses separate questions. The internal
                minimum is 16/20 in each section.
              </p>
              {view.state === 'complete' && view.score && (
                <h2>
                  Signs {view.score.signs}/20 · Rules {view.score.rules}/20
                </h2>
              )}
              {view.state === 'unavailable' && (
                <p>This form has been withdrawn.</p>
              )}
              {view.state === 'exhausted' && (
                <p>No fresh forms are available.</p>
              )}
              <Results summary={view.summary} />
              {view.summary.available > 0 && (
                <button
                  className="primary"
                  disabled={busy || !!pending}
                  onClick={() => send({ action: 'start' })}
                >
                  Start a fresh form
                </button>
              )}
            </>
          )
        )}
      </div>
    </section>
  )
}
