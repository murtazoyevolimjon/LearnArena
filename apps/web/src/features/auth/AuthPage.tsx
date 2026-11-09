import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { loginSchema, registerSchema } from '@learnarena/shared';
import { errorCode, fieldErrors } from '../../lib/api';
import { useAuth } from './AuthContext';

type Mode = 'login' | 'register';

function Field(props: {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  autoComplete: string;
}) {
  const { id, label, type = 'text', value, onChange, error, hint, autoComplete } = props;
  const describedBy = [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input"
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        required
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-1 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

export function AuthPage({ mode }: { mode: Mode }) {
  const { t } = useTranslation();
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [form, setForm] = useState({ email: '', username: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');

    // Server bilan bir xil Zod sxemasi: tarmoqqa chiqmasdan tez xabar
    const parsed = (isRegister ? registerSchema : loginSchema).safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) errs[String(issue.path[0])] ??= issue.message;
      setErrors(errs);
      return;
    }
    setErrors({});

    setBusy(true);
    try {
      if (isRegister) await register(parsed.data as Parameters<typeof register>[0]);
      else await login(parsed.data as Parameters<typeof login>[0]);
      navigate(from, { replace: true });
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      else {
        const code = errorCode(err);
        const known = ['INVALID_CREDENTIALS', 'ACCOUNT_BLOCKED', 'RATE_LIMITED', 'CONFLICT', 'NETWORK'];
        setFormError(t(`auth.errors.${known.includes(code) ? code : 'UNKNOWN'}`));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-8 max-w-md">
      <div className="card">
        <h1 className="mb-6 text-2xl font-bold">{t(isRegister ? 'auth.registerTitle' : 'auth.loginTitle')}</h1>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="email" label={t('auth.email')} type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
          {isRegister && (
            <Field id="username" label={t('auth.username')} autoComplete="username" value={form.username} onChange={set('username')} error={errors.username} />
          )}
          <Field
            id="password"
            label={t('auth.password')}
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            value={form.password}
            onChange={set('password')}
            error={errors.password}
            hint={isRegister ? t('auth.passwordHint') : undefined}
          />
          {/* role="alert": ekran o'qigichlar xatoni darhol e'lon qiladi */}
          <div role="alert" className="min-h-[1.25rem] text-sm text-red-600 dark:text-red-400">
            {formError}
          </div>
          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? t('auth.loading') : t(isRegister ? 'auth.submitRegister' : 'auth.submitLogin')}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
          {t(isRegister ? 'auth.haveAccount' : 'auth.noAccount')}{' '}
          <Link to={isRegister ? '/login' : '/register'} className="font-medium text-brand-600 hover:underline">
            {t(isRegister ? 'nav.login' : 'nav.register')}
          </Link>
        </p>
      </div>
    </div>
  );
}
