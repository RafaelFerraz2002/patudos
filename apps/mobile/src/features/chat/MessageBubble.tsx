import { type Message } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { radius, spacing, useTheme } from '@/theme';

interface Props {
  message: Message;
  mine: boolean;
  /** Counterpart name for screen readers (or "Utilizador eliminado"). */
  senderName: string;
  /** Optimistic copy not yet confirmed by the API. */
  pending?: boolean;
}

export function formatClock(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

/** One chat message: mine on the right in the brand colour, theirs on the left. */
export function MessageBubble({ message, mine, senderName, pending }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const time = formatClock(message.createdAt, i18n.language);
  const label = mine
    ? t('chat.messageMine', { time, body: message.body })
    : t('chat.messageOther', { name: senderName, time, body: message.body });
  const fg = mine ? colors.onPrimary : colors.text;

  return (
    <View style={[styles.row, mine ? styles.mine : styles.theirs]}>
      <View
        accessible
        accessibilityLabel={label}
        style={[
          styles.bubble,
          mine
            ? { backgroundColor: colors.primary, borderColor: colors.primary }
            : { backgroundColor: colors.surface, borderColor: colors.border },
          pending ? styles.pending : null,
        ]}
      >
        <Text style={[styles.body, { color: fg }]}>{message.body}</Text>
        <Text style={[styles.time, { color: fg }]}>{pending ? t('chat.sending') : time}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.md, paddingVertical: 3, flexDirection: 'row' },
  mine: { justifyContent: 'flex-end' },
  theirs: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '82%',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    gap: 2,
  },
  pending: { opacity: 0.7 },
  body: { fontSize: 16, lineHeight: 22 },
  time: { fontSize: 12, alignSelf: 'flex-end', opacity: 0.85 },
});
