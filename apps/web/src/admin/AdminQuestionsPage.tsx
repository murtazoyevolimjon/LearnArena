import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { QuestionStatus } from '@learnarena/shared';
import { DifficultyBadge, ErrorBox, PageTitle, Spinner, useDebounced } from '../features/learn/ui';
import { useTopics } from '../features/learn/queries';
import { useAdminQuestions } from './queries';

const STATUS_STYLE: Record<QuestionStatus, string> = {
  PUBLISHED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  DRAFT: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  ARCHIVED: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

/** /admin/questions: barcha savollar (qoralamalar ham): qidiruv, filtr, tahrirlash. */
export default function AdminQuestionsPage() {
  const { t } = useTranslation();
  const topics = useTopics();
  const [status, setStatus] = useState<QuestionStatus | ''>('');
  const [topic, setTopic] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  const list = useAdminQuestions({ status, topic, q, page });
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.limit)) : 1;
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <>
      <PageTitle sub={list.data && t('admin.list.total', { n: list.data.total })}>{t('admin.list.title')}</PageTitle>
      <div className="mb-4 flex flex-wrap gap-2">
        <Link to="/admin/questions/new" className="btn-primary">
          ➕ {t('admin.addQuestion')}
        </Link>
        <Link to="/admin/import" className="btn-ghost border border-slate-300 dark:border-slate-700">
          📄 {t('admin.uploadFile')}
        </Link>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div>
          <label htmlFor="aq-search" className="sr-only">
            {t('topics.search')}
          </label>
          <input id="aq-search" type="search" className="input" placeholder={t('topics.search')} value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
        </div>
        <div>
          <label htmlFor="aq-status" className="sr-only">
            {t('admin.list.status')}
          </label>
          <select id="aq-status" className="input" value={status} onChange={(e) => reset(setStatus)(e.target.value as QuestionStatus | '')}>
            <option value="">{t('admin.list.allStatuses')}</option>
            <option value="PUBLISHED">{t('admin.status.PUBLISHED')}</option>
            <option value="DRAFT">{t('admin.status.DRAFT')}</option>
          </select>
        </div>
        <div>
          <label htmlFor="aq-topic" className="sr-only">
            {t('practice.topic')}
          </label>
          <select id="aq-topic" className="input" value={topic} onChange={(e) => reset(setTopic)(e.target.value)}>
            <option value="">{t('practice.allTopics')}</option>
            {topics.data?.map((x) => (
              <option key={x.id} value={x.slug}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {list.isPending && <Spinner />}
      {list.isError && <ErrorBox onRetry={() => void list.refetch()} />}
      {list.data?.items.length === 0 && <p className="card text-center text-slate-500">{t('topics.empty')}</p>}

      <ul className="space-y-2">
        {list.data?.items.map((item) => (
          <li key={item.id}>
            <Link to={`/admin/questions/${item.id}/edit`} className="card block !p-4 hover:border-brand-500">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_STYLE[item.status]}`}>{t(`admin.status.${item.status}`)}</span>
                <DifficultyBadge value={item.difficulty} />
                <span className="text-slate-500">{item.topic.name}</span>
                {!item.answer && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">{t('admin.badge.noAnswer')}</span>}
                {item.aiGenerated && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">✨ {t('admin.badge.ai')}</span>}
              </div>
              <p className="mt-2 font-medium">{item.text}</p>
            </Link>
          </li>
        ))}
      </ul>

      {list.data && totalPages > 1 && (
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
