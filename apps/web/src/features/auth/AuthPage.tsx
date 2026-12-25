import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { loginSchema, registerSchema, type CodeRequiredResponse } from '@learnarena/shared';
import { errorCode, fieldErrors } from '../../lib/api';
import { useAuth } from './AuthContext';

type Mode = 'login' | 'register';
type Method = 'email' | 'telegram';

const RESEND_SECONDS = 60;
const KNOWN_ERRORS = [
  'INVALID_CREDENTIALS',
  'INVALID_CODE',
  'ACCOUNT_BLOCKED',
  'RATE_LIMITED',
  'CONFLICT',
  'DELIVERY_FAILED',
  'TELEGRAM_UNAVAILABLE',
  'NETWORK',
];
const errorText = (t: (k: string) => string, err: unknown) => {
  const code = errorCode(err);
  return t(`auth.errors.${KNOWN_ERRORS.includes(code) ? code : 'UNKNOWN'}`);
};

function Field(props: {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  autoComplete: string;
}) {
  const { id, label, type = 'text', value, onChange, error, hint, placeholder, autoComplete } = props;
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
        placeholder={placeholder}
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

/** Ro'yxatdan o'tishni tasdiqlash: emailga yoki Telegramga kelgan 6 xonali kodni kiritish. */
function CodeStep({ info, onBack }: { info: CodeRequiredResponse; onBack: () => void }) {
  const { t } = useTranslation();
  const { verifyCode, resendCode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const isTelegram = info.channel === 'TELEGRAM';

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info2, setInfo2] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);

  // Qayta yuborish tugmasi uchun sekundomer (serverdagi 60 s cooldown bilan mos)
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setInfo2('');
    if (code.length !== info.codeLength) {
      setError(t('auth.code.format', { n: info.codeLength }));
      return;
    }
    setError('');
    setBusy(true);
    try {
      await verifyCode(info.identifier, code);
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorText(t, err));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  async function onResend() {
    setError('');
    try {
      await resendCode(info.identifier);
      setInfo2(t('auth.code.resent'));
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(errorText(t, err));
    }
  }

  return (
    <div className="card">
      <h1 className="text-2xl font-bold">{t(isTelegram ? 'auth.code.titleTelegram' : 'auth.code.title')}</h1>

      {isTelegram && info.telegramLink ? (
        // Hisob botga hali ulanmagan: foydalanuvchi botni ochib "Start" bosishi kerak
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-400">
          <li>{t('auth.code.tgStep1')}</li>
          <li>{t('auth.code.tgStep2')}</li>
          <li>{t('auth.code.tgStep3', { n: info.codeLength })}</li>
        </ol>
      ) : (
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {t(isTelegram ? 'auth.code.sentToTelegram' : 'auth.code.sentTo', { to: isTelegram ? `@${info.identifier}` : info.identifier, n: info.codeLength })}
        </p>
      )}

      {isTelegram && info.telegramLink && (
        <a href={info.telegramLink} target="_blank" rel="noopener noreferrer" className="btn-primary mt-4 w-full">
          {t('auth.code.openBot')}
        </a>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <div>
          <label htmlFor="code" className="mb-1 block text-sm font-medium">
            {t('auth.code.label')}
          </label>
          <input
            id="code"
            name="code"
            value={code}
            // Faqat raqamlar; mobil qurilmada raqamli klaviatura va kodni avto-to'ldirish
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, info.codeLength))}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={info.codeLength}
            autoFocus={!(isTelegram && info.telegramLink)}
            className="input text-center text-2xl tracking-[0.5em]"
            aria-invalid={error ? true : undefined}
            aria-describedby="code-msg"
            placeholder={'·'.repeat(info.codeLength)}
          />
        </div>
        <div id="code-msg" role="alert" className="min-h-[1.25rem] text-sm">
          {error && <span className="text-red-600 dark:text-red-400">{error}</span>}
          {!error && info2 && <span className="text-emerald-600 dark:text-emerald-400">{info2}</span>}
        </div>
        <button type="submit" className="btn-primary w-full" disabled={busy || code.length !== info.codeLength}>
          {busy ? t('auth.loading') : t('auth.code.submit')}
        </button>
      </form>
      {!isTelegram && <p className="mt-4 text-xs text-slate-500">{t('auth.code.spamHint')}</p>}
      <div className="mt-4 flex items-center justify-between">
        <button type="button" className="btn-ghost" onClick={onBack}>
          {t('auth.code.back')}
        </button>
        <button type="button" className="btn-ghost" onClick={() => void onResend()} disabled={wait > 0}>
          {wait > 0 ? t('auth.code.resendIn', { s: wait }) : t('auth.code.resend')}
        </button>
      </div>
    </div>
  );
}

export function AuthPage({ mode }: { mode: Mode }) {
  const { t } = useTranslation();
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [pending, setPending] = useState<CodeRequiredResponse | null>(null);

  const [method, setMethod] = useState<Method>('email');
  const [form, setForm] = useState({ contact: '', username: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');

    // Server bilan bir xil Zod sxemasi: tarmoqqa chiqmasdan tez xabar
    const parsed = isRegister
      ? registerSchema.safeParse({
          [method]: form.contact,
          username: form.username,
          password: form.password,
        })
      : loginSchema.safeParse({ identifier: form.contact, password: form.password });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) errs[String(issue.path[0])] ??= issue.message;
      setErrors(errs);
      return;
    }
    setErrors({});

    setBusy(true);
    try {
      const res = isRegister
        ? await register(parsed.data as Parameters<typeof register>[0])
        : await login(parsed.data as Parameters<typeof login>[0]);
      if (res) setPending(res); // kod yuborildi (yoki botni ochish kerak), kod qadamiga o'tamiz
      else navigate(from, { replace: true }); // tasdiqlangan hisob: parol yetarli, darhol kirildi
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      else setFormError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  }

  if (pending) {
    return (
      <div className="mx-auto mt-8 max-w-md">
        <CodeStep info={pending} onBack={() => setPending(null)} />
      </div>
    );
  }

  // Xato qaysi nom bilan kelmasin (email / telegram / identifier), kontakt maydonida ko'rsatamiz
  const contactError = errors.email ?? errors.telegram ?? errors.identifier;

  return (
    <div className="mx-auto mt-8 max-w-md">
      <div className="card">
        <h1 className="mb-6 text-2xl font-bold">{t(isRegister ? 'auth.registerTitle' : 'auth.loginTitle')}</h1>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {isRegister && (
            <div role="group" aria-label={t('auth.method.label')} className="grid grid-cols-2 gap-2">
              {(['email', 'telegram'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={method === m}
                  onClick={() => {
                    setMethod(m);
                    setErrors({});
                    setForm((f) => ({ ...f, contact: '' }));
                  }}
                  className={`btn border ${
                    method === m
                      ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-brand-100'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {t(`auth.method.${m}`)}
                </button>
              ))}
            </div>
          )}

          <Field
            id="contact"
            label={isRegister ? t(`auth.contact.${method}`) : t('auth.identifier')}
            type={isRegister && method === 'email' ? 'email' : 'text'}
            autoComplete={isRegister && method === 'email' ? 'email' : 'username'}
            placeholder={isRegister && method === 'telegram' ? '@username' : undefined}
            value={form.contact}
            onChange={set('contact')}
            error={contactError}
            hint={isRegister && method === 'telegram' ? t('auth.telegramHint') : undefined}
          />
          {isRegister && (
            <Field id="username" label={t('auth.username')} autoComplete="nickname" value={form.username} onChange={set('username')} error={errors.username} />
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
