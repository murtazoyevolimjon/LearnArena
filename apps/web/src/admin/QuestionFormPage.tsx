import { useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { AdminQuestionDto, Difficulty } from '@learnarena/shared';
import { errorCode, fieldErrors } from '../lib/api';
import { DifficultySelect, ErrorBox, PageTitle, Spinner } from '../features/learn/ui';
import { useTopics } from '../features/learn/queries';
import { suggestAnswer, useAdminQuestion, useAiStatus, useDeleteQuestion, useSaveQuestion } from './queries';

interface FormState {
  topic: string;
  text: string;
  codeSnippet: string;
  answer: string;
  explanation: string;
  difficulty: Difficulty | '';
  tags: string;
  useOptions: boolean;
  options: string[];
  correctIndex: number;
}

const empty = (topic = ''): FormState => ({
  topic,
  text: '',
  codeSnippet: '',
  answer: '',
  explanation: '',
  difficulty: 'JUNIOR',
  tags: '',
  useOptions: false,
  options: ['', '', '', ''],
  correctIndex: 0,
});

const fromDto = (q: AdminQuestionDto): FormState => ({
  topic: q.topic.slug,
  text: q.text,
  codeSnippet: q.codeSnippet ?? '',
  answer: q.answer,
  explanation: q.explanation ?? '',
  difficulty: q.difficulty,
  tags: q.tags.join(', '),
  useOptions: Boolean(q.options),
  options: q.options ? [...q.options, '', '', '', ''].slice(0, Math.max(4, q.options.length)) : ['', '', '', ''],
  correctIndex: q.correctIndex ?? 0,
});

const Label = ({ htmlFor, children, hint }: { htmlFor: string; children: React.ReactNode; hint?: string }) => (
  <div className="mb-1">
    <label htmlFor={htmlFor} className="block text-sm font-medium">
      {children}
    </label>
    {hint && <p className="text-xs text-slate-500">{hint}</p>}
  </div>
);

/** /admin/questions/new va /admin/questions/:id/edit: qo'lda savol qo'shish va tahrirlash. Javob ixtiyoriy. */
export default function QuestionFormPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const topics = useTopics();
  const ai = useAiStatus();
  const existing = useAdminQuestion(id);
  const save = useSaveQuestion();
  const del = useDeleteQuestion();

  const [form, setForm] = useState<FormState>(() => empty(params.get('topic') ?? ''));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [aiGenerated, setAiGenerated] = useState(false);

  useEffect(() => {
    if (existing.data) {
      setForm(fromDto(existing.data));
      setAiGenerated(existing.data.aiGenerated);
    }
  }, [existing.data]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const hasAnswer = form.answer.trim().length > 0;

  /** "AI javob yozsin": javob, tushuntirish, teglar va test variantlarini to'ldiradi (bo'sh maydonlarni). */
  async function askAi() {
    if (form.text.trim().length < 8) {
      setErrors({ text: t('admin.form.textFirst') });
      return;
    }
    setAiBusy(true);
    setAiNote('');
    setFormError('');
    try {
      const s = await suggestAnswer(form.text, form.codeSnippet);
      setForm((f) => ({
        ...f,
        answer: f.answer.trim() ? f.answer : s.answer,
        explanation: f.explanation.trim() ? f.explanation : s.explanation,
        tags: f.tags.trim() ? f.tags : s.tags.join(', '),
        ...(s.options && !f.useOptions ? { useOptions: true, options: s.options, correctIndex: s.correctIndex ?? 0 } : {}),
      }));
      setAiGenerated(true);
      setAiNote(t('admin.form.aiDone'));
    } catch (err) {
      setFormError(aiErrorText(t, err));
    } finally {
      setAiBusy(false);
    }
  }

  async function submit(e: FormEvent, publish: boolean) {
    e.preventDefault();
    setFormError('');
    setNotice('');
    setErrors({});
    const local: Record<string, string> = {};
    if (!form.topic) local.topic = t('admin.form.topicRequired');
    if (form.text.trim().length < 8) local.text = t('admin.form.textShort');
    if (publish && !hasAnswer) local.answer = t('admin.form.answerForPublish');
    if (form.useOptions) {
      const filled = form.options.map((o) => o.trim());
      if (filled.some((o) => !o) || filled.length < 2) local.options = t('admin.form.optionsEmpty');
      else if (new Set(filled.map((o) => o.toLowerCase())).size !== filled.length) local.options = t('admin.form.optionsDup');
    }
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }

    const options = form.useOptions ? form.options.map((o) => o.trim()) : null;
    try {
      const saved = await save.mutateAsync({
        id,
        body: {
          topic: form.topic,
          text: form.text.trim(),
          codeSnippet: form.codeSnippet.trim() ? form.codeSnippet : null,
          answer: form.answer.trim(),
          explanation: form.explanation.trim() || null,
          difficulty: (form.difficulty || 'JUNIOR') as Difficulty,
          tags: form.tags.split(',').map((x) => x.trim()).filter(Boolean),
          options,
          correctIndex: options ? form.correctIndex : null,
          status: publish ? 'PUBLISHED' : 'DRAFT',
        },
      });
      if (isEdit) {
        setNotice(t(saved.status === 'PUBLISHED' ? 'admin.form.savedPublished' : 'admin.form.savedDraft'));
      } else {
        // Ketma-ket ko'p savol qo'shish uchun forma tozalanadi, mavzu qoladi
        setForm(empty(form.topic));
        setAiGenerated(false);
        setAiNote('');
        setNotice(t(saved.status === 'PUBLISHED' ? 'admin.form.createdPublished' : 'admin.form.createdDraft'));
      }
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      const code = errorCode(err);
      if (code === 'CONFLICT') setFormError(t('admin.form.duplicate'));
      else if (!Object.keys(fe).length) setFormError(serverMessage(err) ?? t('auth.errors.UNKNOWN'));
      else setFormError(serverMessage(err) ?? '');
    }
  }

  async function remove() {
    if (!id || !window.confirm(t('admin.form.confirmDelete'))) return;
    await del.mutateAsync(id);
    navigate('/admin/questions', { replace: true });
  }

  if (isEdit && existing.isPending) return <Spinner />;
  if (isEdit && existing.isError) return <ErrorBox onRetry={() => void existing.refetch()} />;

  const aiOn = ai.data?.enabled ?? false;

  return (
    <>
      <PageTitle>{t(isEdit ? 'admin.form.editTitle' : 'admin.form.newTitle')}</PageTitle>
      {/* Enter bosilganda faqat qoralama saqlanadi: nashr qilish alohida, ongli tugma */}
      <form noValidate className="card max-w-3xl space-y-5" onSubmit={(e) => void submit(e, false)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="f-topic">{t('practice.topic')}</Label>
            <select id="f-topic" className="input" value={form.topic} onChange={(e) => set('topic', e.target.value)} aria-invalid={errors.topic ? true : undefined}>
              <option value="">{t('admin.form.chooseTopic')}</option>
              {topics.data?.map((x) => (
                <option key={x.id} value={x.slug}>
                  {x.name}
                </option>
              ))}
            </select>
            {errors.topic && <p className="mt-1 text-sm text-red-600">{errors.topic}</p>}
          </div>
          <div>
            <Label htmlFor="f-diff">{t('learn.difficulty')}</Label>
            <DifficultySelect id="f-diff" value={form.difficulty} onChange={(v) => set('difficulty', v)} />
          </div>
        </div>

        <div>
          <Label htmlFor="f-text">{t('admin.form.question')}</Label>
          <textarea id="f-text" rows={3} className="input" value={form.text} onChange={(e) => set('text', e.target.value)} aria-invalid={errors.text ? true : undefined} maxLength={2000} />
          {errors.text && <p className="mt-1 text-sm text-red-600">{errors.text}</p>}
        </div>

        <details className="rounded-lg border border-slate-200 p-3 dark:border-slate-700" open={Boolean(form.codeSnippet)}>
          <summary className="cursor-pointer text-sm font-medium">{t('admin.form.code')}</summary>
          <textarea aria-label={t('admin.form.code')} rows={5} className="input mt-2 font-mono text-sm" value={form.codeSnippet} onChange={(e) => set('codeSnippet', e.target.value)} />
        </details>

        <div>
          <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
            <Label htmlFor="f-answer" hint={t('admin.form.answerHint')}>
              {t('admin.form.answer')}
            </Label>
            <button type="button" className="btn-ghost border border-brand-500 text-brand-700 dark:text-brand-100" onClick={() => void askAi()} disabled={!aiOn || aiBusy} title={aiOn ? undefined : t('admin.form.aiOff')}>
              {aiBusy ? t('auth.loading') : `✨ ${t('admin.form.askAi')}`}
            </button>
          </div>
          <textarea id="f-answer" rows={4} className="input" value={form.answer} onChange={(e) => set('answer', e.target.value)} aria-invalid={errors.answer ? true : undefined} maxLength={5000} />
          {errors.answer && <p className="mt-1 text-sm text-red-600">{errors.answer}</p>}
          {!aiOn && ai.isSuccess && <p className="mt-1 text-xs text-slate-500">{t('admin.form.aiOff')}</p>}
          <div role="status" aria-live="polite">
            {aiNote && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">⚠️ {aiNote}</p>}
            {aiGenerated && !aiNote && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">⚠️ {t('admin.badge.ai')}</p>}
          </div>
        </div>

        <div>
          <Label htmlFor="f-expl">{t('admin.form.explanation')}</Label>
          <textarea id="f-expl" rows={2} className="input" value={form.explanation} onChange={(e) => set('explanation', e.target.value)} maxLength={3000} />
        </div>

        <div>
          <Label htmlFor="f-tags" hint={t('admin.form.tagsHint')}>
            {t('admin.form.tags')}
          </Label>
          <input id="f-tags" className="input" value={form.tags} onChange={(e) => set('tags', e.target.value)} />
        </div>

        <fieldset className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <legend className="px-1 text-sm font-medium">{t('admin.form.options')}</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.useOptions} onChange={(e) => set('useOptions', e.target.checked)} />
            {t('admin.form.useOptions')}
          </label>
          {form.useOptions && (
            <div className="mt-3 space-y-2">
              {form.options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input type="radio" name="correct" checked={form.correctIndex === i} onChange={() => set('correctIndex', i)} aria-label={`${t('admin.form.correct')} ${String.fromCharCode(65 + i)}`} />
                  <span className="w-5 text-sm text-slate-500" aria-hidden="true">
                    {String.fromCharCode(65 + i)}
                  </span>
                  <input className="input" value={o} aria-label={`${t('admin.form.option')} ${String.fromCharCode(65 + i)}`} onChange={(e) => set('options', form.options.map((x, j) => (j === i ? e.target.value : x)))} maxLength={300} />
                </div>
              ))}
              <p className="text-xs text-slate-500">{t('admin.form.optionsHint')}</p>
              {errors.options && <p className="text-sm text-red-600">{errors.options}</p>}
            </div>
          )}
        </fieldset>

        <div role="alert" className="min-h-[1.25rem] text-sm text-red-600 dark:text-red-400">
          {formError}
        </div>
        <div role="status" className="text-sm text-emerald-700 dark:text-emerald-300">
          {notice && (
            <>
              ✓ {notice}{' '}
              <Link to="/admin/questions" className="underline">
                {t('admin.form.toList')}
              </Link>
            </>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" disabled={save.isPending || !hasAnswer} onClick={(e) => void submit(e, true)} title={hasAnswer ? undefined : t('admin.form.answerForPublish')}>
            {t('admin.form.publish')}
          </button>
          <button type="button" className="btn-ghost border border-slate-300 dark:border-slate-700" disabled={save.isPending} onClick={(e) => void submit(e, false)}>
            {t('admin.form.saveDraft')}
          </button>
          {isEdit && (
            <button type="button" className="btn-ghost ml-auto text-rose-600" onClick={() => void remove()} disabled={del.isPending}>
              {t('admin.form.delete')}
            </button>
          )}
        </div>
      </form>
    </>
  );
}

function aiErrorText(t: (k: string) => string, err: unknown) {
  const code = errorCode(err);
  const known = ['AI_NOT_CONFIGURED', 'AI_AUTH', 'AI_RATE_LIMITED', 'AI_REFUSED', 'AI_ERROR', 'RATE_LIMITED'];
  return t(`admin.aiErrors.${known.includes(code) ? code : 'AI_ERROR'}`);
}

function serverMessage(err: unknown): string | undefined {
  return axios.isAxiosError(err) ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message : undefined;
}
