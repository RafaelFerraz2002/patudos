import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';

export default function MapScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <StateView
        kind="empty"
        title={t('map.emptyTitle')}
        body={t('map.emptyBody')}
        icon="map-outline"
      />
    </Screen>
  );
}
