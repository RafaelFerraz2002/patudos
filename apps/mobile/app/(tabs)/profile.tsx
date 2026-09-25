import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';

export default function ProfileScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <StateView
        kind="empty"
        title={t('profile.emptyTitle')}
        body={t('profile.emptyBody')}
        icon="person-circle-outline"
      />
    </Screen>
  );
}
