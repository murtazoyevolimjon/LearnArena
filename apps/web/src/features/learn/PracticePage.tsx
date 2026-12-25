import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Difficulty, PracticeAnswerResult, PracticeQuestionDto } from '@learnarena/shared';
import { Code, DifficultyBadge, DifficultySelect, PageTitle, ProgressBar } from './ui';
import { startPractice, useAnswer, useTopics } from './queries';

type Phase = 'setup' | 'quiz' | 'result';

/** /practice: test rejimi. Har javobdan keyin darhol to'g'ri/noto'g'ri va tushuntirish ko'rsatiladi. */
export function PracticePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const topics = useTopics();
  const answerMut = useAnswer();

  const [phase, setPhase] = useState<Phase>('setup');
  const [topic, setTopic] = useState(params.get('topic') ?? '');
  const [difficulty, setDifficulty] = useState<Difficulty | ''>('');
  const [count, setCount] = useState(10);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [questions, setQuestions] = useState<PracticeQuestionDto[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<PracticeAnswerResult | null>(null);
  const [score, setScore] = useState(0);
  const shownAt = useRef(0); // savol ko'rsatilgan payt (javob tezligini o'lchash uchun)

  async function start() {
    setLoading(true);
    setError('');
    try {
      const qs = await startPractice({ topic, difficulty, count });
      setQuestions(qs);
      setIndex(0);
      setScore(0);
      setPicked(null);
      setFeedback(null);
      shownAt.current = Date.now();
      setPhase(qs.length ? 'quiz' : 'setup');
      if (!qs.length) setError(t('practice.noQuestions'));
    } catch {
      setError(t('practice.noQuestions'));
    } finally {
      setLoading(false);
    }
  }

  async function choose(i: number) {
    const q = questions[index];
    if (!q || picked !== null) return; // javob berilgach o'zgartirib bo'lmaydi
    setPicked(i);
    try {
      const res = await answerMut.mutateAsync({ questionId: q.id, choiceIndex: i, timeMs: Date.now() - shownAt.current });
      setFeedback(res);
      if (res.correct) setScore((s) => s + 1);
    } catch {
      setPicked(null); // saqlanmadi: qayta tanlash mumkin
      setError(t('practice.answerError'));
    }
  }

  function next() {
    if (index + 1 >= questions.length) {
      setPhase('result');
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
    setFeedback(null);
    setError('');
    shownAt.current = Date.now();
  }

  if (phase === 'setup') {
    return (
      <>
        <PageTitle sub={t('practice.sub')}>{t('practice.title')}</PageTitle>
        <div className="card max-w-lg space-y-4">
          <div>
            <label htmlFor="p-topic" className="mb-1 block text-sm font-medium">
              {t('practice.topic')}
            </label>
            <select id="p-topic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">{t('practice.allTopics')}</option>
              {topics.data?.map((x) => (
                <option key={x.id} value={x.slug}>
                  {x.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="p-diff" className="mb-1 block text-sm font-medium">
              {t('learn.difficulty')}
            </label>
            <DifficultySelect id="p-diff" value={difficulty} onChange={setDifficulty} />
          </div>
          <div>
            <label htmlFor="p-count" className="mb-1 block text-sm font-medium">
              {t('practice.count')}
            </label>
            <select id="p-count" className="input" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[5, 10, 15, 20].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div role="alert" className="min-h-[1.25rem] text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
          <button type="button" className="btn-primary w-full" onClick={() => void start()} disabled={loading}>
            {loading ? t('auth.loading') : t('practice.start')}
          </button>
        </div>
      </>
    );
  }

  if (phase === 'result') {
    const pct = Math.round((score / questions.length) * 100);
    return (
      <div className="card mx-auto max-w-lg text-center">
        <p className="text-4xl" aria-hidden="true">
          {pct >= 80 ? '🏆' : pct >= 50 ? '👍' : '📚'}
        </p>
        <h1 className="mt-2 text-2xl font-bold">{t('practice.result')}</h1>
        <p className="mt-2 text-3xl font-bold text-brand-600">
          {score} / {questions.length}
        </p>
        <p className="text-slate-500">{pct}%</p>
        <div className="mt-6 flex justify-center gap-2">
          <button type="button" className="btn-primary" onClick={() => setPhase('setup')}>
            {t('practice.again')}
          </button>
          <Link to="/" className="btn-ghost border border-slate-300 dark:border-slate-700">
            {t('nav.home')}
          </Link>
        </div>
      </div>
    );
  }

  const q = questions[index]!;
  return (
    <section aria-label={t('practice.title')}>
      <div className="mb-3 flex items-center justify-between text-sm text-slate-500">
        <span>
          {t('practice.question')} {index + 1} / {questions.length}
        </span>
        <span className="flex items-center gap-2">
          <DifficultyBadge value={q.difficulty} />
          {q.topic.name}
        </span>
      </div>
      <ProgressBar value={index + (feedback ? 1 : 0)} max={questions.length} label={t('flash.progress')} />

      <div className="card mt-4">
        <h1 className="text-lg font-medium">{q.text}</h1>
        {q.codeSnippet && <Code>{q.codeSnippet}</Code>}

        <ul className="mt-4 space-y-2">
          {q.options.map((opt, i) => {
            const isCorrect = feedback && i === feedback.correctIndex;
            const isWrongPick = feedback && picked === i && !feedback.correct;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => void choose(i)}
                  disabled={picked !== null}
                  className={`flex min-h-[48px] w-full items-center gap-3 rounded-lg border px-4 py-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 ${
                    isCorrect
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950'
                      : isWrongPick
                        ? 'border-rose-500 bg-rose-50 dark:bg-rose-950'
                        : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-200 text-sm font-semibold dark:bg-slate-700" aria-hidden="true">
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="flex-1">{opt}</span>
                  {/* Rangga qo'shimcha belgi: rang ajrata olmaydigan foydalanuvchilar uchun */}
                  {isCorrect && <span aria-label={t('practice.correct')}>✓</span>}
                  {isWrongPick && <span aria-label={t('practice.wrong')}>✗</span>}
                </button>
              </li>
            );
          })}
        </ul>

        <div role="status" aria-live="polite" className="mt-4">
          {feedback && (
            <div className={`rounded-lg p-4 ${feedback.correct ? 'bg-emerald-50 dark:bg-emerald-950' : 'bg-rose-50 dark:bg-rose-950'}`}>
              <p className="font-semibold">{feedback.correct ? `✓ ${t('practice.correct')}` : `✗ ${t('practice.wrong')}`}</p>
              <p className="mt-2 text-sm">{feedback.answer}</p>
              {feedback.explanation && <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">💡 {feedback.explanation}</p>}
            </div>
          )}
          {!feedback && picked !== null && <p className="text-sm text-slate-500">{t('auth.loading')}</p>}
        </div>
        <div role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </div>

        {feedback && (
          <button type="button" className="btn-primary mt-4 w-full" onClick={next} autoFocus>
            {index + 1 >= questions.length ? t('practice.finish') : t('practice.next')}
          </button>
        )}
      </div>
    </section>
  );
}
