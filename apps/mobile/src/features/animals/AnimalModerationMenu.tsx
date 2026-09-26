import { Ionicons } from '@expo/vector-icons';
import { REPORT_REASONS, type REPORT_TARGET_TYPES } from '@patudos/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type Animal } from '@/api/animals';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Notice } from '@/components/ui/Notice';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { blockErrorKey, reportErrorKey, useBlockUser, useReport } from './moderation';

type Reason = (typeof REPORT_REASONS)[number];
type TargetType = (typeof REPORT_TARGET_TYPES)[number];
type Mode = 'menu' | 'reportAnimal' | 'reportOwner' | 'block';

interface Props {
  animal: Animal;
  /** Called with a translated message after a report is sent (the sheet closes itself). */
  onReported: (message: string) => void;
  /** Called after the owner is blocked; the caller usually leaves the screen. */
  onBlocked: () => void;
}

/**
 * "More options" for people who do not own the animal: report the animal, report or block the
 * owner. Everything happens in an in-app bottom sheet — no system alerts.
 */
export function AnimalModerationMenu({ animal, onReported, onBlocked }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('menu');

  const close = () => {
    setOpen(false);
    setMode('menu');
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('moderation.menu.open')}
        onPress={() => setOpen(true)}
        hitSlop={4}
        style={({ pressed }) => [
          styles.trigger,
          {
            borderColor: colors.border,
            backgroundColor: colors.surface,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <View style={styles.backdropWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('moderation.menu.close')}
            onPress={close}
            style={styles.backdrop}
          />
          <SafeAreaView
            edges={['bottom']}
            style={[styles.sheet, { backgroundColor: colors.background }]}
          >
            <View style={styles.sheetHeader}>
              {mode !== 'menu' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('common.back')}
                  onPress={() => setMode('menu')}
                  style={styles.iconButton}
                >
                  <Ionicons name="chevron-back" size={24} color={colors.text} />
                </Pressable>
              ) : (
                <View style={styles.iconButton} />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('moderation.menu.close')}
                onPress={close}
                style={styles.iconButton}
              >
                <Ionicons name="close" size={26} color={colors.text} />
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={styles.sheetContent}
              keyboardShouldPersistTaps="handled"
            >
              {mode === 'menu' ? (
                <View style={styles.menu}>
                  <MenuRow
                    icon="flag-outline"
                    label={t('moderation.menu.reportAnimal')}
                    onPress={() => setMode('reportAnimal')}
                  />
                  <MenuRow
                    icon="person-remove-outline"
                    label={t('moderation.menu.reportOwner')}
                    onPress={() => setMode('reportOwner')}
                  />
                  <MenuRow
                    icon="ban-outline"
                    label={t('moderation.menu.blockOwner')}
                    tone="danger"
                    onPress={() => setMode('block')}
                  />
                </View>
              ) : mode === 'block' ? (
                <BlockConfirm
                  userId={animal.owner.id}
                  name={animal.owner.displayName}
                  onCancel={close}
                  onBlocked={() => {
                    close();
                    onBlocked();
                  }}
                />
              ) : (
                <ReportForm
                  key={mode}
                  title={
                    mode === 'reportAnimal'
                      ? t('moderation.report.animalTitle', { name: animal.name })
                      : t('moderation.report.ownerTitle', { name: animal.owner.displayName })
                  }
                  targetType={mode === 'reportAnimal' ? 'ANIMAL' : 'USER'}
                  targetId={mode === 'reportAnimal' ? animal.id : animal.owner.id}
                  onSent={() => {
                    close();
                    onReported(t('moderation.report.success'));
                  }}
                />
              )}
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </>
  );
}

function MenuRow({
  icon,
  label,
  onPress,
  tone = 'default',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
}) {
  const { colors } = useTheme();
  const color = tone === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={22} color={color} accessibilityElementsHidden />
      <Text style={[styles.menuLabel, { color }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} accessibilityElementsHidden />
    </Pressable>
  );
}

function ReportForm({
  title,
  targetType,
  targetId,
  onSent,
}: {
  title: string;
  targetType: TargetType;
  targetId: string;
  onSent: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const report = useReport();
  const [reason, setReason] = useState<Reason | null>(null);
  const [details, setDetails] = useState('');
  const [missingReason, setMissingReason] = useState(false);

  const submit = () => {
    if (!reason) {
      setMissingReason(true);
      return;
    }
    const trimmed = details.trim();
    report.mutate(
      { targetType, targetId, reason, ...(trimmed ? { details: trimmed } : {}) },
      { onSuccess: onSent },
    );
  };

  return (
    <View style={styles.form}>
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[styles.fieldLabel, { color: colors.text }]}>
        {t('moderation.report.reason')}
      </Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {REPORT_REASONS.map((r) => (
          <Chip
            key={r}
            label={t(`moderation.reasons.${r}`)}
            selected={reason === r}
            disabled={report.isPending}
            onPress={() => {
              setReason(r);
              setMissingReason(false);
            }}
          />
        ))}
      </View>
      {missingReason ? (
        <Text style={[styles.error, { color: colors.danger }]} accessibilityLiveRegion="polite">
          {t('moderation.report.reasonRequired')}
        </Text>
      ) : null}
      <Text style={[styles.fieldLabel, { color: colors.text }]}>
        {t('moderation.report.details')}
      </Text>
      <TextInput
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={1000}
        editable={!report.isPending}
        placeholder={t('moderation.report.detailsPlaceholder')}
        placeholderTextColor={colors.muted}
        accessibilityLabel={t('moderation.report.details')}
        textAlignVertical="top"
        style={[
          styles.textarea,
          { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
        ]}
      />
      {report.isError ? <Notice kind="error" text={t(reportErrorKey(report.error))} /> : null}
      <Button label={t('moderation.report.submit')} onPress={submit} loading={report.isPending} />
    </View>
  );
}

function BlockConfirm({
  userId,
  name,
  onCancel,
  onBlocked,
}: {
  userId: string;
  name: string;
  onCancel: () => void;
  onBlocked: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const block = useBlockUser();
  return (
    <View style={styles.form} accessibilityRole="alert">
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {t('moderation.block.confirmTitle', { name })}
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>
        {t('moderation.block.confirmBody')}
      </Text>
      {block.isError ? <Notice kind="error" text={t(blockErrorKey(block.error))} /> : null}
      <View style={styles.confirmActions}>
        <Button
          label={t('common.cancel')}
          variant="secondary"
          onPress={onCancel}
          disabled={block.isPending}
          style={styles.action}
        />
        <Button
          label={t('moderation.block.confirm')}
          onPress={() => block.mutate(userId, { onSuccess: onBlocked })}
          loading={block.isPending}
          style={{ ...styles.action, backgroundColor: colors.danger, borderColor: colors.danger }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: MIN_TOUCH / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdropWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    maxHeight: '88%',
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
  },
  iconButton: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetContent: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  menu: { gap: spacing.sm },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH + 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  menuLabel: { flex: 1, fontSize: 16, fontWeight: '500' },
  form: { gap: spacing.sm + 2 },
  title: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22 },
  fieldLabel: { fontSize: 15, fontWeight: '600', marginTop: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  error: { fontSize: 13 },
  textarea: {
    minHeight: MIN_TOUCH * 2,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: 16,
  },
  confirmActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  action: { flex: 1 },
});
