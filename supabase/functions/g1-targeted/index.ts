import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { chooseTargeted } from '../_shared/targeted.ts'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'private, no-store',
}
const respond = (data: unknown, status = 200) =>
  Response.json(data, { headers, status })
const api = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  },
)
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return respond({ error: 'Invalid request' }, 405)
  try {
    const token = req.headers
      .get('Authorization')
      ?.match(/^Bearer (\S+)$/i)?.[1]
    if (!token) return respond({ error: 'Sign in required' }, 401)
    const {
      data: { user },
      error: authError,
    } = await api.auth.getUser(token)
    if (authError || !user) return respond({ error: 'Sign in required' }, 401)
    const p = await req.json()
    if (
      !p ||
      p.policy !== 'targeted-1' ||
      !['start', 'extend'].includes(p.action) ||
      (p.action === 'start' && p.mode !== 'Learn') ||
      typeof p.id !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(p.id)
    )
      return respond({ error: 'Invalid request' }, 400)
    for (let i = 0; i < 2; i++) {
      const { data: context, error } = await api.rpc('g1_targeted_context', {
        learner_id: user.id,
        p,
      })
      if (error) return respond({ error: 'Practice unavailable' }, 403)
      const result = chooseTargeted(user.id, p.id, context)
      if (!result.proposal && p.action === 'start')
        return respond({ error: 'No matching questions' }, 422)
      const saved = await api.rpc('g1_targeted_commit', {
        learner_id: user.id,
        p,
        fingerprint: context.token,
        ...result,
      })
      if (!saved.error) return respond(saved.data)
      if (saved.error.message !== 'Practice snapshot changed') break
    }
    return respond({ error: 'Practice changed. Retry.' }, 409)
  } catch {
    return respond({ error: 'Practice unavailable' }, 400)
  }
})
