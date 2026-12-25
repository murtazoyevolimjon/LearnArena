import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Role, type Difficulty } from '@learnarena/shared';
import { useAuth } from '../auth/AuthContext';
import { Code, DifficultyBadge, DifficultySelect, ErrorBox, PageTitle, Spinner, useDebounced } from './ui';
import { useQuestions, useTopics } from './queries';

/** /topics: mavzular katalogi */
/** Faqat adminga ko'rinadigan "Savol qo'shish" va "Fayl yuklash" tugmalari (server baribir admin huquqini tekshiradi). */
function AdminActions({ topic }: { topic?: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (user?.role !== Role.ADMIN) return null;
  const q = topic ? `?topic=${topic}` : '';
  return (
    <div className="mb-6 flex flex-wrap gap-2">
      <Link to={`/admin/questions/new${q}`} className="btn-primary">
        ➕ {t('admin.addQuestion')}
      </Link>
      <Link to={`/admin/import${q}`} className="btn-ghost border border-slate-300 dark:border-slate-700">
        📄 {t('admin.uploadFile')}
      </Link>
    </div>
  );
}

export function TopicsPage() {
  const { t } = useTranslation();
  const topics = useTopics();

  return (
    <>
      <PageTitle sub={t('topics.sub')}>{t('topics.title')}</PageTitle>
      <AdminActions />
      {topics.isPending && <Spinner />}
      {topics.isError && <ErrorBox onRetry={() => void topics.refetch()} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {topics.data?.map((topic) => (
          <article key={topic.id} className="card flex flex-col">
            <h2 className="text-lg font-semibold">
              <span aria-hidden="true" className="mr-2">
                {topic.icon}
              </span>
              {topic.name}
            </h2>
            {topic.description && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{topic.description}</p>}
            <p className="mt-3 text-sm text-slate-500">
              {t('topics.count', { count: topic.total })} · Junior {topic.counts.JUNIOR} · Middle {topic.counts.MIDDLE} · Senior {topic.counts.SENIOR}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to={`/topics/${topic.slug}`} className="btn-ghost border border-slate-300 dark:border-slate-700">
                {t('topics.questions')}
              </Link>
              <Link to={`/flashcards?topic=${topic.slug}`} className="btn-ghost border border-slate-300 dark:border-slate-700">
                {t('nav.flashcards')}
              </Link>
              <Link to={`/practice?topic=${topic.slug}`} className="btn-primary">
                {t('nav.practice')}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

/** /topics/:slug: mavzudagi savollar (filtr, qidiruv, teg, sahifalash) */
export function TopicPage() {
  const { t } = useTranslation();
  const { slug } = useParams();
  const topics = useTopics();
  const topic = topics.data?.find((x) => x.slug === slug);

  const [difficulty, setDifficulty] = useState<Difficulty | ''>('');
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());

  const result = useQuestions({ topic: slug, difficulty, q, tags: tag ? [tag] : undefined, page });
  const totalPages = result.data ? Math.max(1, Math.ceil(result.data.total / result.data.limit)) : 1;

  // Filtr o'zgarganda 1-sahifaga qaytamiz (aks holda mavjud bo'lmagan sahifada qolib ketish mumkin)
  const resetPage = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <>
      <Link to="/topics" className="text-sm text-brand-600 hover:underline">
        ← {t('topics.title')}
      </Link>
      <PageTitle sub={topic?.description}>{topic ? `${topic.icon ?? ''} ${topic.name}` : t('topics.title')}</PageTitle>
      <AdminActions topic={slug} />

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <div>
          <label htmlFor="search" className="sr-only">
            {t('topics.search')}
          </label>
          <input id="search" type="search" className="input" placeholder={t('topics.search')} value={search} onChange={(e) => resetPage(setSearch)(e.target.value)} />
        </div>
        <div>
          <label htmlFor="difficulty" className="sr-only">
            {t('learn.difficulty')}
          </label>
          <DifficultySelect id="difficulty" value={difficulty} onChange={resetPage(setDifficulty)} />
        </div>
      </div>

      {tag && (
        <p className="mb-4 text-sm">
          {t('topics.tagFilter')}: <strong>#{tag}</strong>{' '}
          <button type="button" className="ml-2 text-brand-600 hover:underline" onClick={() => resetPage(setTag)(null)}>
            {t('topics.clear')}
          </button>
        </p>
      )}

      {result.isPending && <Spinner />}
      {result.isError && <ErrorBox onRetry={() => void result.refetch()} />}
      {result.data && result.data.items.length === 0 && <p className="card text-center text-slate-500">{t('topics.empty')}</p>}

      <ul className="space-y-3">
        {result.data?.items.map((item) => (
          <li key={item.id} className="card !p-4">
            <div className="flex flex-wrap items-center gap-2">
              <DifficultyBadge value={item.difficulty} />
              {item.tags.map((tg) => (
                <button
                  key={tg}
                  type="button"
                  onClick={() => resetPage(setTag)(tg)}
                  className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                >
                  #{tg}
                </button>
              ))}
            </div>
            <h2 className="mt-2 font-medium">{item.text}</h2>
            {item.codeSnippet && <Code>{item.codeSnippet}</Code>}
            {/* details/summary: klaviatura va ekran o'qigichlar bilan tayyor ishlaydi */}
            <details className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
              <summary className="cursor-pointer text-sm font-medium text-brand-600">{t('topics.showAnswer')}</summary>
              <p className="mt-2">{item.answer}</p>
              {item.explanation && <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">💡 {item.explanation}</p>}
            </details>
          </li>
        ))}
      </ul>

      {result.data && totalPages > 1 && (
        <nav className="mt-6 flex items-center justify-between" aria-label={t('topics.pagination')}>
          <button type="button" className="btn-ghost border border-slate-300 dark:border-slate-700" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t('topics.prev')}
          </button>
          <span className="text-sm text-slate-500">
            {page} / {totalPages}
          </span>
          <button type="button" className="btn-ghost border border-slate-300 dark:border-slate-700" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            {t('topics.next')}
          </button>
        </nav>
      )}
    </>
  );
}
