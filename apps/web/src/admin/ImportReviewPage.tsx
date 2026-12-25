import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { AdminQuestionDto, Difficulty } from '@learnarena/shared';
import { DifficultyBadge, DifficultySelect, ErrorBox, PageTitle, ProgressBar, Spinner } from '../features/learn/ui';
import { StatusBadge } from './ImportPage';
import { useAdminQuestions, useAiStatus, useDeleteQuestion, useImport, useImportActions, useSaveQuestion } from './queries';

/** Bitta qoralama savol: javob va matnni joyida tahrirlash. Ro'yxat va sonlarni mutatsiyalarning o'zi yangilaydi. */
function DraftCard({ q }: { q: AdminQuestionDto }) {
  const { t } = useTranslation();
  const save = useSaveQuestion();
  const del = useDeleteQuestion();
  const [text, setText] = useState(q.text);
  const [answer, setAnswer] = useState(q.answer);
  const [explanation, setExplanation] = useState(q.explanation ?? '');
  const [difficulty, setDifficulty] = useState<Difficulty | ''>(q.difficulty);
  const [msg, setMsg] = useState('');
  const dirty = text !== q.text || answer !== q.answer || explanation !== (q.explanation ?? '') || difficulty !== q.difficulty;

  async function onSave() {
    setMsg('');
    try {
      await save.mutateAsync({
        id: q.id,
        body: { text: text.trim(), answer: answer.trim(), explanation: explanation.trim() || null, difficulty: (difficulty || 'JUNIOR') as Difficulty },
      });
      setMsg(t('admin.review.saved'));
    } catch {
      setMsg(t('admin.review.saveError'));
    }
  }

  async function onDelete() {
    await del.mutateAsync(q.id);
  }

  const missing = !answer.trim();
  return (
    <li className={`card !p-4 ${missing ? '!border-rose-400' : ''}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <DifficultyBadge value={q.difficulty} />
        <span className="rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">{q.topic.name}</span>
        {missing && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">{t('admin.badge.noAnswer')}</span>}
        {q.aiGenerated && !dirtyAnswer(answer, q) && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">✨ {t('admin.badge.ai')}</span>}
        {q.options && <span className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">{t('admin.badge.options', { n: q.options.length })}</span>}
      </div>

      <label className="sr-only" htmlFor={`t-${q.id}`}>
        {t('admin.form.question')}
      </label>
      <textarea id={`t-${q.id}`} rows={2} className="input font-medium" value={text} onChange={(e) => setText(e.target.value)} />
      {q.codeSnippet && <pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-2 text-xs text-slate-100">{q.codeSnippet}</pre>}

      <label className="mt-3 block text-xs font-medium" htmlFor={`a-${q.id}`}>
        {t('admin.form.answer')}
      </label>
      <textarea id={`a-${q.id}`} rows={3} className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={t('admin.review.answerPlaceholder')} />

      <details className="mt-2" open={Boolean(q.explanation)}>
        <summary className="cursor-pointer text-xs font-medium">{t('admin.form.explanation')}</summary>
        <textarea aria-label={t('admin.form.explanation')} rows={2} className="input mt-1" value={explanation} onChange={(e) => setExplanation(e.target.value)} />
      </details>

      {q.options && (
        <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
          {q.options.map((o, i) => (
            <li key={i} className={i === q.correctIndex ? 'font-medium text-emerald-700 dark:text-emerald-300' : 'text-slate-600 dark:text-slate-400'}>
              {String.fromCharCode(65 + i)}) {o} {i === q.correctIndex && '✓'}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="w-36">
          <DifficultySelect id={`d-${q.id}`} value={difficulty} onChange={setDifficulty} />
        </div>
        <button type="button" className="btn-primary !min-h-[40px]" onClick={() => void onSave()} disabled={!dirty || save.isPending}>
          {t('admin.review.save')}
        </button>
        <Link to={`/admin/questions/${q.id}/edit`} className="btn-ghost !min-h-[40px] border border-slate-300 dark:border-slate-700">
          {t('admin.review.moreEdit')}
        </Link>
        <button type="button" className="btn-ghost ml-auto !min-h-[40px] text-rose-600" onClick={() => void onDelete()} disabled={del.isPending}>
          {t('admin.form.delete')}
        </button>
        <span role="status" className="text-sm text-slate-500">
          {msg}
        </span>
      </div>
    </li>
  );
}

// Javob tahrirlangan bo'lsa "AI yozgan" belgisi ko'rsatilmaydi (saqlagach server ham olib tashlaydi)
const dirtyAnswer = (answer: string, q: AdminQuestionDto) => answer !== q.answer;

/** /admin/imports/:id: import holati, qoralamalarni ko'rib chiqish, tahrirlash va nashr qilish. */
export default function ImportReviewPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const imp = useImport(id);
  const ai = useAiStatus();
  const actions = useImportActions(id);
  const [page, setPage] = useState(1);
  const drafts = useAdminQuestions({ importId: id, status: 'DRAFT', page, limit: 20 });

  // Fon jarayoni (ajratish, javob yozish, mavzularga bo'lish) tugaganda ro'yxatni qayta o'qiymiz:
  // aks holda sahifa jarayon boshlanishidagi eski qoralamalarni ko'rsatib qolaveradi.
  const status = imp.data?.status;
  const prevStatus = useRef(status);
  const refetchDrafts = drafts.refetch;
  useEffect(() => {
    if (prevStatus.current === 'PROCESSING' && status && status !== 'PROCESSING') void refetchDrafts();
    prevStatus.current = status;
  }, [status, refetchDrafts]);

  if (imp.isPending) return <Spinner />;
  if (imp.isError || !imp.data) return <ErrorBox onRetry={() => void imp.refetch()} />;

  const i = imp.data;
  const processing = i.status === 'PROCESSING';
  const extracting = processing && i.processedChunks < i.chunkCount;
  const total = i.drafts?.total ?? 0;
  const without = i.drafts?.withoutAnswer ?? 0;
  const ready = total - without;
  const totalPages = drafts.data ? Math.max(1, Math.ceil(drafts.data.total / drafts.data.limit)) : 1;


  async function publish() {
    if (!window.confirm(t('admin.review.confirmPublish', { n: ready }))) return;
    await actions.publish.mutateAsync();
  }
  async function discard() {
    if (!window.confirm(t('admin.review.confirmDiscard'))) return;
    await actions.remove.mutateAsync();
    navigate('/admin/import', { replace: true });
  }

  return (
    <>
      <Link to="/admin/import" className="text-sm text-brand-600 hover:underline">
        ← {t('admin.import.title')}
      </Link>
      <PageTitle sub={[i.topic?.name ?? t('admin.import.mixedTopics'), i.pageCount ? t('admin.review.pages', { n: i.pageCount }) : ''].filter(Boolean).join(' · ')}>
        {i.filename} <StatusBadge status={i.status} />
      </PageTitle>

      {processing && (
        <div className="card mb-6" role="status" aria-live="polite">
          <p className="font-medium">{extracting ? t('admin.review.extracting', { done: i.processedChunks, total: i.chunkCount }) : t('admin.review.generating')}</p>
          <div className="mt-3">
            <ProgressBar value={extracting ? i.processedChunks : i.chunkCount} max={i.chunkCount} label={t('admin.review.progress')} />
          </div>
          <p className="mt-2 text-xs text-slate-500">{t('admin.review.keepOpen')}</p>
        </div>
      )}

      {i.status === 'FAILED' && (
        <div role="alert" className="card mb-6 !border-rose-400">
          <p className="font-semibold text-rose-700 dark:text-rose-300">{t('admin.review.failed')}</p>
          <p className="mt-1 text-sm">{i.error}</p>
          <Link to="/admin/import" className="btn-primary mt-4">
            {t('admin.review.tryAgain')}
          </Link>
        </div>
      )}

      {!processing && i.status !== 'FAILED' && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={t('admin.review.found')} value={i.questionsFound} />
            <Stat label={t('admin.review.dup')} value={i.duplicatesSkipped} />
            <Stat label={t('admin.review.ready')} value={ready} tone="ok" />
            <Stat label={t('admin.review.noAnswer')} value={without} tone={without ? 'warn' : undefined} />
          </div>

          {i.error && (
            <div role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              ⚠️ {i.error}
            </div>
          )}
          {total > 0 && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">✨ {t('admin.review.aiWarning')}</p>}

          <div className="mb-6 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => void publish()} disabled={ready === 0 || actions.publish.isPending}>
              {t('admin.review.publish', { n: ready })}
            </button>
            {without > 0 && (
              <button type="button" className="btn-ghost border border-brand-500 text-brand-700 dark:text-brand-100" onClick={() => actions.fill.mutate()} disabled={!ai.data?.enabled || actions.fill.isPending} title={ai.data?.enabled ? undefined : t('admin.form.aiOff')}>
                ✨ {t('admin.review.fill', { n: without })}
              </button>
            )}
            {total > 0 && (
              <button type="button" className="btn-ghost border border-brand-500 text-brand-700 dark:text-brand-100" onClick={() => actions.classify.mutate()} disabled={!ai.data?.enabled || actions.classify.isPending} title={ai.data?.enabled ? t('admin.review.classifyHint') : t('admin.form.aiOff')}>
                ✨ {t('admin.review.classify')}
              </button>
            )}
            <button type="button" className="btn-ghost ml-auto text-rose-600" onClick={() => void discard()} disabled={actions.remove.isPending}>
              {t('admin.review.discard')}
            </button>
          </div>
          {actions.publish.isSuccess && <p role="status" className="mb-4 text-emerald-700 dark:text-emerald-300">✓ {t('admin.review.published', { n: actions.publish.data.published })}</p>}
          {(actions.fill.isError || actions.classify.isError) && <p role="alert" className="mb-4 text-red-600">{t('admin.aiErrors.AI_ERROR')}</p>}
        </>
      )}

      {drafts.isSuccess && drafts.data.items.length === 0 && !processing && i.status !== 'FAILED' && (
        <p className="card text-center text-slate-500">{i.status === 'PUBLISHED' ? t('admin.review.allPublished') : t('admin.review.noDrafts')}</p>
      )}
      <ul className="space-y-3">
        {drafts.data?.items.map((q) => (
          // Kalitga server qiymatlari ham kiradi: AI javob yozgach karta yangi ma'lumot bilan qayta yaratiladi
          // (aks holda forma eski bo'sh javobni ushlab qolib, "Saqlash" AI javobini o'chirib yuborardi)
          <DraftCard key={`${q.id}|${q.text}|${q.answer}|${q.explanation ?? ''}|${q.difficulty}`} q={q} />
        ))}
      </ul>

      {drafts.data && totalPages > 1 && (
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

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'ok' | 'warn' }) {
  const color = tone === 'ok' ? 'text-emerald-600' : tone === 'warn' ? 'text-rose-600' : '';
  return (
    <div className="card !p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
    </div>
  );
}
