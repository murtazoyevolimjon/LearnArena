import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { ErrorBox, ProgressBar, Spinner } from './ui';
import { useDashboard } from './queries';

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="card !p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** Bosh sahifa: shaxsiy progress paneli */
export function HomePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const dash = useDashboard();
  const d = dash.data;
  const isNewUser = d && d.practice.attempts === 0 && d.flashcards.total === 0;

  return (
    <>
      <header className="mb-6">
        <h1 className="text-2xl font-bold">{t('home.welcome', { name: user?.username })}</h1>
        <p className="text-sm text-slate-500">@{user?.handle}</p>
      </header>

      {dash.isPending && <Spinner />}
      {dash.isError && <ErrorBox onRetry={() => void dash.refetch()} />}

      {d && (
        <>
          {/* Asosiy chaqiriq: takrorlash kerak bo'lgan kartalar yoki yangi boshlovchilar uchun yo'l */}
          <div className="card mb-6 flex flex-wrap items-center justify-between gap-4 !border-brand-500">
            <div>
              <p className="text-lg font-semibold">
                {isNewUser ? t('home.startTitle') : d.flashcards.dueNow > 0 ? t('home.dueTitle', { count: d.flashcards.dueNow }) : t('home.noDueTitle')}
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-400">{isNewUser ? t('home.startSub') : t('home.dueSub')}</p>
            </div>
            <div className="flex gap-2">
              <Link to="/flashcards" className="btn-primary">
                {t('nav.flashcards')}
              </Link>
              <Link to="/practice" className="btn-ghost border border-slate-300 dark:border-slate-700">
                {t('nav.practice')}
              </Link>
            </div>
          </div>

          <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={t('home.streak')} value={`🔥 ${d.streakDays}`} hint={t('home.days')} />
            <Stat label={t('home.accuracy')} value={`${d.practice.accuracy}%`} hint={t('home.answers', { correct: d.practice.correct, total: d.practice.attempts })} />
            <Stat label={t('home.cardsDue')} value={d.flashcards.dueNow} />
            <Stat label={t('home.mastered')} value={d.flashcards.byStatus.MASTERED} hint={t('home.learning', { count: d.flashcards.byStatus.LEARNING + d.flashcards.byStatus.REVIEW })} />
          </div>

          <h2 className="mb-3 text-lg font-semibold">{t('home.topicProgress')}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {d.topics.map((x) => (
              <li key={x.slug}>
                <Link to={`/topics/${x.slug}`} className="card block !p-4 hover:border-brand-500">
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium">{x.name}</span>
                    <span className="text-xs text-slate-500">
                      {x.learned} / {x.total}
                    </span>
                  </div>
                  <div className="mt-2">
                    <ProgressBar value={x.learned} max={x.total} label={`${x.name}: ${t('home.learnedCards')}`} />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {x.attempts > 0 ? t('home.topicAccuracy', { pct: Math.round((x.correct / x.attempts) * 100), n: x.attempts }) : t('home.notPracticed')}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
