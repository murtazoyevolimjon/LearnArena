import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Difficulty } from '@learnarena/shared';

const DIFF_STYLE: Record<Difficulty, string> = {
  JUNIOR: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  MIDDLE: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  SENIOR: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
};

export function DifficultyBadge({ value }: { value: Difficulty }) {
  const { t } = useTranslation();
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${DIFF_STYLE[value]}`}>{t(`difficulty.${value}`)}</span>;
}

export function DifficultySelect({ value, onChange, id }: { value: Difficulty | ''; onChange: (v: Difficulty | '') => void; id: string }) {
  const { t } = useTranslation();
  return (
    <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value as Difficulty | '')}>
      <option value="">{t('learn.allDifficulties')}</option>
      {(['JUNIOR', 'MIDDLE', 'SENIOR'] as const).map((d) => (
        <option key={d} value={d}>
          {t(`difficulty.${d}`)}
        </option>
      ))}
    </select>
  );
}

export function Code({ children }: { children: string }) {
  return (
    <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-sm text-slate-100">
      <code>{children}</code>
    </pre>
  );
}

export function Spinner() {
  const { t } = useTranslation();
  return (
    <p role="status" className="py-8 text-center text-slate-500">
      {t('common.loadingPage')}
    </p>
  );
}

export function ErrorBox({ onRetry }: { onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="card text-center">
      <p>{t('learn.loadError')}</p>
      {onRetry && (
        <button type="button" className="btn-primary mt-4" onClick={onRetry}>
          {t('learn.retry')}
        </button>
      )}
    </div>
  );
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-bold">{children}</h1>
      {sub && <p className="mt-1 text-slate-600 dark:text-slate-400">{sub}</p>}
    </header>
  );
}

/** Qidiruv maydoni uchun: har harfda so'rov yubormaslik uchun qiymatni kechiktiradi. */
export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
    >
      <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}
