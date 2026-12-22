import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
export async function database() {
  const db = new PGlite()
  await db.exec(`create schema auth; create table auth.users(id uuid primary key, email text, raw_app_meta_data jsonb, raw_user_meta_data jsonb);create role service_role bypassrls;
 create role anon;create role authenticated;
 create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;`)
  for (const f of readdirSync('supabase/migrations').sort())
    await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'))
  await db.exec(execFileSync('node', ['scripts/seed.mjs']).toString())
  return db
}
