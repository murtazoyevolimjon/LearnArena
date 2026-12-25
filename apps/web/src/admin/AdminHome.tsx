import { lazy, Suspense } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { PageSpinner } from '../components/guards';
import { PageTitle } from '../features/learn/ui';

// Admin ichidagi sahifalar ham alohida bo'laklarga bo'linadi
const QuestionFormPage = lazy(() => import('./QuestionFormPage'));
const ImportPage = lazy(() => import('./ImportPage'));
const ImportReviewPage = lazy(() => import('./ImportReviewPage'));
const AdminQuestionsPage = lazy(() => import('./AdminQuestionsPage'));

const tab = ({ isActive }: { isActive: boolean }) =>
  `btn-ghost border ${isActive ? 'border-brand-500 !bg-brand-50 !text-brand-700 dark:!bg-brand-700/20 dark:!text-brand-100' : 'border-transparent'}`;

/** (c) bosqichida analitika bilan to'ladi. Hozir serverdagi admin himoyasini tekshiradi. */
function Overview() {
  const { t } = useTranslation();
  const ping = useQuery({ queryKey: ['admin', 'ping'], queryFn: async () => (await api.get('/admin/ping')).data });
  return (
    <div className="card">
      <PageTitle>{t('admin.title')}</PageTitle>
      {ping.isSuccess && <p className="text-emerald-600">{t('admin.roleOk')}</p>}
      {ping.isError && (
        <p className="text-red-600" role="alert">
          {t('common.forbidden')}
        </p>
      )}
      <p className="mt-4">{t('admin.soon')}</p>
    </div>
  );
}

export default function AdminHome() {
  const { t } = useTranslation();
  return (
    <>
      <nav className="mb-6 flex flex-wrap gap-1" aria-label={t('admin.title')}>
        <NavLink to="/admin" end className={tab}>
          {t('admin.nav.overview')}
        </NavLink>
        <NavLink to="/admin/questions" end className={tab}>
          {t('admin.nav.questions')}
        </NavLink>
        <NavLink to="/admin/questions/new" className={tab}>
          ➕ {t('admin.addQuestion')}
        </NavLink>
        <NavLink to="/admin/import" className={tab}>
          📄 {t('admin.uploadFile')}
        </NavLink>
      </nav>
      <Suspense fallback={<PageSpinner />}>
        <Routes>
          <Route index element={<Overview />} />
          <Route path="questions" element={<AdminQuestionsPage />} />
          <Route path="questions/new" element={<QuestionFormPage />} />
          <Route path="questions/:id/edit" element={<QuestionFormPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="imports/:id" element={<ImportReviewPage />} />
        </Routes>
      </Suspense>
    </>
  );
}
