import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ArrowRight, MapPin } from 'lucide-react'

export function FamilyLogin({ api }: { api: SupabaseClient | null }) {
  const [creating, switchForm] = useState(false)
  const [busy, wait] = useState(false)
  const [message, notify] = useState('')
  const [username, setName] = useState('')
  return (
    <main className="wrap family">
      <div className="family-intro">
        <div className="brand row">
          <img width="40" src="./icon.svg" alt="" />
          G1 Academy
        </div>
        <section className="hero">
          <div className="kicker">
            <MapPin size={16} />
            Ontario G1 prep
          </div>
          <h1>Family practice</h1>
          <p>Pick up where you left off on any device.</p>
        </section>
      </div>
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!api || busy) return
          wait(true)
          notify('')
          const fields = new FormData(e.currentTarget)
          const password = String(fields.get('password'))
          let handle = username.trim().toLowerCase()
          try {
            if (creating) {
              const code = String(fields.get('code'))
                .toLowerCase()
                .replace(/[\s-]/g, '')
              if (!/^[a-f0-9]{32}$/.test(code))
                return notify('Paste the complete setup code from your card.')
              if (new TextEncoder().encode(password).length > 72)
                return notify('Please choose a shorter password.')
              const { data, error } = await api.functions.invoke(
                'g1-activate',
                { body: { code, password } },
              )
              if (error || !data?.handle) {
                return notify(
                  error?.context?.status === 403
                    ? 'This code is invalid, used or expired. If you already set a password, sign in with the username on your card.'
                    : 'Setup could not finish. Try signing in with your card username or retry setup.',
                )
              }
              handle = data.handle
              setName(handle)
              switchForm(false)
            }
            const { error } = await api.auth.signInWithPassword({
              email: handle + '@g1.example.invalid',
              password,
            })
            if (error)
              notify(
                creating
                  ? 'Your account was created. Sign in with your new password.'
                  : 'Check your username and password, then try again.',
              )
          } catch {
            notify('Unable to connect. Check your connection and try again.')
          } finally {
            wait(false)
          }
        }}
      >
        <h2>{creating ? 'Create your account' : 'Welcome back'}</h2>
        <p>
          {creating
            ? 'Use your own setup card. Keep its username for future sign-ins.'
            : 'Enter the username on your family setup card.'}
        </p>
        {creating ? (
          <label>
            One-time setup code
            <input
              name="code"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              placeholder="Paste your code"
            />
          </label>
        ) : (
          <label>
            Username
            <input
              name="username"
              value={username}
              onChange={(e) => setName(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </label>
        )}
        <label>
          {creating ? 'Choose a password' : 'Password'}
          <input
            key={String(creating)}
            name="password"
            type="password"
            required
            minLength={creating ? 6 : undefined}
            autoComplete={creating ? 'new-password' : 'current-password'}
          />
          {creating && (
            <small>At least 6 characters. Letters alone are fine.</small>
          )}
        </label>
        {(!api || message) && (
          <p role="alert">{api ? message : 'Sign-in is unavailable.'}</p>
        )}
        <button className="primary" disabled={!api || busy}>
          {creating ? 'Create account' : 'Sign in'} <ArrowRight size={18} />
        </button>
        <button
          type="button"
          disabled={busy}
          className="link"
          onClick={() => {
            notify('')
            switchForm(!creating)
          }}
        >
          {creating ? 'Back to sign in' : 'Use a setup code'}
        </button>
        <small>
          Your family administrator can review learner answers, scores and study
          time. Sign out on shared devices.
        </small>
      </form>
    </main>
  )
}
