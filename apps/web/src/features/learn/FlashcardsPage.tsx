import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Difficulty } from '@learnarena/shared';
import { Code, DifficultyBadge, DifficultySelect, ErrorBox, PageTitle, ProgressBar, Spinner } from './ui';
import { useDeck, useReview, useTopics } from './queries';

const COUNTS = [10, 20, 30, 50, 100];

/** /flashcards: avval sozlash (mavzu, daraja, kartalar soni), so'ng flip-kartalar, "Bildim / Bilmadim" va SM-2 takrorlash */
export function FlashcardsPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const topics = useTopics();

  // Sozlamalar: foydalanuvchi o'zi tanlaydi
  const [topic, setTopic] = useState(params.get('topic') ?? '');
  const [difficulty, setDifficulty] = useState<Difficulty | ''>('');
  const [count, setCount] = useState(20);
  // Mashg'ulot raqami: 0 = hali sozlash bosqichi
  const [run, setRun] = useState(0);
  const [studying, setStudying] = useState(false);

  const deck = useDeck({ topic, difficulty, limit: count }, studying ? run : 0);
  const review = useReview();
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [failed, setFailed] = useState(false);

  const items = studying ? (deck.data?.items ?? []) : [];
  const card = items[index];
  const finished = studying && deck.isSuccess && index >= items.length;

  // Tanlangan mavzu/darajada jami nechta savol borligi (mavzular ro'yxatidagi sonlardan, qo'shimcha so'rovsiz)
  const pool = topics.data
    ?.filter((x) => !topic || x.slug === topic)
    .reduce((sum, x) => sum + (difficulty ? x.counts[difficulty] : x.total), 0);

  // Space: kartani aylantirish (klaviatura bilan ishlash uchun)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !finished && card && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, finished]);

  /** Yangi mashg'ulot: hisoblagichlar tozalanadi va to'plam serverdan yangidan olinadi */
  function start() {
    setIndex(0);
    setKnown(0);
    setFlipped(false);
    setFailed(false);
    setRun((r) => r + 1);
    setStudying(true);
  }

  async function answer(knew: boolean) {
    if (!card || review.isPending) return;
    setFailed(false);
    try {
      await review.mutateAsync({ questionId: card.question.id, knew });
      if (knew) setKnown((k) => k + 1);
      setFlipped(false);
      setIndex((i) => i + 1);
    } catch {
      setFailed(true); // javob saqlanmadi: karta joyida qoladi, qayta urinish mumkin
    }
  }

  const settingsButton = (
    <button type="button" className="btn-ghost border border-slate-300 dark:border-slate-700" onClick={() => setStudying(false)}>
      ⚙ {t('flash.settings')}
    </button>
  );

  if (!studying) {
    return (
      <>
        <PageTitle sub={t('flash.sub')}>{t('flash.title')}</PageTitle>
        <div className="card max-w-lg space-y-4">
          <div>
            <label htmlFor="f-topic" className="mb-1 block text-sm font-medium">
              {t('practice.topic')}
            </label>
            <select id="f-topic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">{t('practice.allTopics')}</option>
              {topics.data?.map((x) => (
                <option key={x.id} value={x.slug}>
                  {x.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-diff" className="mb-1 block text-sm font-medium">
              {t('learn.difficulty')}
            </label>
            <DifficultySelect id="f-diff" value={difficulty} onChange={setDifficulty} />
          </div>
          <div>
            <label htmlFor="f-count" className="mb-1 block text-sm font-medium">
              {t('flash.count')}
            </label>
            <select id="f-count" className="input" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <p role="status" className="min-h-[1.25rem] text-sm text-slate-500">
            {pool !== undefined && (pool > 0 ? t('flash.total', { n: pool }) : t('flash.noneInFilter'))}
          </p>
          <button type="button" className="btn-primary w-full" onClick={start} disabled={pool === 0}>
            {t('flash.start')}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageTitle sub={deck.data && t('flash.counts', { due: deck.data.counts.due, fresh: deck.data.counts.fresh })}>{t('flash.title')}</PageTitle>

      {deck.isPending && <Spinner />}
      {deck.isError && <ErrorBox onRetry={() => void deck.refetch()} />}

      {deck.isSuccess && items.length === 0 && (
        <div className="card text-center">
          <p className="text-lg font-medium">🎉 {t('flash.allDone')}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {settingsButton}
            <Link to="/topics" className="btn-primary">
              {t('flash.toTopics')}
            </Link>
          </div>
        </div>
      )}

      {finished && items.length > 0 && (
        <div className="card text-center">
          <p className="text-xl font-bold">{t('flash.finished')}</p>
          <p className="mt-2 text-slate-600 dark:text-slate-400">{t('flash.summary', { known, total: items.length })}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-primary" onClick={start}>
              {t('flash.more')}
            </button>
            {settingsButton}
            <Link to="/" className="btn-ghost border border-slate-300 dark:border-slate-700">
              {t('nav.home')}
            </Link>
          </div>
        </div>
      )}

      {card && (
        <section aria-label={t('flash.title')}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
            <span>
              {index + 1} / {items.length}
            </span>
            <span className="flex items-center gap-2">
              <DifficultyBadge value={card.question.difficulty} />
              {card.question.topic.name}
              <button type="button" className="ml-2 text-brand-600 hover:underline" onClick={() => setStudying(false)}>
                ⚙ {t('flash.settings')}
              </button>
            </span>
          </div>
          <ProgressBar value={index} max={items.length} label={t('flash.progress')} />

          {/* Flip animatsiyasi: 3D aylanish. prefers-reduced-motion bo'lsa animatsiyasiz almashadi */}
          <div className="mt-4 [perspective:1200px]">
            {/* div (button emas): ichidagi matn ekran o'qigichlarga ochiq qoladi. Sichqoncha bilan bosib aylantiriladi,
                klaviatura uchun pastdagi tugma va Space ishlaydi. */}
            <div
              onClick={() => setFlipped((f) => !f)}
              className={`relative block h-[22rem] w-full cursor-pointer text-left transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none ${
                flipped ? '[transform:rotateY(180deg)]' : ''
              }`}
            >
              <div
                aria-hidden={flipped}
                className="card absolute inset-0 flex flex-col overflow-auto [backface-visibility:hidden]"
              >
                <span className="text-xs font-semibold uppercase tracking-wide text-brand-600">{t('flash.question')}</span>
                <p className="mt-3 text-lg font-medium">{card.question.text}</p>
                {card.question.codeSnippet && <Code>{card.question.codeSnippet}</Code>}
                <span className="mt-auto pt-4 text-sm text-slate-500">{t('flash.tapHint')}</span>
              </div>
              <div
                aria-hidden={!flipped}
                className="card absolute inset-0 flex flex-col overflow-auto border-brand-500 [backface-visibility:hidden] [transform:rotateY(180deg)]"
              >
                <span className="text-xs font-semibold uppercase tracking-wide text-emerald-600">{t('flash.answer')}</span>
                <p className="mt-3 text-lg">{card.question.answer}</p>
                {card.question.explanation && (
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">💡 {card.question.explanation}</p>
                )}
              </div>
            </div>
          </div>

          <div role="alert" className="mt-2 min-h-[1.25rem] text-sm text-red-600 dark:text-red-400">
            {failed && t('flash.saveError')}
          </div>

          {flipped ? (
            <div className="mt-2 grid grid-cols-2 gap-3">
              <button type="button" className="btn border border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950" disabled={review.isPending} onClick={() => void answer(false)}>
                ✗ {t('flash.didntKnow')}
              </button>
              <button type="button" className="btn bg-emerald-600 text-white hover:bg-emerald-700" disabled={review.isPending} onClick={() => void answer(true)}>
                ✓ {t('flash.knew')}
              </button>
            </div>
          ) : (
            <button type="button" className="btn-primary mt-2 w-full" onClick={() => setFlipped(true)}>
              {t('flash.showAnswer')}
            </button>
          )}
        </section>
      )}
    </>
  );
}
