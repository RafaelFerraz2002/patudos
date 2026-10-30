import { Ionicons } from '@expo/vector-icons';
import { type Report } from '@patudos/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { relativeTime } from './relative-time';
import {
  availableActions,
  isDestructive,
  type ReportAction,
  resolutionLabel,
} from './report-actions';

interface Props {
  report: Report;
  expanded: boolean;
  onToggle: () => void;
  /** Resolves the report; resolves the promise when the server answered (success or error). */
  onResolve: (action: ReportAction, note: string | undefined) => Promise<void>;
  resolving: boolean;
  /** Translated error for the last failed action on this card, if any. */
  error: string | null;
}

/** One report row: collapsed summary, expanded details + resolution actions with confirm step. */
export function ReportCard({ report, expanded, onToggle, onResolve, resolving, error }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [pending, setPending] = useState<ReportAction | null>(null);
  const [note, setNote] = useState('');

  const when = relativeTime(report.createdAt);
  const actions = availableActions(report);
  const resolution = resolutionLabel(report);
  const excerpt = report.target?.excerpt.trim() || '';

  const confirm = async () => {
    if (!pending) return;
    const trimmed = note.trim();
    await onResolve(pending, trimmed ? trimmed : undefined);
    setPending(null);
    setNote('');
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${t(`moderation.reasons.${report.reason}`)}. ${t(
          `moderation.targetTypes.${report.targetType}`,
        )}. ${t('moderation.admin.reporter', { name: report.reporter.displayName })}`}
        accessibilityHint={t(
          expanded ? 'moderation.admin.collapseHint' : 'moderation.admin.expandHint',
        )}
        onPress={onToggle}
        style={({ pressed }) => [styles.summary, { opacity: pressed ? 0.8 : 1 }]}
      >
        <View style={styles.summaryText}>
          <View style={styles.titleRow}>
            <Text style={[styles.reason, { color: colors.text }]} numberOfLines={1}>
              {t(`moderation.reasons.${report.reason}`)}
            </Text>
            <View style={[styles.typeBadge, { borderColor: colors.border }]}>
              <Text style={[styles.typeBadgeText, { color: colors.muted }]}>
                {t(`moderation.targetTypes.${report.targetType}`)}
              </Text>
            </View>
          </View>
          {report.target ? (
            excerpt ? (
              <Text
                style={[styles.excerpt, { color: colors.text }]}
                numberOfLines={expanded ? 0 : 2}
              >
                {excerpt}
              </Text>
            ) : null
          ) : (
            <Text style={[styles.meta, { color: colors.danger }]}>
              {t('moderation.admin.targetDeleted')}
            </Text>
          )}
          <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
            {t('moderation.admin.reporter', { name: report.reporter.displayName })} ·{' '}
            {t(when.key, { count: when.count })}
          </Text>
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={colors.muted}
          accessibilityElementsHidden
        />
      </Pressable>

      {expanded ? (
        <View style={[styles.details, { borderTopColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.muted }]}>
            {t('moderation.admin.details')}
          </Text>
          <Text style={[styles.body, { color: colors.text }]}>
            {report.details?.trim() ? report.details : t('moderation.admin.noDetails')}
          </Text>

          {report.target?.user ? (
            <Text style={[styles.body, { color: colors.text }]}>
              {t('moderation.admin.targetUser', { name: report.target.user.displayName })}
            </Text>
          ) : null}
          {report.target?.hidden ? (
            <View style={styles.flagRow}>
              <Ionicons
                name="eye-off-outline"
                size={16}
                color={colors.muted}
                accessibilityElementsHidden
              />
              <Text style={[styles.meta, { color: colors.muted }]}>
                {t('moderation.admin.targetHidden')}
              </Text>
            </View>
          ) : null}

          {resolution ? (
            <View style={styles.flagRow}>
              <Ionicons
                name={report.status === 'ACTIONED' ? 'checkmark-circle' : 'close-circle'}
                size={18}
                color={report.status === 'ACTIONED' ? colors.success : colors.muted}
                accessibilityElementsHidden
              />
              <Text style={[styles.body, { color: colors.text }]}>
                {t(resolution.statusKey)}
                {resolution.note
                  ? ` · ${t('moderation.admin.resolution')}: ${resolution.note}`
                  : ''}
              </Text>
            </View>
          ) : null}

          {error ? <Notice kind="error" text={error} /> : null}

          {pending ? (
            <View
              style={[
                styles.confirm,
                { borderColor: isDestructive(pending) ? colors.danger : colors.border },
              ]}
              accessibilityRole="alert"
            >
              <Text style={[styles.confirmTitle, { color: colors.text }]}>
                {t(`moderation.admin.confirmTitle.${pending}`, {
                  name: report.target?.user?.displayName ?? '',
                })}
              </Text>
              <Text style={[styles.body, { color: colors.muted }]}>
                {t(`moderation.admin.confirmBody.${pending}`)}
              </Text>
              <Text style={[styles.label, { color: colors.text }]}>
                {t('moderation.admin.note')}
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                multiline
                maxLength={500}
                editable={!resolving}
                placeholder={t('moderation.admin.notePlaceholder')}
                placeholderTextColor={colors.muted}
                accessibilityLabel={t('moderation.admin.note')}
                textAlignVertical="top"
                style={[
                  styles.textarea,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.borderStrong,
                    color: colors.text,
                  },
                ]}
              />
              <View style={styles.actionRow}>
                <Button
                  label={t('common.cancel')}
                  variant="secondary"
                  disabled={resolving}
                  onPress={() => {
                    setPending(null);
                    setNote('');
                  }}
                  style={styles.action}
                />
                <Button
                  label={t('moderation.admin.confirm')}
                  onPress={() => void confirm()}
                  loading={resolving}
                  style={
                    isDestructive(pending)
                      ? {
                          ...styles.action,
                          backgroundColor: colors.danger,
                          borderColor: colors.danger,
                        }
                      : styles.action
                  }
                />
              </View>
            </View>
          ) : actions.length > 0 ? (
            <View style={styles.actionRow}>
              {actions.map((action) => (
                <Button
                  key={action}
                  label={t(`moderation.admin.actions.${action}`)}
                  variant="secondary"
                  disabled={resolving}
                  onPress={() => setPending(action)}
                  style={
                    isDestructive(action)
                      ? { ...styles.action, borderColor: colors.danger }
                      : styles.action
                  }
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    minHeight: MIN_TOUCH + 8,
  },
  summaryText: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  reason: { flex: 1, fontSize: 16, fontWeight: '700' },
  typeBadge: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
  typeBadgeText: { fontSize: 12, fontWeight: '600' },
  excerpt: { fontSize: 15, lineHeight: 21 },
  meta: { fontSize: 13 },
  details: {
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    gap: spacing.sm,
  },
  label: { fontSize: 13, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21 },
  flagRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  action: { flexGrow: 1, flexBasis: '45%', paddingHorizontal: spacing.sm },
  confirm: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  confirmTitle: { fontSize: 17, fontWeight: '700' },
  textarea: {
    minHeight: MIN_TOUCH + 20,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 16,
  },
});
