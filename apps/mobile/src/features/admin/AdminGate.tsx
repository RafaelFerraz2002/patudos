import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { StateView } from '@/components/ui/StateView';

/**
 * Admin-only screens: loading while the session resolves, "no access" for everyone else (the
 * API answers 403 anyway), the children for an ADMIN. Children get my user id.
 */
export function AdminGate({ children }: { children: (meId: string) => ReactNode }) {
  const { t } = useTranslation();
  const status = useSession((s) => s.status);
  const sessionUser = useSession((s) => s.user);
  const me = useMe();
  const user = me.data ?? sessionUser;

  if (status === 'loading' || (status === 'signedIn' && !user && me.isPending)) {
    return <StateView kind="loading" title={t('common.loading')} />;
  }
  if (user?.role !== 'ADMIN') {
    return (
      <StateView
        kind="error"
        icon="lock-closed-outline"
        title={t('moderation.admin.forbiddenTitle')}
        body={t('moderation.admin.forbiddenBody')}
      />
    );
  }
  return <>{children(user.id)}</>;
}
