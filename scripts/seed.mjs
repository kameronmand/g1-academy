import bank from '../content/questions.json' with { type: 'json' }
const quote = (s) => "'" + s.replaceAll("'", "''") + "'"
console.log(
  'update academy.bank set current_version=false;\ninsert into academy.bank(key,section,concept,correct) values\n' +
    bank
      .filter((q) => q.status === 'verified')
      .map(
        (q) =>
          '(' +
          [q.id + '@' + q.version, q.section, q.concept, q.correct]
            .map(quote)
            .join(',') +
          ')',
      )
      .join(',\n') +
    '\non conflict(key) do update set current_version=true;',
)
