import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DashboardDto,
  Difficulty,
  FlashcardDeck,
  Paged,
  PracticeAnswerResult,
  PracticeQuestionDto,
  QuestionDto,
  ReviewResult,
  TopicDto,
} from '@learnarena/shared';
import { api } from '../../lib/api';

export const useTopics = () =>
  useQuery({
    queryKey: ['topics'],
    queryFn: async () => (await api.get<{ items: TopicDto[] }>('/topics')).data.items,
    staleTime: 5 * 60_000, // mavzular kam o'zgaradi
  });

export interface QuestionFilters {
  topic?: string;
  difficulty?: Difficulty | '';
  q?: string;
  tags?: string[];
  page: number;
}

export const useQuestions = (f: QuestionFilters) =>
  useQuery({
    queryKey: ['questions', f],
    queryFn: async () =>
      (
        await api.get<Paged<QuestionDto>>('/questions', {
          params: { topic: f.topic, difficulty: f.difficulty || undefined, q: f.q || undefined, tags: f.tags?.join(',') || undefined, page: f.page, limit: 10 },
        })
      ).data,
    placeholderData: keepPreviousData, // sahifa almashganda ro'yxat "yo'qolib qolmaydi"
  });

export interface DeckFilters {
  topic?: string;
  difficulty?: Difficulty | '';
  /** Bir mashg'ulotdagi kartalar soni (server 100 gacha ruxsat beradi) */
  limit: number;
}

/**
 * Flashcard to'plami har safar yangidan olinadi (keshlanmaydi): takrorlash muddatlari doim dolzarb bo'lsin.
 * `run`: mashg'ulot raqami. 0 bo'lsa so'rov yuborilmaydi (foydalanuvchi hali sozlamalarni tanlayapti);
 * har "Boshlash"/"Yana" da oshadi, shunda eski to'plam ekranda qolib ketmaydi.
 */
export const useDeck = (f: DeckFilters, run: number) =>
  useQuery({
    queryKey: ['deck', f, run],
    queryFn: async () =>
      (
        await api.get<FlashcardDeck>('/flashcards/due', {
          params: { topic: f.topic || undefined, difficulty: f.difficulty || undefined, limit: f.limit },
        })
      ).data,
    enabled: run > 0,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

export function useReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { questionId: string; knew: boolean }) =>
      (await api.post<ReviewResult>(`/flashcards/${v.questionId}/review`, { knew: v.knew })).data,
    // Dashboard'dagi "takrorlash kerak" soni yangilansin
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
}

export const useDashboard = () =>
  useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await api.get<DashboardDto>('/progress/dashboard')).data,
    staleTime: 10_000,
  });

export const startPractice = async (v: { topic?: string; difficulty?: Difficulty | ''; count: number }) =>
  (
    await api.post<{ questions: PracticeQuestionDto[] }>('/practice/sessions', {
      topic: v.topic || undefined,
      difficulty: v.difficulty || undefined,
      count: v.count,
    })
  ).data.questions;

export function useAnswer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { questionId: string; choiceIndex: number; timeMs: number }) =>
      (await api.post<PracticeAnswerResult>('/practice/answer', v)).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });
}
