'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { MapPin, ArrowRight } from 'lucide-react';

interface AuthViewProps {
  onSuccess: () => void;
}

export default function AuthView({ onSuccess }: AuthViewProps) {
  const supabase = createClient();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      if (mode === 'signup') {
        const cleanUsername = (username || email.split('@')[0] || 'user')
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '')
          .slice(0, 24);
        const cleanDisplay = displayName.trim() || cleanUsername;

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: cleanDisplay,
              username: cleanUsername,
            },
          },
        });

        if (signUpError) throw signUpError;

        if (data.session && data.user) {
          await supabase.from('profiles').upsert(
            {
              id: data.user.id,
              username: `${cleanUsername}_${data.user.id.slice(0, 4)}`,
              display_name: cleanDisplay,
              avatar_url: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(cleanDisplay)}&backgroundColor=e5192d`,
            },
            { onConflict: 'id' }
          );
          onSuccess();
        } else {
          setNotice('Account created! Check your email to confirm, then sign in.');
          setMode('login');
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        onSuccess();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      if (msg.toLowerCase().includes('rate limit')) {
        setError(
          'Supabase email rate limit reached (2/hr on free built-in SMTP). Turn off "Confirm email" in Supabase Dashboard → Authentication → Providers → Email, or use Instant Demo Login below.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: 'testcircle01@gmail.com',
        password: 'password123',
      });
      if (signInError) throw signInError;
      onSuccess();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Demo login failed';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="center-screen">
      <div className="auth-card">
        <div style={{ marginBottom: 24 }}>
          <div className="brand-mark">
            <span className="brand-dot" />
            <span>Circle</span>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: 14, marginTop: 8, lineHeight: 1.5 }}>
            Your local media circle — nearest friends, 24h stories, photo reels, direct DMs, and neighborhood communities.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            marginBottom: 20,
            padding: 4,
            background: '#f5f5f5',
            borderRadius: 999,
          }}
        >
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            style={{
              padding: '9px 12px',
              borderRadius: 999,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 13,
              background: mode === 'login' ? 'var(--red)' : 'transparent',
              color: mode === 'login' ? '#ffffff' : 'var(--text)',
            }}
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            style={{
              padding: '9px 12px',
              borderRadius: 999,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 13,
              background: mode === 'signup' ? 'var(--red)' : 'transparent',
              color: mode === 'signup' ? '#ffffff' : 'var(--text)',
            }}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {mode === 'signup' && (
            <>
              <div>
                <label className="label" htmlFor="auth-display-name">
                  Display Name
                </label>
                <input
                  id="auth-display-name"
                  className="input"
                  type="text"
                  placeholder="Alex Rivera"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="auth-username">
                  Username
                </label>
                <input
                  id="auth-username"
                  className="input"
                  type="text"
                  placeholder="alex_r"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </div>
            </>
          )}

          <div>
            <label className="label" htmlFor="auth-email">
              Email
            </label>
            <input
              id="auth-email"
              className="input"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="auth-password">
              Password
            </label>
            <input
              id="auth-password"
              className="input"
              type="password"
              placeholder="At least 6 characters"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--red-soft)',
                border: '1px solid var(--red-border)',
                color: '#b91c1c',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: '#f5f5f5',
                border: '1px solid var(--border)',
                color: 'var(--text)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {notice}
            </div>
          )}

          <button
            id="auth-submit-btn"
            type="submit"
            className="btn-red"
            disabled={loading}
            style={{ width: '100%', marginTop: 4 }}
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Log In to Circle'
              : 'Join Circle'}
            <ArrowRight size={16} />
          </button>
        </form>

        <button
          id="demo-login-btn"
          type="button"
          className="btn-outline"
          disabled={loading}
          onClick={handleDemoLogin}
          style={{ width: '100%', marginTop: 10 }}
        >
          Instant Demo Login (No Email Needed)
        </button>

        <div
          style={{
            marginTop: 20,
            paddingTop: 16,
            borderTop: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12,
            color: 'var(--text-muted)',
          }}
        >
          <MapPin size={14} color="var(--red)" />
          <span>Location access is requested next to find nearest friends.</span>
        </div>
      </div>
    </div>
  );
}
