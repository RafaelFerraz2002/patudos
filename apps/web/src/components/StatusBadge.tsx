import type { AlertStatus } from '@patudos/shared';
import { t } from '@/lib/i18n';

/** Red "DESAPARECIDO" banner, or green "ENCONTRADO" once the animal is back home. */
export function StatusBadge({ status }: { status: AlertStatus }) {
  const found = status === 'FOUND';
  return (
    <p className={found ? 'banner banner--found' : 'banner'}>
      {found ? t('alerts.status.FOUND').toLocaleUpperCase('pt-PT') : t('poster.missing')}
    </p>
  );
}
