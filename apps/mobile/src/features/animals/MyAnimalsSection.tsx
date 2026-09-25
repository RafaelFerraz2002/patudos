import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type Animal } from '@/api/animals';
import { Button } from '@/components/ui/Button';
import { StateView } from '@/components/ui/StateView';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { breedName } from './labels';
import { useMyAnimals } from './queries';

/** "Os meus animais" block for the profile screen: list, empty/loading/error states and the add CTA. */
export function MyAnimalsSection() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const animals = useMyAnimals();

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {t('animals.section.title')}
        </Text>
        {animals.data && animals.data.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('animals.section.add')}
            onPress={() => router.push('/animals/new')}
            hitSlop={8}
            style={styles.headerAction}
          >
            <Ionicons name="add-circle" size={30} color={colors.primary} />
          </Pressable>
        ) : null}
      </View>

      {animals.isPending ? (
        <StateView kind="loading" title={t('common.loading')} />
      ) : animals.isError ? (
        <StateView
          kind="error"
          title={t('animals.section.errorTitle')}
          actionLabel={t('common.retry')}
          onAction={() => void animals.refetch()}
        />
      ) : animals.data.length === 0 ? (
        <>
          <StateView
            kind="empty"
            title={t('animals.section.emptyTitle')}
            body={t('animals.section.emptyBody')}
          />
          <Button label={t('animals.section.add')} onPress={() => router.push('/animals/new')} />
        </>
      ) : (
        <View style={styles.list}>
          {animals.data.map((animal) => (
            <AnimalRow key={animal.id} animal={animal} />
          ))}
        </View>
      )}
    </View>
  );
}

function AnimalRow({ animal }: { animal: Animal }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const subtitle = [
    t(`animals.species.${animal.species}`),
    animal.breed ? breedName(animal.breed, i18n.language) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const thumb = animal.photos[0]?.thumb.url;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('animals.section.open', { name: animal.name })}
      onPress={() => router.push(`/animals/${animal.id}`)}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      {thumb ? (
        <Image
          source={{ uri: thumb }}
          style={styles.thumb}
          contentFit="cover"
          transition={150}
          accessibilityLabel={t('animals.photos.thumb', { name: animal.name })}
        />
      ) : (
        <View style={[styles.thumb, styles.thumbEmpty, { backgroundColor: colors.background }]}>
          <Ionicons name="paw" size={26} color={colors.muted} accessibilityElementsHidden />
        </View>
      )}
      <View style={styles.rowText}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
          {animal.name}
        </Text>
        <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} accessibilityElementsHidden />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerAction: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 20, fontWeight: '700' },
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    minHeight: MIN_TOUCH + 20,
  },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '600' },
  subtitle: { fontSize: 14 },
});
