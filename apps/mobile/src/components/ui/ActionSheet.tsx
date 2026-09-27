import { Ionicons } from '@expo/vector-icons';
import { type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

export interface ActionSheetAction {
  key: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Renders in the danger colour (delete, block…). */
  destructive?: boolean;
  disabled?: boolean;
  loading?: boolean;
  onPress: () => void;
  /** E2E selector (Maestro flows in .maestro/). */
  testID?: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Explanation under the title — used for two-step confirmations. */
  message?: string;
  actions: ActionSheetAction[];
  cancelLabel: string;
  /** Optional content between the message and the actions (e.g. a notice or a text field). */
  children?: ReactNode;
}

/**
 * Bottom sheet of actions built on a transparent Modal (no Alert): fully themed, accessible
 * and testable. Two-step confirmations are expressed by swapping `title`/`message`/`actions`.
 */
export function ActionSheet({
  visible,
  onClose,
  title,
  message,
  actions,
  cancelLabel,
  children,
}: Props) {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={cancelLabel}
          onPress={onClose}
          style={[styles.backdrop, { backgroundColor: 'rgba(0,0,0,0.45)' }]}
        />
        <SafeAreaView edges={['bottom']} style={styles.sheetWrap}>
          <View
            style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}
            accessibilityViewIsModal
          >
            {title || message ? (
              <View style={[styles.header, { borderBottomColor: colors.border }]}>
                {title ? (
                  <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
                    {title}
                  </Text>
                ) : null}
                {message ? (
                  <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>
                ) : null}
              </View>
            ) : null}
            {children ? <View style={styles.body}>{children}</View> : null}
            {actions.map((action) => {
              const tint = action.destructive ? colors.danger : colors.text;
              const inactive = action.disabled || action.loading;
              return (
                <Pressable
                  key={action.key}
                  testID={action.testID}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  accessibilityState={{ disabled: !!inactive, busy: !!action.loading }}
                  disabled={inactive}
                  onPress={action.onPress}
                  style={({ pressed }) => [
                    styles.action,
                    {
                      borderBottomColor: colors.border,
                      opacity: inactive ? 0.5 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  {action.loading ? (
                    <ActivityIndicator color={tint} />
                  ) : action.icon ? (
                    <Ionicons
                      name={action.icon}
                      size={22}
                      color={tint}
                      accessibilityElementsHidden
                    />
                  ) : null}
                  <Text style={[styles.actionLabel, { color: tint }]}>{action.label}</Text>
                </Pressable>
              );
            })}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              onPress={onClose}
              style={({ pressed }) => [styles.cancel, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.cancelLabel, { color: colors.primary }]}>{cancelLabel}</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheetWrap: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  sheet: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    padding: spacing.md,
    gap: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '700' },
  message: { fontSize: 14, lineHeight: 20 },
  body: { padding: spacing.md, gap: spacing.sm },
  action: {
    minHeight: MIN_TOUCH + 8,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionLabel: { fontSize: 16, fontWeight: '500', flex: 1 },
  cancel: { minHeight: MIN_TOUCH + 8, alignItems: 'center', justifyContent: 'center' },
  cancelLabel: { fontSize: 16, fontWeight: '700' },
});
