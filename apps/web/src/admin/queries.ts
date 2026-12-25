import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminImportDto,
  AdminQuestionDto,
  AdminQuestionInput,
  AiStatus,
  AiSuggestion,
  Difficulty,
  Paged,
  QuestionStatus,
} from '@learnarena/shared';
import { api } from '../lib/api';

export const useAiStatus = () =>
  useQuery({ queryKey: ['admin', 'ai'], queryFn: async () => (await api.get<AiStatus>('/admin/ai/status')).data, staleTime: 5 * 60_000 });

export interface AdminQuestionFilters {
  status?: QuestionStatus | '';
  topic?: string;
  q?: string;
  importId?: string;
  page: number;
  limit?: number;
}

export const useAdminQuestions = (f: AdminQuestionFilters) =>
  useQuery({
    queryKey: ['admin', 'questions', f],
    queryFn: async () =>
      (
        await api.get<Paged<AdminQuestionDto>>('/admin/questions', {
          params: { status: f.status || undefined, topic: f.topic || undefined, q: f.q || undefined, importId: f.importId, page: f.page, limit: f.limit ?? 20 },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

export const useAdminQuestion = (id?: string) =>
  useQuery({
    queryKey: ['admin', 'question', id],
    queryFn: async () => (await api.get<{ question: AdminQuestionDto }>(`/admin/questions/${id}`)).data.question,
    enabled: Boolean(id),
    gcTime: 0,
  });

/** Admin savollarni o'zgartirgach, o'quvchi tomonidagi keshlar (mavzular soni, ro'yxatlar) ham yangilansin */
function useInvalidateContent() {
  const qc = useQueryClient();
  // Faqat savollarga bog'liq kalitlar: butun ['admin'] yangilansa AI holati kabi keraksiz so'rovlar ham ketadi.
  // `deleted`: o'chirilgan savolning o'zi qayta so'ralmaydi (404 bo'lardi)
  return ({ deleted = false } = {}) => {
    const admin = ['questions', 'imports', 'import', ...(deleted ? [] : ['question'])].map((k) => ['admin', k]);
    for (const queryKey of [...admin, ['questions'], ['topics'], ['deck'], ['dashboard']]) void qc.invalidateQueries({ queryKey });
  };
}

export function useSaveQuestion() {
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async (v: { id?: string; body: Partial<AdminQuestionInput> }) =>
      v.id
        ? (await api.patch<{ question: AdminQuestionDto }>(`/admin/questions/${v.id}`, v.body)).data.question
        : (await api.post<{ question: AdminQuestionDto }>('/admin/questions', v.body)).data.question,
    onSuccess: () => invalidate(),
  });
}

export function useDeleteQuestion() {
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/admin/questions/${id}`);
    },
    onSuccess: () => invalidate({ deleted: true }),
  });
}

export const suggestAnswer = async (text: string, codeSnippet?: string | null) =>
  (await api.post<AiSuggestion>('/admin/ai/suggest', { text, codeSnippet: codeSnippet || undefined })).data;

// ---------- Importlar ----------
export const useImports = () =>
  useQuery({
    queryKey: ['admin', 'imports'],
    queryFn: async () => (await api.get<{ items: AdminImportDto[] }>('/admin/imports')).data.items,
    refetchInterval: (q) => (q.state.data?.some((i) => i.status === 'PROCESSING') ? 3000 : false),
  });

/** Import jarayonda bo'lsa har 2 soniyada holatni so'raydi (polling), tugagach to'xtaydi. */
export const useImport = (id?: string) =>
  useQuery({
    queryKey: ['admin', 'import', id],
    queryFn: async () => (await api.get<{ import: AdminImportDto }>(`/admin/imports/${id}`)).data.import,
    enabled: Boolean(id),
    refetchInterval: (q) => (q.state.data?.status === 'PROCESSING' ? 2000 : false),
  });

export const uploadImport = async (v: { file: File; topic: string; difficulty: Difficulty | ''; useAi: boolean; generateAnswers: boolean }) => {
  const fd = new FormData();
  if (v.topic) fd.append('topic', v.topic); // bo'sh bo'lsa mavzularni AI o'zi aniqlaydi
  if (v.difficulty) fd.append('difficulty', v.difficulty);
  fd.append('useAi', String(v.useAi));
  fd.append('generateAnswers', String(v.generateAnswers));
  fd.append('file', v.file); // fayl oxirida: multer maydonlarni fayldan oldin o'qiydi
  return (await api.post<{ import: AdminImportDto }>('/admin/imports', fd)).data.import;
};

export function useImportActions(id: string) {
  const qc = useQueryClient();
  const invalidateContent = useInvalidateContent();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin', 'import', id] });
    void qc.invalidateQueries({ queryKey: ['admin', 'imports'] });
    void qc.invalidateQueries({ queryKey: ['admin', 'questions'] });
  };
  return {
    fill: useMutation({ mutationFn: async () => (await api.post(`/admin/imports/${id}/fill-answers`)).data, onSuccess: refresh }),
    classify: useMutation({ mutationFn: async () => (await api.post(`/admin/imports/${id}/classify`)).data, onSuccess: refresh }),
    publish: useMutation({
      mutationFn: async () => (await api.post<{ published: number }>(`/admin/imports/${id}/publish`, {})).data,
      onSuccess: () => invalidateContent(), // import va qoralamalar ham shu ichida
    }),
    remove: useMutation({
      mutationFn: async () => {
        await api.delete(`/admin/imports/${id}`);
      },
      // O'chirilgan importning o'zini qayta so'ramaymiz (404). Ro'yxatlar keyingi ochilishda yangilanadi
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: ['admin', 'imports'] });
        void qc.invalidateQueries({ queryKey: ['admin', 'questions'], refetchType: 'none' });
      },
    }),
  };
}
