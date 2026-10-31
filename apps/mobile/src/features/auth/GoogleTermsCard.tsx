import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { LegalLinks } from '@/components/ui/LegalLinks';
import { radius, spacing, useTheme } from '@/theme';

interface Props {
  /** The Google account's email, from the phone's own sign-in result. */
  email: string;
  /** The public name the new account will get (from the Google name, decision 267). */
  displayName: string;
  creating: boolean;
  onCreate: () => void;
  onCancel: () => void;
}

/**
 * New account from "Continuar com o Google" on the login screen (decision 249): the same terms
 * note as the register form, then "Criar conta" sends the accepted version (decision 186).
 */
export function GoogleTermsCard({ email, displayName, creating, onCreate, onCancel }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      testID="google-terms-card"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('auth.google.newAccountTitle')}
      </Text>
      <Text style={[styles.body, { color: colors.text }]}>
        {t('auth.google.newAccountBody', { email })}
      </Text>
      <Text testID="google-new-account-name" style={[styles.body, { color: colors.text }]}>
        {t('auth.google.newAccountName', { name: displayName })}
      </Text>
      <View style={styles.legal}>
        <Text style={[styles.terms, { color: colors.muted }]}>{t('auth.register.termsNote')}</Text>
        <LegalLinks />
      </View>
      <Button
        testID="google-create-account"
        label={t('auth.google.create')}
        onPress={onCreate}
        loading={creating}
      />
      <Button
        testID="google-cancel"
        label={t('auth.google.cancel')}
        variant="secondary"
        disabled={creating}
        onPress={onCancel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.md },
  title: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22 },
  legal: { gap: spacing.xs },
  terms: { fontSize: 13, lineHeight: 18 },
});
