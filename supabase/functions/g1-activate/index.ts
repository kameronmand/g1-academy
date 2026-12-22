// Pre-login endpoint. Possession of a one-time, high-entropy invitation is the credential.
// No learner data, role, email, or client-selected username is accepted in the request.
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const response = (status: number, result: object = {}) =>
  Response.json(result, { status, headers })
const url = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const post = (path: string, body: object) =>
  fetch(url + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      Authorization: 'Bearer ' + key,
    },
    body: JSON.stringify(body),
  })
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return response(405)
  if (Number(req.headers.get('content-length')) > 2048) return response(413)
  try {
    const { code, password } = await req.json()
    if (
      typeof code !== 'string' ||
      !/^[a-f0-9]{32}$/.test(code) ||
      typeof password !== 'string' ||
      !password.length ||
      new TextEncoder().encode(password).length > 72
    )
      return response(400)
    const sha = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(code),
    )
    const code_digest = Array.from(new Uint8Array(sha), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
    const lookup = await post('/rest/v1/rpc/g1_invite_handle', { code_digest })
    if (!lookup.ok) return response(503)
    const handle = await lookup.json()
    if (!handle) return response(403)
    const created = await post('/auth/v1/admin/users', {
      email: handle + '@g1.example.invalid',
      password,
      email_confirm: true,
      app_metadata: { g1_activation: true },
    })
    if (!created.ok) return response(created.status === 422 ? 422 : 503)
    return response(201, { handle })
  } catch {
    return response(400)
  }
})
