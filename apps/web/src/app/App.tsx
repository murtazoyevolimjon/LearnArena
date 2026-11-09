import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Layout } from '../components/Layout';
import { GuestOnly, PageSpinner, RequireAdmin, RequireAuth } from '../components/guards';
import { AuthPage } from '../features/auth/AuthPage';
import { useAuth } from '../features/auth/AuthContext';

// Admin panel alohida bundle: oddiy foydalanuvchilar uni yuklab olmaydi
const AdminHome = lazy(() => import('../admin/AdminHome'));

function Home() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <div className="card">
      <h1 className="text-2xl font-bold">{t('home.welcome', { name: user?.username })}</h1>
      <p className="mt-2 text-slate-600 dark:text-slate-400">{t('home.role', { role: t(`roles.${user?.role}`) })}</p>
      <p className="mt-4">{t('home.soon')}</p>
    </div>
  );
}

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
          <Route path="/" element={<Home />} />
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
