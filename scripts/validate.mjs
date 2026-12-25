import fs from 'node:fs'
import { readBank, combine, audit } from './bank.mjs'
const args = process.argv.slice(2)
const batch = args[0] === '--batch',
  recordVersions = args[0] === '--record'
try {
  if (
    args.length &&
    !(batch && args.length === 2) &&
    !(recordVersions && args.length === 1)
  )
    throw Error('Usage: node scripts/validate.mjs [--record | --batch DIR]')
  const base = readBank()
  const input = batch ? combine(base, args[1]) : base
  const { errors, coverage, hashes, advisories } = audit(input, {
    recordVersions,
  })
  console.log(JSON.stringify(coverage, null, 2))
  if (advisories.length)
    console.log(
      'Coverage advisories (only verified items count):\n' +
        advisories.join('\n'),
    )
  if (errors.length) throw Error(errors.join('\n'))
  if (recordVersions)
    fs.writeFileSync(
      'content/versions.json',
      JSON.stringify({ ...base.versions, ...hashes }, null, 2) + '\n',
    )
  console.log(
    batch
      ? 'Batch structure passed. No records imported.'
      : 'Release structure passed. Factual review is separate.',
  )
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
