import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Layout } from '../components/Layout';
import { GuestOnly, PageSpinner, RequireAdmin, RequireAuth } from '../components/guards';
import { AuthPage } from '../features/auth/AuthPage';
import { FlashcardsPage } from '../features/learn/FlashcardsPage';
import { HomePage } from '../features/learn/HomePage';
import { PracticePage } from '../features/learn/PracticePage';
import { TopicPage, TopicsPage } from '../features/learn/TopicsPages';

// Admin panel alohida bundle: oddiy foydalanuvchilar uni yuklab olmaydi
const AdminHome = lazy(() => import('../admin/AdminHome'));

function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-bold">{t('common.notFound')}</h1>
      <Link to="/" className="btn-primary mt-6">
        {t('common.backHome')}
      </Link>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route element={<GuestOnly />}>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/topics" element={<TopicsPage />} />
          <Route path="/topics/:slug" element={<TopicPage />} />
          <Route path="/flashcards" element={<FlashcardsPage />} />
          <Route path="/practice" element={<PracticePage />} />
          <Route element={<RequireAdmin />}>
            <Route
              path="/admin/*"
              element={
                <Suspense fallback={<PageSpinner />}>
                  <AdminHome />
                </Suspense>
              }
            />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
