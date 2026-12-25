import { Readiness, ReadinessSummary } from './Readiness.tsx'
import { FamilyLogin } from './FamilyLogin.tsx'
import descriptions from '../content/alt.json'
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient } from '@supabase/supabase-js'
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  LayoutDashboard,
  LogOut,
  Moon,
  Sun,
  SlidersHorizontal,
  Timer,
  UserRound,
  ChartNoAxesCombined,
  ChevronLeft,
  Flag,
  X,
  Target,
  RefreshCw,
  MapPin,
  Layers,
  History,
  GraduationCap,
} from 'lucide-react'
import {
  analyse,
  bank,
  categories,
  sectionSizes,
  blank,
  duration,
  key,
  local,
  lookup,
  percent,
  pool,
  practiceRelease,
  separateReviewedPair,
  ratio,
  shuffle,
  type Answer,
  type State,
  type Packet,
  type Mode,
  type Session,
  type Attempt,
} from './engine.ts'
import '@fontsource-variable/manrope/index.css'
import './styles.css'

const env = import.meta.env
const readinessEnabled = import.meta.env.VITE_G1_READINESS === 'enabled'
const family = import.meta.env.MODE === 'family'
const demo = import.meta.env.MODE === 'demo'
const api =
  !demo && env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY
    ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY)
    : null
const modes = [
  [
    'Learn',
    BookOpen,
    'Learn',
    'Get instant feedback and explanations.',
    'mint',
  ],
  [
    'Practice',
    SlidersHorizontal,
    'Custom practice',
    'Choose your topics and question count.',
    'violet',
  ],
  ['Timed', Timer, 'Timed test', 'Practise with a countdown clock.', 'orange'],
  [
    'Mock',
    ClipboardCheck,
    'Mock exam',
    'Take a full 40-question G1 simulation.',
    'blue',
  ],
] as const
const label = (m: Mode) => modes.find((a) => a[0] === m)![2]
const date = (n: number) =>
  new Date(n).toLocaleString('en-CA', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const accuracy = (rows: Attempt[]) =>
  rows.length ? percent(ratio(rows.map((x) => x.ok))) : '—'
function guest() {
  try {
    return JSON.parse(sessionStorage.getItem('guest-v1') || 'null') || blank()
  } catch {
    return blank()
  }
}
type Send = (p: Packet) => void
function App() {
  const [uid, setUid] = useState<string | null | undefined>(
    api ? undefined : null,
  )
  const [page, go] = useState('Overview'),
    [dark, theme] = useState(localStorage.theme === 'dark'),
    [login, show] = useState(false)
  const [state, set] = useState<State>(family ? blank : guest),
    [problem, error] = useState(''),
    [busy, wait] = useState(false),
    [failed, retry] = useState<Packet>()
  const [mode, change] = useState<Mode>('Learn'),
    [filter, choose] = useState('Mixed'),
    [startCategory, preselect] = useState(''),
    [detail, view] = useState(''),
    [offset, adjust] = useState(0)
  const lock = useRef(false),
    user = useRef(uid),
    dialog = useRef<HTMLDialogElement>(null)
  const active = state.sessions.find((s) => !s.ended)
  const stats = analyse(state, Date.now() + offset)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.theme = dark ? 'dark' : 'light'
  }, [dark])
  useEffect(() => {
    if (login) dialog.current?.showModal()
    else dialog.current?.close()
  }, [login])
  useEffect(() => {
    if (!api) return
    const { data } = api.auth.onAuthStateChange((_, session) => {
      const next = session?.user.id ?? null
      if (user.current === next) return
      user.current = next
      setUid(next)
      set(next || family ? blank() : guest())
      view('')
      if (family) sessionStorage.removeItem('pending-session')
      go('Overview')
      retry(undefined)
      error('')
      show(false)
      lock.current = false
      wait(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (uid || (uid === null && active)) void send({ action: 'load' })
  }, [uid])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page, active?.idx])
  useEffect(() => {
    if (!uid || !state.student || failed) return
    const refresh = () => {
      if (!document.hidden && !lock.current)
        void send({
          action: 'load',
          ...(state.supervisor ? { student: state.student } : {}),
        })
    }
    window.addEventListener('focus', refresh)
    const id = setInterval(refresh, state.supervisor ? 15000 : 45000)
    return () => {
      window.removeEventListener('focus', refresh)
      clearInterval(id)
    }
  }, [uid, state, failed])
  async function send(p: Packet) {
    if (lock.current || uid === undefined || uid !== user.current) return
    lock.current = true
    wait(true)
    error('')
    try {
      let next: State
      if (uid && api) {
        const packet =
          p.action === 'start' ? { ...p, release: practiceRelease } : p
        const { data, error } =
          p.policy === 'targeted-1' && ['start', 'extend'].includes(p.action)
            ? await api.functions.invoke('g1-targeted', { body: packet })
            : await api
                .rpc('g1', { p: packet })
                .abortSignal(AbortSignal.timeout(15000))
        if (error) throw error
        next = data
      } else {
        next = local(state, p)
        sessionStorage.setItem('guest-v1', JSON.stringify(next))
      }
      if (user.current !== uid) return
      if (next.sessions.some((s) => s.ids.some((k) => !lookup[k])))
        throw Error('Refresh to get the latest questions.')
      if (next.supervisor && state.student && state.student !== next.student) {
        view('')
        if (page === 'Report') go('Progress')
      }
      set(next)
      adjust(next.now - Date.now())
      retry(undefined)
      const open = next.sessions.find((s) => !s.ended)
      if (!next.supervisor) {
        const pending = sessionStorage.getItem('pending-session')
        if (open) {
          sessionStorage.setItem('pending-session', open.id)
          if (
            !active ||
            p.action === 'start' ||
            (!state.student && uid) ||
            (p.action === 'load' && page === 'Overview' && !uid)
          )
            go('Session')
        } else if (
          active ||
          p.action === 'finish' ||
          (pending && next.sessions.some((s) => s.id === pending))
        ) {
          sessionStorage.removeItem('pending-session')
          if (pending) sessionStorage.removeItem('choices-' + pending)
          view(active?.id || p.id || pending!)
          go('Report')
        }
        if (
          open &&
          p.action === 'save' &&
          p.choice &&
          open.answers[p.q!]?.choice !== p.choice
        )
          error(
            'Session changed on another device or time ran out. Check your answer.',
          )
      }
    } catch (e) {
      if (user.current !== uid) return
      const msg = (e as Error).message
      error(
        msg?.includes('administrator') || msg?.includes('Refresh')
          ? msg
          : 'Could not sync. Your latest action is unconfirmed. Retry before leaving.',
      )
      retry(p)
    } finally {
      if (user.current === uid) {
        lock.current = false
        wait(false)
      }
    }
  }
  function setup(m: Mode, f = 'Mixed', category = '') {
    preselect(category)
    change(m)
    choose(f)
    go('Practice')
  }
  function quick() {
    const weak = stats.focus.length > 0
    const ids = separateReviewedPair(
      pool(state, weak ? 'Weak & due' : 'Mixed', '', '', Date.now() + offset),
    ).slice(0, 5)
    send({
      action: 'start',
      mode: weak ? 'Practice' : 'Learn',
      settings: weak ? 'Weak & due' : 'Quick practice',
      clock: 'Off',
      seconds: 0,
      ids,
      ...(weak ? {} : { goal: 5, policy: 'standard-1' as const }),
      id: crypto.randomUUID(),
    })
  }
  const reviewing = state.sessions.find((s) => s.id === detail)
  const nav = state.supervisor
    ? ([
        ['Progress', ChartNoAxesCombined],
        ['History', History],
      ] as const)
    : ([
        ['Overview', LayoutDashboard],
        ['Practice', BookOpen],
        ['Progress', ChartNoAxesCombined],
        ['Bookmarks', Bookmark],
      ] as const)
  useEffect(() => {
    if (
      !active?.deadline ||
      page === 'Session' ||
      failed ||
      busy ||
      state.supervisor
    )
      return
    const timeout = setTimeout(
      () => send({ action: 'load' }),
      Math.max(0, active.deadline - Date.now() - offset) + 75,
    )
    return () => clearTimeout(timeout)
  }, [active, offset, page, failed, busy])
  if (family && !uid)
    return uid === undefined ? (
      <main className="wrap">Restoring your session…</main>
    ) : (
      <FamilyLogin api={api} />
    )
  const locked = page === 'Session' && active && !state.supervisor
  const at = state.supervisor && page === 'Overview' ? 'Progress' : page
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={() => go('Overview')}>
            <img width="38" src="./icon.svg" alt="" />
            G1 Academy
          </button>
          {!locked && (
            <nav>
              {nav.map(([n, I]) => (
                <button
                  key={n}
                  className={at === n ? 'current' : ''}
                  onClick={() => (n === 'Practice' ? setup('Learn') : go(n))}
                >
                  <I size={18} />
                  {n}
                </button>
              ))}
            </nav>
          )}
          <div className="row">
            <button
              aria-label="Switch colour theme"
              className="icon"
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            {demo ? (
              <span className="demo-badge">{bank.length} sample questions</span>
            ) : uid ? (
              <button
                className="outline"
                onClick={() => api?.auth.signOut({ scope: 'local' })}
              >
                <LogOut size={17} />
                Sign out
              </button>
            ) : (
              <button className="outline" onClick={() => show(true)}>
                <UserRound size={18} />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {problem && (
          <div className="alert row" role="alert">
            {problem}
            {failed && (
              <button disabled={busy} onClick={() => send(failed)}>
                Retry
              </button>
            )}
          </div>
        )}
        {state.supervisor && (
          <div className="between">
            <h2>Supervisor dashboard</h2>
            {state.student && (
              <select
                aria-label="Learner"
                disabled={busy}
                value={state.student}
                onChange={(e) =>
                  send({ action: 'load', student: e.target.value })
                }
              >
                {state.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.alias}
                  </option>
                ))}
              </select>
            )}
            <button
              onClick={() =>
                send({ action: 'load', student: state.student || undefined })
              }
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>
        )}
        {uid === undefined || (uid && !state.student) ? (
          <p>
            {state.supervisor
              ? 'No enrolled learners yet.'
              : problem
                ? 'Account unavailable.'
                : 'Restoring your session…'}
          </p>
        ) : (
          <>
            {active && !state.supervisor && !locked && (
              <button className="resume" onClick={() => go('Session')}>
                Resume {label(active.mode)} · {active.idx + 1}/
                {active.ids.length} <ArrowRight />
              </button>
            )}
            {at === 'Overview' && (
              <>
                <section className="hero">
                  <div className="kicker">
                    <MapPin size={16} /> Ontario G1 prep
                  </div>
                  <h1>
                    {active
                      ? 'Keep going'
                      : stats.focus.length
                        ? 'Time to review'
                        : 'Your road to G1'}
                  </h1>
                  <p>
                    {active
                      ? 'Pick up where you left off.'
                      : stats.focus.length
                        ? 'Revisit the concepts that need a little more practice.'
                        : 'Build your confidence with a quick round of five questions and instant feedback.'}
                  </p>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => (active ? go('Session') : quick())}
                  >
                    {active
                      ? 'Resume session'
                      : stats.focus.length
                        ? 'Start revision'
                        : 'Start quick practice'}
                    <ArrowRight size={20} />
                  </button>
                </section>
                <div className="between title">
                  <h2>Study modes</h2>
                </div>
                <section className="cards">
                  {modes.map(([m, I, title, desc, color]) => (
                    <button key={m} className="card" onClick={() => setup(m)}>
                      <span className={'tile ' + color}>
                        <I />
                      </span>
                      <span className="cardtext">
                        <strong>{title}</strong>
                        <span>{desc}</span>
                      </span>
                      <ChevronRight className="chev" size={20} />
                    </button>
                  ))}
                </section>
                {readinessEnabled && api && uid && (
                  <section className="panel">
                    <h2>Readiness assessment</h2>
                    <button onClick={() => go('Readiness')}>
                      Open readiness assessments
                    </button>
                  </section>
                )}
                <div className="between title">
                  <h2>Your progress</h2>
                  <button className="link" onClick={() => go('Progress')}>
                    View progress <ArrowRight size={17} />
                  </button>
                </div>
                <Summary state={state} />
              </>
            )}
            {readinessEnabled && at === 'Readiness' && api && uid && (
              <Readiness key={uid} api={api} home={() => go('Overview')} />
            )}
            {readinessEnabled && at === 'Progress' && state.supervisor && state.student && api && (
              <ReadinessSummary
                key={state.student}
                api={api}
                learner={state.student}
              />
            )}
            {at === 'Practice' && (
              <Setup
                key={mode + filter + startCategory}
                startCategory={startCategory}
                mode={mode}
                setup={setup}
                filter={filter}
                state={state}
                send={send}
                disabled={busy || !!active}
              />
            )}
            {locked && (
              <Quiz
                key={active.id}
                s={active}
                state={state}
                send={send}
                busy={busy || !!failed}
                offset={offset}
                home={() => go('Overview')}
              />
            )}
            {(at === 'Progress' || at === 'History') && (
              <Progress
                key={state.student + at}
                state={state}
                history={at === 'History'}
                study={(category, f) => setup('Learn', f, category)}
                revise={() => setup('Practice', 'Weak & due')}
                open={(id) => {
                  view(id)
                  go('Report')
                }}
              />
            )}
            {at === 'Report' && reviewing && (
              <Report
                s={reviewing}
                close={() => go('Progress')}
                again={
                  state.supervisor ? undefined : () => setup(reviewing.mode)
                }
              />
            )}
            {at === 'Bookmarks' && (
              <>
                <h1>Bookmarks</h1>
                <p>Save a question during practice to revisit it here.</p>
                {state.bookmarks.length > 0 && (
                  <button
                    className="primary"
                    onClick={() => setup('Learn', 'Bookmarks')}
                  >
                    Practise bookmarks <ArrowRight />
                  </button>
                )}
                {state.bookmarks.map((k) => (
                  <div key={k} className="panel between">
                    <strong>{lookup[k]?.prompt}</strong>
                    <button
                      aria-label="Remove bookmark"
                      onClick={() =>
                        send({ action: 'bookmark', q: k, on: false })
                      }
                    >
                      <X />
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        )}
        {!locked && (
          <footer>
            <span>
              {uid
                ? state.supervisor
                  ? 'Read-only supervisor access'
                  : state.alias +
                    ' · Your supervisor can see your sessions and answers.'
                : 'Guest practice · Progress stays in this tab.'}
            </span>
            {!demo && !uid && (
              <button className="link" onClick={() => show(true)}>
                Sign in to sync
              </button>
            )}
            <span>
              Independent study aid ·{' '}
              <a
                href="https://www.ontario.ca/document/official-mto-drivers-handbook"
                target="_blank"
                rel="noreferrer"
              >
                Ontario handbook
              </a>
            </span>
          </footer>
        )}
      </main>
      <dialog ref={dialog} onClose={() => show(false)}>
        {!demo && login && <Login close={() => show(false)} />}
      </dialog>
    </>
  )
}
function Login({ close }: { close: () => void }) {
  const [msg, set] = useState(''),
    [busy, wait] = useState(false)
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!api) return
        wait(true)
        const v = new FormData(e.currentTarget)
        const { error } = await api.auth.signInWithPassword({
          email: String(v.get('email')).trim(),
          password: String(v.get('password')),
        })
        if (error)
          set(
            error.status === 400
              ? 'Check your email and password.'
              : 'Unable to reach sign-in. Try again.',
          )
        wait(false)
      }}
    >
      <div className="between">
        <h2>Sign in to G1 Academy</h2>
        <button type="button" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <p>
        Use your administrator-issued account. Your family supervisor can see
        your answers, scores and study time. Guest work stays separate.
      </p>
      <label>
        Email
        <input type="email" name="email" required autoComplete="username" />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
        />
      </label>
      <p role="alert">{api ? msg : 'Sign-in needs Supabase configuration.'}</p>
      <button className="primary" disabled={!api || busy}>
        Sign in <ArrowRight />
      </button>
    </form>
  )
}
function Setup({
  startCategory,
  mode,
  setup,
  filter,
  state,
  send,
  disabled,
}: {
  startCategory: string
  mode: Mode
  setup: (m: Mode) => void
  filter: string
  state: State
  send: Send
  disabled: boolean
}) {
  const [category, cat] = useState(startCategory),
    [topic, concept] = useState(''),
    [f, select] = useState(filter),
    [count, num] = useState(10),
    [each, per] = useState(false),
    [limit, time] = useState(10),
    [targeted, target] = useState(false),
    [mockClock, useMockClock] = useState(false)
  const options = separateReviewedPair(
      pool(state, f, category, topic, state.student ? state.now : Date.now()),
    ),
    n = Math.min(count, options.length),
    mock = mode === 'Mock',
    timed = mode === 'Timed' || (mock && mockClock)
  return (
    <section className="narrow">
      <h1>Practice</h1>
      <div className="segments">
        {modes.map(([m, I, title]) => (
          <button
            className={mode === m ? 'selected' : ''}
            key={m}
            onClick={() => setup(m)}
          >
            <I size={18} />
            {title}
          </button>
        ))}
      </div>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault()
          send({
            action: 'start',
            id: crypto.randomUUID(),
            mode,
            ids: mock ? [] : options.slice(0, n),
            goal: mock ? 40 : n,
            filters: { pool: f, category, concept: topic },
            ...(mode === 'Learn'
              ? ({ policy: targeted ? 'targeted-1' : 'standard-1' } as const)
              : {}),
            clock: timed ? (each ? 'Each' : 'Total') : 'Off',
            seconds: timed ? limit * (each ? 1 : 60) : 0,
            settings: [f, category, topic].filter(Boolean).join(' · '),
          })
        }}
      >
        <h2>{label(mode)}</h2>
        <p>
          {mock
            ? '20 road signs and 20 road rules, untimed by default. Our training rule requires at least 16 correct in each section.' +
              (sectionSizes.signs === 20
                ? ' Each mock includes all 20 available sign questions.'
                : '')
            : mode === 'Learn'
              ? 'Check each answer as you go. Your first choice is final.'
              : 'Review answers and explanations after submission.'}
        </p>
        {mode === 'Learn' && !!state.student && (
          <label>
            Learning policy
            <select
              value={targeted ? 'targeted' : 'standard'}
              onChange={(e) => target(e.target.value === 'targeted')}
            >
              <option value="standard">Standard learning</option>
              <option value="targeted">Targeted practice</option>
            </select>
            <small>
              {targeted
                ? 'Focus on due reviews, gaps and previous mistakes.'
                : 'Review concepts on a fixed three-day schedule.'}
            </small>
          </label>
        )}
        {mock && Math.min(sectionSizes.signs, sectionSizes.rules) < 20 && (
          <p>This sample does not contain enough questions for a full mock.</p>
        )}
        {mock && (
          <label>
            Mock timing
            <select
              value={mockClock ? 'training' : 'off'}
              onChange={(e) => useMockClock(e.target.value === 'training')}
            >
              <option value="off">Untimed</option>
              <option value="training">Optional training clock</option>
            </select>
          </label>
        )}
        {!mock && (
          <>
            <div className="split">
              <label>
                Category
                <select
                  value={category}
                  onChange={(e) => {
                    cat(e.target.value)
                    concept('')
                  }}
                >
                  <option value="">All topics</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c} ({bank.filter((q) => q.category === c).length})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Concept
                <select value={topic} onChange={(e) => concept(e.target.value)}>
                  <option value="">All concepts</option>
                  {[
                    ...new Map(
                      bank
                        .filter((q) => !category || q.category === category)
                        .map((q) => [q.concept, q.subcategory]),
                    ),
                  ].map(([v, name]) => (
                    <option key={v} value={v}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Question pool
              <select value={f} onChange={(e) => select(e.target.value)}>
                {['Mixed', 'Unseen', 'Mistakes', 'Weak & due', 'Bookmarks'].map(
                  (x) => (
                    <option key={x}>{x}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              Questions · {options.length} available
              <input
                type="number"
                required
                value={count || ''}
                min={1}
                max={100}
                onChange={(e) => num(+e.target.value)}
              />
            </label>
            <div className="row presets">
              {[5, 10, 20, 40, 60].map((v) => (
                <button
                  type="button"
                  key={v}
                  className={v === count ? 'selected' : 'outline'}
                  onClick={() => num(v)}
                >
                  {v}
                </button>
              ))}
            </div>
            {n < count && (
              <p>
                {n
                  ? 'This pool has ' +
                    n +
                    ' distinct questions. Each will appear once.'
                  : 'No matches. Try a different topic or pool.'}
              </p>
            )}
          </>
        )}
        {timed && (
          <>
            <div className="split">
              <label>
                Training clock
                <select
                  value={each ? 'Each' : 'Total'}
                  onChange={(e) => {
                    per(e.target.value === 'Each')
                    time(e.target.value === 'Each' ? 30 : 10)
                  }}
                >
                  <option value="Total">Whole test</option>
                  <option value="Each">Per question</option>
                </select>
              </label>
              <label>
                {each ? 'Seconds per question' : 'Minutes'}
                <input
                  type="number"
                  min="1"
                  max={each ? 600 : 180}
                  required
                  value={limit || ''}
                  onChange={(e) => time(+e.target.value)}
                />
              </label>
            </div>
            <p>
              {each
                ? 'Each fixed slot advances automatically. No backtracking.'
                : 'Return to flagged questions before time runs out.'}{' '}
              The timer keeps running if you leave.
            </p>
          </>
        )}
        <button
          className="primary"
          disabled={
            disabled ||
            (mock ? Math.min(sectionSizes.signs, sectionSizes.rules) < 20 : !n)
          }
        >
          Start {mock ? 'mock exam' : n + ' question' + (n === 1 ? '' : 's')}{' '}
          <ArrowRight size={19} />
        </button>
      </form>
    </section>
  )
}
function Quiz({
  s,
  state,
  send,
  busy,
  offset,
  home,
}: {
  s: Session
  state: State
  send: Send
  busy: boolean
  offset: number
  home: () => void
}) {
  const k = s.ids[s.idx],
    q = lookup[k],
    a: Answer = s.answers[k] || {},
    learn = s.mode === 'Learn',
    locked = learn && !!a.choice,
    each = s.clock === 'Each'
  const [now, tick] = useState(Date.now()),
    [confirm, review] = useState(false)
  const end = each ? s.started + (s.idx + 1) * s.seconds * 1000 : s.deadline
  const left = end ? Math.max(0, Math.ceil((end - now - offset) / 1000)) : null
  const active = useRef(0),
    last = useRef(Date.now())
  const [order] = useState(() => {
    const id = 'choices-' + s.id
    const saved = sessionStorage.getItem(id)
    if (saved) return saved.split('')
    const order = shuffle(['a', 'b', 'c', 'd'])
    sessionStorage.setItem(id, order.join(''))
    return order
  })
  const choices =
    s.orders?.[k]?.split('') ?? order.map((_, i) => order[(i + s.idx) % 4])
  const goal =
    s.policy === 'targeted-1' ? (s.goal ?? s.ids.length) : s.ids.length
  const canExtend =
    s.policy === 'targeted-1' &&
    s.idx === s.ids.length - 1 &&
    s.ids.length < goal
  const reason = s.reasons?.[k]
  function nextQuestion() {
    if (canExtend) save({ action: 'extend', policy: 'targeted-1' })
    else save({ to: s.idx + 1 })
  }
  const mark = state.bookmarks.includes(k)
  const missing = s.ids.filter((id) => !s.answers[id]?.choice).length
  function save(p: Partial<Packet> = {}) {
    if (busy || left === 0) return
    send({
      action: 'save',
      id: s.id,
      q: k,
      rev: s.rev,
      ms: active.current,
      ...p,
      ...(p.choice && s.orders?.[k]
        ? { position: choices.indexOf(p.choice) + 1 }
        : {}),
    })
    active.current = 0
    last.current = Date.now()
  }
  useEffect(() => {
    let start = Date.now()
    function interact() {
      last.current = Date.now()
    }
    const timer = setInterval(() => {
      const n = Date.now()
      if (!document.hidden && n - last.current < 45000)
        active.current += Math.min(500, n - start)
      start = n
      tick(n)
    }, 250)
    window.addEventListener('keydown', interact)
    window.addEventListener('pointerdown', interact)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', interact)
      window.removeEventListener('pointerdown', interact)
    }
  }, [])
  useEffect(() => {
    active.current = 0
    last.current = Date.now()
  }, [k])
  useEffect(() => {
    if (left === 0 && !busy) send({ action: 'load' })
  }, [left, busy])
  useEffect(() => {
    if (active.current >= 15000 && !busy && !locked) save()
  }, [Math.floor(now / 1000)])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey || confirm) return
      if (!locked && /^[1-4]$/.test(e.key))
        save({ choice: choices[+e.key - 1] })
      if (
        !each &&
        e.key === 'ArrowRight' &&
        (s.idx < s.ids.length - 1 || canExtend)
      )
        nextQuestion()
      if (!each && e.key === 'ArrowLeft' && s.idx > 0) save({ to: s.idx - 1 })
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })
  return (
    <section className="narrow">
      <div className="between">
        <button onClick={home}>
          <ChevronLeft size={18} />
          Home
        </button>
        <b>
          {s.policy === 'standard-1'
            ? 'Standard learning'
            : s.policy === 'targeted-1'
              ? 'Targeted practice'
              : label(s.mode)}
        </b>
        {left !== null ? (
          <b className="timer">
            <Timer size={18} /> {Math.floor(left / 60)}:
            {String(left % 60).padStart(2, '0')}
          </b>
        ) : (
          <span>{busy ? 'Saving…' : state.student ? 'Synced' : 'Guest'}</span>
        )}
      </div>
      <progress value={s.idx + 1} max={goal} />
      <div className="panel quiz">
        <div className="between">
          <b>
            Question {s.idx + 1} of {goal}
          </b>
          <div className="row">
            <button
              aria-label="Bookmark"
              aria-pressed={mark}
              disabled={busy}
              onClick={() => send({ action: 'bookmark', q: k, on: !mark })}
            >
              <Bookmark fill={mark ? 'currentColor' : 'none'} />
            </button>
            {!each && (
              <button
                aria-label="Flag for review"
                aria-pressed={!!a.flag}
                disabled={busy}
                onClick={() => save({ flag: !a.flag })}
              >
                <Flag fill={a.flag ? 'currentColor' : 'none'} />
              </button>
            )}
          </div>
        </div>
        {s.policy === 'targeted-1' && reason && (
          <p>
            {reason === 'due'
              ? 'Review due'
              : reason === 'remediation'
                ? 'Practise an area you missed'
                : reason === 'coverage'
                  ? 'New topic'
                  : 'Build familiarity'}
          </p>
        )}
        {q.asset && (
          <img
            className="diagram"
            src={'./art/' + q.asset + '.svg'}
            alt={alt[q.asset]}
          />
        )}
        <h2>{q.prompt}</h2>
        <div className="row confidence">
          <small>Confidence</small>
          {['Guessed', 'Unsure', 'Confident'].map((v) => (
            <button
              key={v}
              disabled={busy || locked}
              aria-pressed={a.confidence === v}
              onClick={() => save({ confidence: v })}
            >
              {v}
            </button>
          ))}
        </div>
        {choices.map((v, i) => (
          <button
            key={v}
            disabled={locked || busy || left === 0}
            className={
              'option ' +
              (locked && q.correct === v
                ? 'right'
                : a.choice === v
                  ? locked
                    ? 'wrong'
                    : 'selected'
                  : '')
            }
            aria-pressed={a.choice === v}
            onClick={() => save({ choice: v })}
          >
            <span>{i + 1}</span>
            {q.options[v as keyof typeof q.options]}
          </button>
        ))}
        {learn && !locked && !a.revealed && (
          <button
            className="link"
            disabled={busy}
            onClick={() => save({ reveal: true })}
          >
            Show explanation
          </button>
        )}
        {a.revealed && !locked && (
          <p role="status">
            {q.explanation}{' '}
            <a href={q.source} target="_blank" rel="noreferrer">
              {q.reference}
            </a>
          </p>
        )}
        {locked && (
          <div
            className={'feedback ' + (a.ok ? 'right' : 'wrong')}
            role="status"
          >
            <b>
              {a.ok ? 'Correct' : 'Review this one'}
              {a.revealed ? ' (with help)' : ''}
            </b>{' '}
            · {q.explanation}{' '}
            <a href={q.source} target="_blank" rel="noreferrer">
              {q.reference}
            </a>
          </div>
        )}
        <div className="between actions">
          {!each && (
            <button
              disabled={busy || !s.idx}
              onClick={() => save({ to: s.idx - 1 })}
            >
              Previous
            </button>
          )}
          {!each && (s.idx < s.ids.length - 1 || canExtend) ? (
            <button className="primary" disabled={busy} onClick={nextQuestion}>
              Next <ArrowRight size={18} />
            </button>
          ) : (
            <button
              className="primary"
              disabled={busy}
              onClick={() => review(true)}
            >
              Finish session
            </button>
          )}
        </div>
      </div>
      {!each && (
        <div className="numbers">
          {s.ids.map((id, i) => (
            <button
              key={id}
              aria-label={
                'Question ' + (i + 1) + (s.answers[id]?.flag ? ' flagged' : '')
              }
              className={
                i === s.idx
                  ? 'selected'
                  : s.answers[id]?.choice
                    ? 'answered'
                    : ''
              }
              disabled={busy}
              onClick={() => save({ to: i })}
            >
              {i + 1}
              {s.answers[id]?.flag && <Flag size={12} />}
            </button>
          ))}
        </div>
      )}
      {!confirm && !each && (s.idx < s.ids.length - 1 || canExtend) && (
        <button className="link" onClick={() => review(true)}>
          Finish session
        </button>
      )}
      {confirm && (
        <div className="veil">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Submit session"
            className="panel"
          >
            <h2>Submit session?</h2>
            <p>
              {missing} unanswered ·{' '}
              {Object.values(s.answers).filter((x) => x.flag).length} flagged.
              Submission is final.
            </p>
            <div className="between">
              <button onClick={() => review(false)}>Go back</button>
              <button
                autoFocus
                className="primary"
                disabled={busy}
                onClick={() => save({ action: 'finish' })}
              >
                Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
const alt: Record<string, string> = descriptions
const sum = (s: Session) =>
  Object.values(s.answers).reduce((n, a) => n + (a.ms || 0), 0)
function Summary({ state }: { state: State }) {
  const { rows, active, seen } = analyse(state)
  return (
    <div className="summary panel">
      {(
        [
          [Layers, 'Questions seen', seen + ' / ' + bank.length, 'mint'],
          [Target, 'Accuracy', accuracy(rows), 'violet'],
          [Clock3, 'Study time', duration(active), 'orange'],
          [
            GraduationCap,
            'Sessions',
            state.sessions.filter((s) => s.score).length,
            'blue',
          ],
        ] as const
      ).map(([I, name, value, c]) => (
        <div className="row" key={name}>
          <span className={'tile ' + c}>
            <I size={22} />
          </span>
          <div>
            <small>{name}</small>
            <strong>{value}</strong>
          </div>
        </div>
      ))}
    </div>
  )
}
function Progress({
  study,
  state,
  history,
  revise,
  open,
}: {
  state: State
  history: boolean
  study: (category: string, filter: string) => void
  revise: () => void
  open: (id: string) => void
}) {
  const {
    rows,
    first,
    topicStats,
    recurring,
    coverage,
    concepts,
    checks,
    byConcept,
    focus,
    passes,
    mocks,
  } = analyse(state)
  const [mode, change] = useState('All'),
    [range, days] = useState(0)
  const list = state.sessions.filter(
    (s) =>
      (mode === 'All' || s.mode === mode) &&
      (!range || s.started >= state.now - range * 86400000),
  )
  function download(format: string) {
    const values = list.flatMap((s) =>
      s.ids.map((k) => {
        const a = s.answers[k],
          q = lookup[k]
        return {
          session: s.id,
          mode: s.mode,
          started: s.started,
          ended: s.ended,
          id: k,
          concept: q.concept,
          question: q.prompt,
          selected: a?.choice || '',
          correct: q.correct,
          explanation: q.explanation,
          options: JSON.stringify(q.options),
          ok: a?.ok ?? '',
          ms: a?.ms ?? 0,
          confidence: a?.confidence || '',
          at: a?.at ?? '',
          score: s.score?.total ?? '',
        }
      }),
    )
    if (!values.length) return
    const csv = [Object.keys(values[0]), ...values.map((v) => Object.values(v))]
      .map((row) =>
        row.map((x) => '"' + String(x).replaceAll('"', '""') + '"').join(','),
      )
      .join('\r\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([format === 'csv' ? csv : JSON.stringify(values, null, 2)], {
        type: 'text/plain',
      }),
    )
    link.download = 'g1-sessions.' + format
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  const activity = (days: number) =>
    rows.filter((x) => x.at > state.now - days * 86400000).length
  return (
    <>
      <h1>
        {state.supervisor ? state.alias : history ? 'History' : 'Your progress'}
      </h1>
      {!history && (
        <>
          <Summary state={state} />
          <div className="split">
            <div className="panel">
              <h2>Knowledge</h2>
              {[
                ['Questions seen', percent(coverage)],
                ['Concepts covered', percent(concepts)],
                [
                  'Road signs',
                  accuracy(rows.filter((x) => x.q.section === 'signs')),
                ],
                [
                  'Road rules',
                  accuracy(rows.filter((x) => x.q.section === 'rules')),
                ],
                [
                  'Mastered',
                  byConcept.filter((x) => x.status === 'Mastered').length +
                    ' / ' +
                    byConcept.length,
                ],
                [
                  'Due for review',
                  byConcept.filter((x) => x.due && x.due <= state.now).length,
                ],
                ['Consecutive mock passes', passes],
                ['Completed mocks', mocks.length],
              ].map(([k, v]) => (
                <div className="between line" key={k}>
                  <span>{k}</span>
                  <b>{v}</b>
                </div>
              ))}
            </div>
            <div className="panel">
              <h2>Exam readiness</h2>
              <p>
                {checks.every((x) => x[1])
                  ? 'Training targets met.'
                  : 'Keep practising across signs and rules.'}{' '}
                These targets cannot guarantee a pass.
              </p>
              {checks.map(([name, ok]) => (
                <div className="row line" key={name}>
                  {ok ? <Check color="teal" size={18} /> : <span>○</span>}
                  {name}
                </div>
              ))}
            </div>
          </div>
          {state.supervisor && (
            <div className="split">
              <section className="panel exams">
                <h2>Mock exam history</h2>
                {mocks.length === 0 && <p>No completed mock exams yet.</p>}
                {mocks.map((s) => (
                  <button
                    key={s.id}
                    className="between entry"
                    onClick={() => open(s.id)}
                  >
                    <span>
                      {date(s.ended!)}
                      <small>
                        Signs {s.score!.signs}/20 · Rules {s.score!.rules}/20
                      </small>
                    </span>
                    <b>
                      {s.score!.passed ? 'Pass' : 'Fail'} · {s.score!.total}/40
                    </b>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </section>
              <section className="panel recurring">
                <h2>Recurring mistakes</h2>
                <p>
                  {recurring.length
                    ? 'Two or more incorrect answers on a concept. Outstanding retests appear first.'
                    : 'No concepts missed twice yet.'}
                </p>
                {recurring.map(
                  ({
                    id,
                    name,
                    status,
                    count,
                    latest,
                    sessions,
                    unresolved,
                  }) => {
                    const options: Record<string, string> = latest.q.options
                    return (
                      <details key={id}>
                        <summary>
                          {name} · {count} misses
                          <small>
                            {status} · {sessions}{' '}
                            {sessions === 1 ? 'session' : 'sessions'}
                            {unresolved ? ' · Retest needed' : ''}
                          </small>
                        </summary>
                        <p>Last missed {date(latest.at)}</p>
                        <strong>{latest.q.prompt}</strong>
                        <p>Selected · {options[latest.a.choice!]}</p>
                        <b>Correct · {options[latest.q.correct]}</b>
                        {latest.s.score && (
                          <button
                            className="link"
                            onClick={() => open(latest.s.id)}
                          >
                            Review session <ChevronRight size={16} />
                          </button>
                        )}
                      </details>
                    )
                  },
                )}
              </section>
            </div>
          )}
          <section className="panel topic-list">
            <h2>Topic coverage</h2>
            <p>
              Each question counts once, even if you answer it several times.
            </p>
            {topicStats.map(
              ({ category, total, seen, remaining, mastered, objectives }) => (
                <div className="topic" key={category}>
                  <div>
                    <div className="between">
                      <b>{category}</b>
                      <small>
                        {seen} / {total}
                      </small>
                    </div>
                    <progress
                      aria-label={category + ' coverage'}
                      value={seen}
                      max={total}
                    />
                  </div>
                  <small>
                    {accuracy(rows.filter((x) => x.q.category === category))}{' '}
                    accuracy
                  </small>
                  {state.supervisor && (
                    <small>
                      {mastered} / {objectives} concepts mastered
                    </small>
                  )}
                  {!state.supervisor && (
                    <button
                      className="outline"
                      aria-label={
                        (remaining ? 'Practise unseen · ' : 'Review · ') +
                        category
                      }
                      onClick={() =>
                        study(category, remaining ? 'Unseen' : 'Mixed')
                      }
                    >
                      {remaining ? 'Try unseen' : 'Review'}
                    </button>
                  )}
                </div>
              ),
            )}
          </section>
          <div className="panel">
            <div className="between">
              <h2>Revision</h2>
              {!state.supervisor && (
                <button
                  className="link"
                  onClick={revise}
                  disabled={!focus.length}
                >
                  Practise weak & due <ArrowRight size={17} />
                </button>
              )}
            </div>
            <p>
              {focus.length
                ? focus.length +
                  ' concepts need attention. Try a different question after a delay.'
                : 'No weak or due concepts right now.'}
            </p>
            {Object.entries(Object.groupBy(byConcept, (c) => c.status)).map(
              ([status, cs]) => (
                <details
                  key={status}
                  open={['Weak', 'Review due'].includes(status)}
                >
                  <summary>
                    {status} ({cs!.length})
                  </summary>
                  {cs!.map((c) => (
                    <div key={c.id} className="between line">
                      <span>
                        {c.name} · {accuracy(c.list)}
                      </span>
                      <small>
                        {c.due ? 'Review ' + date(c.due) : 'Unseen'}
                      </small>
                    </div>
                  ))}
                </details>
              ),
            )}
          </div>
          <div className="panel">
            <h2>Activity</h2>
            <p>
              {rows.length} answers · {activity(1)} in 24 hours · {activity(7)}{' '}
              in 7 days · {accuracy(first)} first-try accuracy ·{' '}
              {rows.length
                ? duration(
                    rows.reduce((n, x) => n + (x.a.ms || 0), 0) / rows.length,
                  )
                : '—'}{' '}
              average response time
            </p>
            <div className="between">
              <b>Last 10 answers</b>
              {accuracy(rows.slice(-10))}
              <b>Previous 10</b>
              {accuracy(rows.slice(-20, -10))}
            </div>
          </div>
        </>
      )}
      <div className="panel">
        <h2>Session history</h2>
        <div className="row filters">
          <select
            aria-label="Mode"
            value={mode}
            onChange={(e) => change(e.target.value)}
          >
            {['All', ...modes.map((m) => m[0])].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <select
            aria-label="Period"
            value={range}
            onChange={(e) => days(+e.target.value)}
          >
            <option value="0">All time</option>
            <option value="1">24 hours</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
          </select>
          {state.supervisor &&
            ['CSV', 'JSON'].map((x) => (
              <button
                key={x}
                className="outline"
                disabled={!list.length}
                onClick={() => download(x.toLowerCase())}
              >
                {x}
              </button>
            ))}
        </div>
        {!list.length && <p>No sessions in this view yet.</p>}
        {list.map((s) => (
          <button
            className="between entry"
            key={s.id}
            disabled={!s.score}
            onClick={() => open(s.id)}
          >
            <span>
              {label(s.mode)}
              <small>
                {date(s.started)} · {duration(sum(s))}
              </small>
            </span>
            <b>
              {s.score
                ? (s.mode === 'Mock'
                    ? s.score.passed
                      ? 'Pass · '
                      : 'Fail · '
                    : '') +
                  s.score.total +
                  '/' +
                  s.ids.length
                : 'In progress'}
            </b>
            <ChevronRight size={18} />
          </button>
        ))}
      </div>
    </>
  )
}
function Report({
  s,
  close,
  again,
}: {
  s: Session
  close: () => void
  again?: () => void
}) {
  const [errors, show] = useState(false),
    r = s.score!
  return (
    <section className="narrow">
      <button className="link" onClick={close}>
        <ChevronLeft /> Progress
      </button>
      <div className="panel">
        <h2>
          {label(s.mode)} ·{' '}
          {r.passed === null ? 'Results' : r.passed ? 'Passed' : 'Did not pass'}
        </h2>
        <h1>
          {r.total} / {s.ids.length}
        </h1>
        <p>
          {s.deadline && s.ended === s.deadline ? 'Time expired · ' : ''}
          {s.ids.length - r.total - r.missing} incorrect · {r.missing}{' '}
          unanswered · {duration(sum(s))} active
        </p>
        {(['signs', 'rules'] as const).map((section) => (
          <div className="between line" key={section}>
            Road {section}
            <b>
              {r[section]} /{' '}
              {s.ids.filter((k) => lookup[k].section === section).length}
            </b>
          </div>
        ))}
        {again && (
          <button className="primary" onClick={again}>
            Practise again <ArrowRight />
          </button>
        )}
      </div>
      <div className="between title">
        <h2>Review answers</h2>
        <button className="link" onClick={() => show(!errors)}>
          {errors ? 'Show all' : 'Missed only'}
        </button>
      </div>
      {s.ids.map((k, i) => {
        const q = lookup[k],
          a = s.answers[k],
          opts: Record<string, string> = q.options
        if (errors && a.ok) return null
        return (
          <div key={k} className="panel">
            <small>
              {i + 1} ·{' '}
              {a.ok ? 'Correct' : a.choice ? 'Incorrect' : 'Unanswered'} ·{' '}
              {duration(a.ms || 0)} {a.confidence} {a.flag ? ' · Flagged' : ''}
            </small>
            <h3>{q.prompt}</h3>
            {q.asset && (
              <img
                className="diagram"
                src={'./art/' + q.asset + '.svg'}
                alt={alt[q.asset]}
              />
            )}
            <p>Selected · {opts[a.choice!] || 'Unanswered'}</p>
            <b>Correct · {opts[q.correct]}</b>
            <p>{q.explanation}</p>
            <a href={q.source} target="_blank" rel="noreferrer">
              {q.reference} ↗
            </a>
          </div>
        )
      })}
    </section>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js')
