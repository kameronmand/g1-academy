import { audit, readBank, readJSON } from './bank.mjs'

const bank = readBank()
const { errors } = audit(bank)
if (errors.length) throw Error(errors.join('\n'))
const release = readJSON('content/release.json')
const selector = readJSON('content/selector-metadata-by-version.json')
const current = new Set(bank.questions.map((q) => q.id + '@' + q.version))
const quote = (s) => (s == null ? 'null' : "'" + s.replaceAll("'", "''") + "'")
const rows = [...bank.questions, ...bank.archive].map((q) => {
  const key = q.id + '@' + q.version
  const item = selector[key]
  if (
    current.has(key) &&
    (!item ||
      item.id !== q.id ||
      item.version !== q.version ||
      item.concept !== q.concept ||
      item.section !== q.section ||
      item.difficulty !== q.difficulty ||
      item.pool !== 'practice' ||
      item.status !== 'verified' ||
      item.choices !== 4)
  )
    throw Error('Invalid selector metadata for ' + key)
  return (
    '(' +
    [
      key,
      q.section,
      q.concept,
      q.correct,
      bank.versions[key],
      q.category,
      release.id,
      item ? JSON.stringify(item) : null,
    ]
      .map(quote)
      .join(',') +
    ',' +
    current.has(key) +
    ',' +
    Object.hasOwn(release.held, key) +
    ')'
  )
})
for (const k of Object.keys(release.held))
  if (!current.has(k)) throw Error('Unknown held revision')

console.log(`do $sync$
declare applied integer;
begin
  lock table academy.bank in share row exclusive mode;
  insert into academy.bank as existing(key,section,concept,correct,digest,category,release,item,current_version,legal_hold) values
  ${rows.join(',\n  ')}
  on conflict(key) do update set
    digest=excluded.digest,category=excluded.category,release=excluded.release,item=excluded.item,
    current_version=excluded.current_version,legal_hold=excluded.legal_hold
  where (existing.section,existing.concept,existing.correct)=(excluded.section,excluded.concept,excluded.correct)
    and (existing.digest is null or existing.digest=excluded.digest)
    and (existing.item is null or existing.item=excluded.item);
  get diagnostics applied = row_count;
  if applied <> ${rows.length} then raise exception 'Answer key collision. Check version history.'; end if;
  if exists(select 1 from academy.bank where current_version group by split_part(key,'@',1) having count(*)>1)
    then raise exception 'Unknown current versions. Reconcile the registry.'; end if;
end $sync$;`)
