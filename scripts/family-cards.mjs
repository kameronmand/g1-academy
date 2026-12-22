// Run once for a fresh, empty family project. Keep all output outside the checkout.
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync, realpathSync } from 'node:fs'
import { dirname, resolve, basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
if (!process.argv[2])
  throw Error('Specify a new private directory outside the repository')
const dest = resolve(process.argv[2])
const out = join(realpathSync(dirname(dest)), basename(dest))
if (out === root || out.startsWith(root + '/'))
  throw Error('Use a private directory outside the repository')
mkdirSync(out, { mode: 0o700 })
function save(name, body) {
  writeFileSync(join(out, name), body, { flag: 'wx', mode: 0o600 })
}
const expires = new Date(Date.now() + 30 * 86400000).toISOString()
const rows = ['maple', 'cedar', 'lake'].map((prefix, i) => {
  const admin = i === 2,
    alias = admin ? 'Administrator' : 'Learner ' + (i + 1)
  const handle = prefix + '-' + randomBytes(4).toString('hex')
  const code = randomBytes(16).toString('hex')
  const digest = createHash('sha256').update(code).digest('hex')
  save(
    alias.replace(' ', '-') + '.txt',
    `G1 Academy  /  ${alias}
https://g1-academy-family.kameron-m.chatgpt.site/

Username     ${handle}
Setup code   ${code}

1. Open the site and tap “Use a setup code”.
2. Paste your code. Choose a private password of at least six characters.
3. Tap “Create account”. Later, sign in with your username and password.

Use this code once before ${expires.slice(0, 10)} at ${expires.slice(11, 16)} UTC.
Keep your username. No personal email is needed. There is no email password reset.
${admin ? 'Keep this card private. You can review both learners. Choose a learner from the Supervisor dashboard.' : 'Your family administrator can see your answers, scores and study time.'}
Sign out on shared devices. Keep your password to yourself.
`,
  )
  return (
    "('" +
    digest +
    "','" +
    handle +
    "','" +
    alias +
    "'," +
    admin +
    ",'" +
    expires +
    "')"
  )
})
save(
  'initialize.sql',
  `begin;
do $$begin
if exists(select from academy.members where enabled) or exists(select from academy.invites)
then raise exception 'Only for a new family installation'; end if;
end$$;
insert into academy.invites(digest,handle,alias,supervisor,expires_at) values
${rows.join(',\n')};
commit;
`,
)
console.log(
  'Created separate setup cards and initialization SQL in the private directory.',
)
