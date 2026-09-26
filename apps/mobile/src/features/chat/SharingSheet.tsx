import { type Conversation } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Switch, Text, View } from 'react-native';
import { ActionSheet, type ActionSheetAction } from '@/components/ui/ActionSheet';
import { TextLink } from '@/components/ui/TextLink';
import { MIN_TOUCH, spacing, useTheme } from '@/theme';
import { useSetSharing } from './queries';

interface Props {
  conversation: Conversation;
  visible: boolean;
  onClose: () => void;
  /** Report / block the counterpart (the host screen opens its own sheets). */
  onReport: () => void;
  onBlock: () => void;
  /** Called with a translated message when a sharing change fails. */
  onError: (text: string) => void;
}

/**
 * Conversation details: my phone/email sharing switches (PLAN §2: contacts only in chat, only
 * when opted in), the counterpart's shared contacts as tel:/mailto: links, report and block.
 */
export function SharingSheet({
  conversation,
  visible,
  onClose,
  onReport,
  onBlock,
  onError,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const sharing = useSetSharing(conversation.id);
  const { phone, email } = conversation.otherContacts;

  const toggle = (field: 'phone' | 'email', value: boolean) =>
    sharing.mutate({ [field]: value }, { onError: () => onError(t('chat.sharingError')) });

  const actions: ActionSheetAction[] = conversation.other
    ? [
        { key: 'report', label: t('chat.report'), icon: 'flag-outline', onPress: onReport },
        {
          key: 'block',
          label: t('chat.block'),
          icon: 'ban-outline',
          destructive: true,
          onPress: onBlock,
        },
      ]
    : [];

  return (
    <ActionSheet
      visible={visible}
      onClose={onClose}
      title={t('chat.sharing')}
      cancelLabel={t('common.close')}
      actions={actions}
    >
      <View style={styles.switchRow}>
        <Text style={[styles.label, { color: colors.text }]}>{t('chat.sharePhone')}</Text>
        <Switch
          value={conversation.mySharing.phone}
          onValueChange={(value) => toggle('phone', value)}
          accessibilityLabel={t('chat.sharePhone')}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={colors.surface}
        />
      </View>
      <View style={styles.switchRow}>
        <Text style={[styles.label, { color: colors.text }]}>{t('chat.shareEmail')}</Text>
        <Switch
          value={conversation.mySharing.email}
          onValueChange={(value) => toggle('email', value)}
          accessibilityLabel={t('chat.shareEmail')}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={colors.surface}
        />
      </View>

      <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">
        {t('chat.contacts')}
      </Text>
      {phone || email ? (
        <>
          {phone ? (
            <TextLink
              label={t('chat.callPhone', { phone })}
              onPress={() => void Linking.openURL(`tel:${phone}`).catch(() => undefined)}
            />
          ) : null}
          {email ? (
            <TextLink
              label={t('chat.writeEmail', { email })}
              onPress={() => void Linking.openURL(`mailto:${email}`).catch(() => undefined)}
            />
          ) : null}
        </>
      ) : (
        <Text style={[styles.muted, { color: colors.muted }]}>{t('chat.noContacts')}</Text>
      )}
    </ActionSheet>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: MIN_TOUCH },
  label: { flex: 1, fontSize: 16 },
  heading: { fontSize: 15, fontWeight: '700', marginTop: spacing.sm },
  muted: { fontSize: 14, lineHeight: 20 },
});
