import groups from '../src/study-groups.json' with { type: 'json' }
import { readBank, audit } from './bank.mjs'
const bank = readBank()
const { errors } = audit(bank)
if (errors.length) throw Error(errors.join('\n'))
const quote = (s) => "'" + s.replaceAll("'", "''") + "'"
const rows = bank.questions.map(
  (q) =>
    '(' +
    [
      q.id + '@' + q.version,
      q.section,
      q.concept,
      q.correct,
      Object.hasOwn(groups, q.concept) ? groups[q.concept] : q.concept,
    ]
      .map(quote)
      .join(',') +
    ')',
)
// Apply a complete set in one statement, including the consistency check.
// Old keys remain addressable while their questions are no longer selectable.
console.log(`do $sync$
declare applied integer;
begin
  lock table academy.bank in share row exclusive mode;
  update academy.bank set current_version=false where current_version;
  insert into academy.bank as existing(key,section,concept,correct,study_group) values
  ${rows.join(',\n  ')}
  on conflict(key) do update set current_version=true,study_group=excluded.study_group
  where (existing.section,existing.concept,existing.correct)
      = (excluded.section,excluded.concept,excluded.correct);
  get diagnostics applied = row_count;
  if applied <> ${rows.length} then raise exception 'Answer key collision. Check version history.'; end if;
end $sync$;`)
