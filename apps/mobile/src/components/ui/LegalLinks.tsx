import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { legalUrl, openLegal } from '@/lib/legal-links';
import { TextLink } from './TextLink';

/**
 * "Termos de utilização" · "Política de privacidade" as two ≥ 44 pt links that open the web pages
 * (decisions 188, 189). Nothing at all without `EXPO_PUBLIC_WEB_URL`.
 */
export function LegalLinks() {
  const { t } = useTranslation();
  if (!legalUrl('terms')) return null;
  return (
    <View style={styles.row}>
      <TextLink
        testID="legal-terms"
        label={t('legal.terms')}
        accessibilityHint={t('legal.opensBrowser')}
        onPress={() => void openLegal('terms')}
      />
      <TextLink
        testID="legal-privacy"
        label={t('legal.privacy')}
        accessibilityHint={t('legal.opensBrowser')}
        onPress={() => void openLegal('privacy')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});
