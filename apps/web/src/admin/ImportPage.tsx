import { useRef, useState, type FormEvent } from 'react';
import axios from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { AdminImportDto, Difficulty } from '@learnarena/shared';
import { DifficultySelect, PageTitle, Spinner } from '../features/learn/ui';
import { useTopics } from '../features/learn/queries';
import { uploadImport, useAiStatus, useImports } from './queries';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = /\.(pdf|docx|txt|md)$/i;

export const statusStyle: Record<string, string> = {
  PROCESSING: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
  REVIEW: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  PUBLISHED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  FAILED: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  UPLOADED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EXTRACTING: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyle[status] ?? statusStyle.UPLOADED}`}>{t(`admin.importStatus.${status}`)}</span>;
}

/** /admin/import: PDF, DOCX yoki TXT yuklash. Savollar ajratiladi, javobsizlariga (ixtiyoriy) AI javob yozadi. */
export default function ImportPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const topics = useTopics();
  const ai = useAiStatus();
  const imports = useImports();
  const fileRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [topic, setTopic] = useState(params.get('topic') ?? '');
  const [difficulty, setDifficulty] = useState<Difficulty | ''>('');
  const [useAi, setUseAi] = useState(true);
  const [generateAnswers, setGenerateAnswers] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const aiOn = ai.data?.enabled ?? false;
  // AI sozlanmagan bo'lsa tanlovlar o'chiq va "false" yuboriladi
  const effUseAi = aiOn && useAi;
  const effGenerate = aiOn && generateAnswers;

  function pick(f: File | null) {
    setError('');
    if (f && !ALLOWED.test(f.name)) {
      setFile(null);
      setError(/\.doc$/i.test(f.name) ? t('admin.import.oldDoc') : t('admin.import.badType'));
      return;
    }
    if (f && f.size > MAX_BYTES) {
      setFile(null);
      setError(t('admin.import.tooBig'));
      return;
    }
    setFile(f);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return setError(t('admin.import.noFile'));
    // AI yoqilgan bo'lsa mavzu tanlanmaydi: har savolni AI o'zi mos mavzuga joylaydi
    if (!aiOn && !topic) return setError(t('admin.form.topicRequired'));
    setBusy(true);
    setError('');
    try {
      const imp = await uploadImport({ file, topic: aiOn ? '' : topic, difficulty, useAi: effUseAi, generateAnswers: effGenerate });
      navigate(`/admin/imports/${imp.id}`);
    } catch (err) {
      const msg = axios.isAxiosError(err) ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message : undefined;
      setError(msg ?? (axios.isAxiosError(err) && !err.response ? t('auth.errors.NETWORK') : t('auth.errors.UNKNOWN')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle sub={t('admin.import.sub')}>{t('admin.import.title')}</PageTitle>

      <form onSubmit={submit} noValidate className="card max-w-2xl space-y-5">
        {/* Fayl tanlash: bosish yoki sudrab tashlash */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0] ?? null);
          }}
          className="rounded-xl border-2 border-dashed border-slate-300 p-6 text-center dark:border-slate-700"
        >
          <p className="text-3xl" aria-hidden="true">
            📄
          </p>
          <p className="mt-2 font-medium">{file ? file.name : t('admin.import.drop')}</p>
          {file && <p className="text-sm text-slate-500">{(file.size / 1024).toFixed(0)} KB</p>}
          <label htmlFor="import-file" className="btn-ghost mt-3 cursor-pointer border border-slate-300 dark:border-slate-700">
            {t('admin.import.choose')}
          </label>
          <input id="import-file" ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
          <p className="mt-3 text-xs text-slate-500">{t('admin.import.formats')}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {aiOn ? (
            <div>
              <p className="mb-1 text-sm font-medium">{t('admin.import.topicLabel')}</p>
              <p className="rounded-lg bg-brand-50 p-3 text-sm text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">✨ {t('admin.import.autoTopic')}</p>
            </div>
          ) : (
            <div>
              <label htmlFor="i-topic" className="mb-1 block text-sm font-medium">
                {t('admin.import.topic')}
              </label>
              <select id="i-topic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)}>
                <option value="">{t('admin.form.chooseTopic')}</option>
                {topics.data?.map((x) => (
                  <option key={x.id} value={x.slug}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="i-diff" className="mb-1 block text-sm font-medium">
              {t('learn.difficulty')}
            </label>
            <DifficultySelect id="i-diff" value={difficulty} onChange={setDifficulty} />
            <p className="mt-1 text-xs text-slate-500">{t('admin.import.diffHint')}</p>
          </div>
        </div>

        <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
          <legend className="px-1 text-sm font-medium">✨ {t('admin.import.aiTitle')}</legend>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={effUseAi} disabled={!aiOn} onChange={(e) => setUseAi(e.target.checked)} />
            <span>
              {t('admin.import.useAi')}
              <span className="block text-xs text-slate-500">{t('admin.import.useAiHint')}</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={effGenerate} disabled={!aiOn} onChange={(e) => setGenerateAnswers(e.target.checked)} />
            <span>
              {t('admin.import.generate')}
              <span className="block text-xs text-slate-500">{t('admin.import.generateHint')}</span>
            </span>
          </label>
          {ai.isSuccess && !aiOn && (
            <p className="rounded bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{t('admin.import.aiOff')}</p>
          )}
          {aiOn && <p className="text-xs text-slate-500">{t('admin.import.model', { model: ai.data?.model })}</p>}
        </fieldset>

        <div role="alert" className="min-h-[1.25rem] text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
          {busy ? t('admin.import.uploading') : t('admin.import.start')}
        </button>
      </form>

      <h2 className="mb-3 mt-10 text-lg font-semibold">{t('admin.import.recent')}</h2>
      {imports.isPending && <Spinner />}
      {imports.data?.length === 0 && <p className="text-slate-500">{t('admin.import.none')}</p>}
      <ul className="space-y-2">
        {imports.data?.map((i: AdminImportDto) => (
          <li key={i.id}>
            <Link to={`/admin/imports/${i.id}`} className="card flex flex-wrap items-center justify-between gap-2 !p-4 hover:border-brand-500">
              <span>
                <span className="font-medium">{i.filename}</span>
                <span className="ml-2 text-sm text-slate-500">
                  {i.topic?.name ?? t('admin.import.mixedTopics')} · {t('admin.import.found', { n: i.questionsFound })}
                </span>
              </span>
              <StatusBadge status={i.status} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
