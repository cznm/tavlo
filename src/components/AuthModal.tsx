import { useEffect, useState, type FormEvent } from 'react';
import { X, AtSign, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isValidUsername, normalizeUsername } from '../lib/utils';

export function AuthModal() {
  const {
    authModalOpen,
    authModalMode,
    authModalReason,
    closeAuthModal,
    openAuthModal,
    signIn,
    signUp,
    resetPassword,
    configured,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (authModalOpen) {
      setError(null);
      setNotice(null);
    }
  }, [authModalOpen, authModalMode]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) return null;

  const isSignup = authModalMode === 'signup';
  const isForgot = authModalMode === 'forgot';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!configured) {
      setError('Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file first.');
      return;
    }

    if (isForgot) {
      setSubmitting(true);
      try {
        const res = await resetPassword(email);
        if (res.error) {
          setError(res.error);
        } else {
          setNotice(
            'If an account exists for that email, we sent a password reset link. Check your inbox and spam folder.'
          );
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (isSignup) {
      const cleanUser = normalizeUsername(username);
      if (!isValidUsername(cleanUser)) {
        setError('Username must be 3–24 characters using only lowercase letters, numbers, or _.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        const res = await signUp({
          email,
          password,
          username,
          displayName,
        });
        if (res.error) {
          setError(res.error);
        } else if (res.needsConfirmation) {
          setNotice(
            'Account created! Check your email to confirm your address, then log in.'
          );
          setPassword('');
        }
      } else {
        const res = await signIn(email, password);
        if (res.error) setError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={closeAuthModal}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          isForgot ? 'Reset your password' : isSignup ? 'Create a Tavlo account' : 'Log in to Tavlo'
        }
        className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#111114] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-100">
              {isForgot ? 'Reset password' : isSignup ? 'Join Tavlo' : 'Welcome back'}
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              {isForgot
                ? 'Enter your email and we will send you a reset link.'
                : authModalReason ||
                  (isSignup
                    ? 'Pick a unique @username to post, note, and message.'
                    : 'Log in to post, like, reply, and send messages.')}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {isSignup && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Username
                </label>
                <div className="relative">
                  <AtSign className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                    placeholder="alex_writes"
                    maxLength={24}
                    autoComplete="username"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pl-8 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  3–24 chars: lowercase letters, numbers, underscores
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Display name <span className="text-zinc-500">(optional)</span>
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  maxLength={40}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          {!isForgot && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300">Password</label>
                {!isSignup && (
                  <button
                    type="button"
                    onClick={() => openAuthModal('forgot')}
                    className="text-[11px] text-zinc-400 transition hover:text-zinc-100 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignup ? 'At least 6 characters' : '••••••••'}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300">
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-100 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isForgot ? 'Send reset link' : isSignup ? 'Create account' : 'Log in'}
          </button>
        </form>

        <div className="mt-5 text-center text-xs text-zinc-400">
          {isForgot ? (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="font-medium text-zinc-100 hover:underline"
            >
              Back to log in
            </button>
          ) : isSignup ? (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => openAuthModal('login', authModalReason ?? undefined)}
                className="font-medium text-zinc-100 hover:underline"
              >
                Log in
              </button>
            </>
          ) : (
            <>
              New to Tavlo?{' '}
              <button
                type="button"
                onClick={() => openAuthModal('signup', authModalReason ?? undefined)}
                className="font-medium text-zinc-100 hover:underline"
              >
                Sign up
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
