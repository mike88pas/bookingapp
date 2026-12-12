import { useState, type FormEvent } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Navigate, useNavigate } from 'react-router-dom';
import { auth } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';

const inputClass =
  'min-h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-base text-ink';

export function Login() {
  const { user, loading: authLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  if (!authLoading && user) return <Navigate to="/app" replace />;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      navigate('/app');
    } catch {
      setError('Nieprawidłowy e-mail lub hasło. Sprawdź dane i spróbuj ponownie.');
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-4 rounded-card border border-line bg-surface p-6"
      >
        <div>
          <h1 className="text-2xl font-semibold text-ink">Panel personelu</h1>
          <p className="mt-1 text-sm text-muted">Zaloguj się kontem salonu.</p>
        </div>
        {error && (
          <div
            role="alert"
            className="rounded-control border border-line bg-soft px-3 py-2 text-sm text-danger"
          >
            {error}
          </div>
        )}
        <div>
          <label htmlFor="login-email" className="mb-1 block text-sm font-medium text-ink">
            E-mail
          </label>
          <input
            id="login-email"
            type="email"
            inputMode="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label
            htmlFor="login-password"
            className="mb-1 block text-sm font-medium text-ink"
          >
            Hasło
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 w-full rounded-control bg-action px-4 font-medium text-on-action hover:bg-action-hover disabled:opacity-50"
        >
          {submitting ? 'Loguję…' : 'Zaloguj'}
        </button>
      </form>
    </main>
  );
}
