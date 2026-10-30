import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { StateView } from './StateView';

export interface SelectOption {
  key: string;
  label: string;
}

interface Props {
  label: string;
  /** Currently selected option key (must exist in `options` to render its label). */
  value: string | null;
  options: SelectOption[];
  onChange: (key: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText: string;
  closeLabel: string;
  loading?: boolean;
  loadingText: string;
  error?: boolean;
  errorText?: string;
  retryLabel?: string;
  onRetry?: () => void;
  disabled?: boolean;
  testID?: string;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Button that opens a full-screen, searchable single-choice list. */
export function Select({
  label,
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  closeLabel,
  loading,
  loadingText,
  error,
  errorText,
  retryLabel,
  onRetry,
  disabled,
  testID,
}: Props) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = options.find((o) => o.key === value);
  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return options;
    return options.filter((o) => normalize(o.label).includes(q));
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: selected?.label ?? placeholder }}
        accessibilityState={{ disabled: !!disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.trigger,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderStrong,
            opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
          },
        ]}
      >
        <Text
          style={[styles.triggerText, { color: selected ? colors.text : colors.muted }]}
          numberOfLines={1}
        >
          {selected?.label ?? placeholder ?? ''}
        </Text>
        <Ionicons name="chevron-down" size={20} color={colors.muted} accessibilityElementsHidden />
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={close}>
        <SafeAreaView style={[styles.modal, { backgroundColor: colors.background }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
              {label}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              onPress={close}
              hitSlop={8}
              style={styles.close}
            >
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.muted}
            accessibilityLabel={searchPlaceholder ?? label}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            style={[
              styles.search,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderStrong,
                color: colors.text,
              },
            ]}
          />
          {loading ? (
            <StateView kind="loading" title={loadingText} />
          ) : error ? (
            <StateView
              kind="error"
              title={errorText ?? emptyText}
              actionLabel={retryLabel}
              onAction={onRetry}
            />
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.key}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<StateView kind="empty" title={emptyText} />}
              contentContainerStyle={filtered.length === 0 ? styles.emptyList : undefined}
              renderItem={({ item }) => {
                const isSelected = item.key === value;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      onChange(item.key);
                      close();
                    }}
                    style={({ pressed }) => [
                      styles.option,
                      { borderBottomColor: colors.border, opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        { color: isSelected ? colors.primary : colors.text },
                        isSelected && styles.optionSelected,
                      ]}
                    >
                      {item.label}
                    </Text>
                    {isSelected ? (
                      <Ionicons
                        name="checkmark"
                        size={22}
                        color={colors.primary}
                        accessibilityElementsHidden
                      />
                    ) : null}
                  </Pressable>
                );
              }}
            />
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    minHeight: MIN_TOUCH + 4,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  triggerText: { fontSize: 16, flex: 1 },
  modal: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: '700' },
  close: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    margin: spacing.md,
    minHeight: MIN_TOUCH + 4,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
  },
  option: {
    minHeight: MIN_TOUCH + 8,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionText: { fontSize: 16, flex: 1 },
  optionSelected: { fontWeight: '700' },
  emptyList: { flexGrow: 1 },
});
