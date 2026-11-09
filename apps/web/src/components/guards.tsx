import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Role } from '@learnarena/shared';
import { useAuth } from '../features/auth/AuthContext';

export function PageSpinner() {
  const { t } = useTranslation();
  return (
    <div role="status" className="grid min-h-screen place-items-center text-slate-500">
      {t('common.loadingPage')}
    </div>
  );
}

/** Kirmagan foydalanuvchini /login ga yo'naltiradi (qaytish manzili saqlanadi). */
export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/**
 * Faqat admin uchun. Bu faqat qulaylik: haqiqiy himoya serverda (requireRole),
 * brauzerdagi tekshiruvni aylanib o'tish mumkin.
 */
export function RequireAdmin() {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (user?.role !== Role.ADMIN) {
    return (
      <div className="p-8 text-center" role="alert">
        {t('common.forbidden')}
      </div>
    );
  }
  return <Outlet />;
}

/** Kirgan foydalanuvchi /login yoki /register ni ko'rmasligi uchun. */
export function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <PageSpinner />;
  if (user) return <Navigate to="/" replace />;
  return <Outlet />;
}
