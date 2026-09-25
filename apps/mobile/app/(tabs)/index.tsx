import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { ApiStatus } from '@/components/ApiStatus';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { spacing } from '@/theme';

export default function FeedScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <View style={styles.status}>
        <ApiStatus />
      </View>
      <StateView
        kind="empty"
        title={t('feed.emptyTitle')}
        body={t('feed.emptyBody')}
        icon="images-outline"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ status: { paddingTop: spacing.md } });
