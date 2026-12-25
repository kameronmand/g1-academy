import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { database } from './db.mjs'
import { chooseTargeted } from '../supabase/functions/_shared/targeted.ts'

const secretPath = process.env.G1_PRIVATE_STAGING_SQL
const learners = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]

async function as(db, uid, query, params = [], role = 'authenticated') {
  return db.transaction(async (tx) => {
    await tx.exec('set local role ' + role)
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [uid])
    return (await tx.query(query, params)).rows[0]?.result
  })
}
const release = 'reviewed-2026-12-24'
const study = (db, user, packet) =>
  as(db, user, 'select public.g1($1) as result', [{ release, ...packet }])
const assessment = (db, user, packet) =>
  as(db, user, 'select public.g1_readiness($1) as result', [packet])
const syntheticForms = `
  insert into readiness.forms(release,lineage,enabled)
  select 'synthetic','sample-'||f,true from generate_series(1,5) f;
  insert into readiness.items(form,ordinal,logical_id,version,section,prompt,options,correct,digest)
  select id,n,lineage||'-'||n,1,case when n<=20 then 'signs' else 'rules' end,
    'Synthetic item '||n,'{"a":"First","b":"Second","c":"Third","d":"Fourth"}','a',repeat('0',64)
  from readiness.forms,generate_series(1,40) n;
`

const submit = (db, user, view, packet) =>
  assessment(db, user, {
    attempt: view.attempt,
    item: view.item,
    revision: view.revision,
    ...packet,
  })

test('staging preserves versions and validates the trust boundaries and score policy', async (t) => {
  const db = await database()
  t.after(async () => db.close())
  for (const [i, uid] of learners.entries()) {
    await db.query('insert into auth.users(id) values ($1)', [uid])
    if (i < 3)
      await db.query(
        'insert into academy.members(id,alias,supervisor) values ($1,$2,$3)',
        [uid, 'Staging ' + i, i === 2],
      )
  }
  const [a, b, supervisor, unassigned] = learners

  await t.test('all archived keys and public admission counts', async () => {
    assert.deepEqual(
      (
        await db.query(`
      select (select count(*)::int from academy.bank) total,
      (select count(*)::int from academy.bank where current_version) current,
      (select count(*)::int from academy.eligible) eligible
    `)
      ).rows[0],
      { total: 949, current: 718, eligible: 679 },
    )
    await assert.rejects(
      study(db, a, {
        action: 'start',
        release: 'outdated',
        id: randomUUID(),
        mode: 'Mock',
      }),
      /Refresh to get the latest questions/,
    )
    const forbidden = (
      await db.query('select key from academy.bank where legal_hold limit 1')
    ).rows[0].key
    await assert.rejects(
      study(db, a, {
        action: 'start',
        id: randomUUID(),
        mode: 'Practice',
        ids: [forbidden],
        clock: 'Off',
        seconds: 0,
      }),
      /Refresh the question bank/,
    )
    const old = randomUUID()
    await db.query(
      `
      insert into academy.sessions(id,learner,mode,ids,clock,seconds,settings,started)
      values ($1,$2,'Learn',array['on-001@1'],'Off',0,'Historical',1)
    `,
      [old, a],
    )
    const oldState = (await study(db, a, { action: 'load' })).sessions[0]
    assert.equal(oldState.ids[0], 'on-001@1')
    const saved = await study(db, a, {
      action: 'finish',
      q: 'on-001@1',
      choice: 'd',
      rev: 0,
      id: old,
    })
    assert.equal(saved.sessions[0].score.signs, 1)
  })

  await t.test(
    'deterministic Standard spacing and seeded Mock with no marks before submit',
    async () => {
      const id = randomUUID()
      const now = Date.now()
      const keys = async () =>
        (
          await db.query('select academy.standard_keys($1,$2,$3,$4,12) keys', [
            a,
            { category: 'Road signs' },
            id,
            now,
          ])
        ).rows[0].keys
      const first = await keys()
      assert.deepEqual(await keys(), first)
      assert.equal(new Set(first).size, 12)
      assert.equal(
        (
          await db.query(
            'select count(distinct concept)::int n from academy.bank where key=any($1)',
            [first],
          )
        ).rows[0].n,
        12,
      )
      const samples = []
      for (let i = 0; i < 5; i++) {
        const drawn = (
          await db.query('select academy.mock_keys($1) keys', [randomUUID()])
        ).rows[0].keys
        assert.equal(new Set(drawn).size, 40)
        samples.push(drawn.join(','))
      }
      assert.equal(new Set(samples).size, 5)
    },
  )

  await t.test(
    'server-only Targeted replays shared Learn evidence, pins choices and rejects a stale proposal',
    async () => {
      const open = (
        await study(db, a, {
          action: 'start',
          mode: 'Learn',
          id: randomUUID(),
          goal: 1,
        })
      ).sessions[0]
      assert.equal(open.policy, 'standard-1')
      const k = open.ids[0]
      const mark = {
        action: 'save',
        q: k,
        rev: 0,
        id: open.id,
        position: 1,
        ok: true,
        at: 0,
      }
      const marked = (await study(db, a, mark)).sessions[0]
      assert.equal(marked.answers[k].choice, open.orders[k][0])
      assert.equal(typeof marked.answers[k].ok, 'boolean')
      assert.ok(marked.answers[k].at > 0)
      await study(db, a, { action: 'finish', q: k, rev: 1, id: open.id })
      const p = {
        action: 'start',
        release,
        mode: 'Learn',
        policy: 'targeted-1',
        id: randomUUID(),
        goal: 3,
      }
      const context = () =>
        as(
          db,
          a,
          'select public.g1_targeted_context($1,$2) as result',
          [a, p],
          'service_role',
        )
      await assert.rejects(
        as(db, a, 'select public.g1_targeted_context($1,$2) as result', [a, p]),
        /permission denied/,
      )
      await assert.rejects(study(db, a, p), /Targeted practice unavailable/)
      const ctx = await context()
      assert.equal(ctx.events.length, 1)
      assert.equal(ctx.events[0].mode, 'learn')
      const pick = chooseTargeted(a, p.id, ctx)
      assert.ok(pick.proposal)
      const commit = (p, ctx, pick) =>
        as(
          db,
          a,
          'select public.g1_targeted_commit($1,$2,$3,$4,$5) as result',
          [a, p, ctx.token, pick.proposal, pick.why],
          'service_role',
        )
      const target = (await commit(p, ctx, pick)).sessions[0]
      assert.equal(target.policy, 'targeted-1')
      await assert.rejects(commit(p, ctx, pick), /snapshot changed/)
      const reveal = (
        await study(db, a, {
          action: 'save',
          id: p.id,
          q: pick.proposal,
          rev: 0,
          reveal: true,
        })
      ).sessions[0]
      const answer = (
        await study(db, a, {
          action: 'save',
          id: p.id,
          q: pick.proposal,
          rev: reveal.rev,
          position: 2,
        })
      ).sessions[0]
      assert.equal(answer.answers[pick.proposal].revealed, true)
      const next = await context()
      assert.equal(next.events.length, 2)
      assert.equal(next.events.at(-1).hinted, true)
      const nextPick = chooseTargeted(a, p.id, next)
      assert.notEqual(nextPick.proposal, pick.proposal)
      const extended = (
        await commit(
          { ...p, action: 'extend', rev: answer.rev },
          next,
          nextPick,
        )
      ).sessions[0]
      assert.equal(extended.idx, 1)
      assert.equal(extended.ids.length, 2)
    },
  )

  await t.test(
    'Readiness rejects raw access and keeps the current item, exposure, saved response and score scoped',
    async () => {
      await db.exec(
        secretPath ? readFileSync(secretPath, 'utf8') : syntheticForms,
      )
      await assert.rejects(
        as(db, a, 'select * from readiness.items', []),
        /permission denied/,
      )
      await assert.rejects(
        as(
          db,
          a,
          'select public.g1_readiness($1) as result',
          [{ action: 'start' }],
          'anon',
        ),
        /permission denied/,
      )
      await assert.rejects(
        assessment(db, unassigned, { action: 'start' }),
        /unavailable/,
      )
      await assert.rejects(
        assessment(db, supervisor, { action: 'start' }),
        /unavailable/,
      )
      const both = await Promise.all([
        assessment(db, a, { action: 'start' }),
        assessment(db, a, { action: 'start' }),
      ])
      const current = both[0]
      assert.equal(current.state, 'active')
      assert.ok(
        JSON.stringify(current) === JSON.stringify(both[1]),
        'Concurrent delivery changed',
      )
      assert.deepEqual(
        Object.keys(current).sort(),
        [
          'answer',
          'answered',
          'attempt',
          'choices',
          'image',
          'alt',
          'item',
          'position',
          'prompt',
          'revision',
          'section',
          'state',
        ].sort(),
      )
      assert.ok(
        current.choices.every(
          (v) => Object.keys(v).sort().join(',') === 'text,token',
        ),
      )
      await assert.rejects(
        assessment(db, b, { action: 'load', attempt: current.attempt }),
        /unavailable/,
      )
      await assert.rejects(
        submit(db, a, current, { action: 'save', choice: randomUUID() }),
        /unavailable/,
      )
      await assert.rejects(
        submit(db, a, current, { action: 'save', to: 40 }),
        /unavailable/,
      )
      const saved = await submit(db, a, current, {
        action: 'save',
        choice: current.choices[0].token,
      })
      assert.equal(saved.answered, 1)
      assert.equal(saved.revision, 1)
      assert.ok(
        JSON.stringify(
          await submit(db, a, current, {
            action: 'save',
            choice: current.choices[0].token,
          }),
        ) === JSON.stringify(saved),
        'Retry changed delivery',
      )
      assert.ok(
        JSON.stringify(await assessment(db, a, { action: 'load' })) ===
          JSON.stringify(saved),
        'Resume changed delivery',
      )
      const complete = await submit(db, a, saved, {
        action: 'submit',
        confirm: true,
        score: 40,
        firstExposure: true,
      })
      assert.equal(complete.state, 'complete')
      assert.equal(complete.score.unanswered, 39)
      assert.equal(complete.score.high, false)
      assert.ok(!('prompt' in complete))
      assert.deepEqual(
        await submit(db, a, saved, { action: 'submit', confirm: true }),
        complete,
      )
      const aggregate = await assessment(db, supervisor, {
        action: 'summary',
        student: a,
      })
      assert.equal(aggregate.used, 1)
      assert.equal(aggregate.high, 0)
      assert.ok(!('prompt' in aggregate))
      const exposures = (
        await db.query('select count(*)::int n from readiness.exposure')
      ).rows[0].n
      assert.equal(exposures, 1)
      if (secretPath) {
        const r = (
          await db.query(
            'select count(*)::int total,count(*) filter(where enabled)::int enabled from readiness.forms',
          )
        ).rows[0]
        assert.equal(r.total, 5)
        assert.ok(r.enabled > 0 && r.enabled < 5)
      }
    },
  )

  if (!secretPath)
    await t.test(
      'three distinct high forms qualify, failed sections and blank forms do not',
      async () => {
        for (const [signs, rules] of [
          [20, 15],
          [16, 16],
          [18, 18],
          [19, 20],
          [20, 18],
        ]) {
          let view = await assessment(db, b, { action: 'start' })
          for (let n = 1; n <= 40; n++) {
            const mark = n <= 20 ? n <= signs : n - 20 <= rules
            const choice = view.choices.find(
              (x) => x.text === (mark ? 'First' : 'Second'),
            )
            view = await submit(db, b, view, {
              action: 'save',
              choice: choice.token,
              to: Math.min(40, n + 1),
            })
          }
          const done = await submit(db, b, view, {
            action: 'submit',
            confirm: true,
          })
          assert.equal(done.score.signs, signs)
          assert.equal(done.score.rules, rules)
          assert.equal(done.score.minimum, Math.min(signs, rules) >= 16)
          assert.equal(done.score.high, Math.min(signs, rules) >= 18)
        }
        const exhausted = await assessment(db, b, { action: 'start' })
        assert.equal(exhausted.state, 'exhausted')
        assert.equal(exhausted.summary.high, 3)
        assert.equal(exhausted.summary.used, 5)
      },
    )
})
