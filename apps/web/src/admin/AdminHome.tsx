import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';

/** (c) bosqichida analitika va kontent boshqaruviga aylanadi. Hozir faqat serverdagi admin himoyasini tekshiradi. */
export default function AdminHome() {
  const { t } = useTranslation();
  const ping = useQuery({ queryKey: ['admin', 'ping'], queryFn: async () => (await api.get('/admin/ping')).data });
  return (
    <div className="card">
      <h1 className="text-2xl font-bold">{t('admin.title')}</h1>
      {ping.isSuccess && <p className="mt-2 text-emerald-600">{t('admin.roleOk')}</p>}
      {ping.isError && <p className="mt-2 text-red-600" role="alert">{t('common.forbidden')}</p>}
      <p className="mt-4">{t('admin.soon')}</p>
    </div>
  );
}
