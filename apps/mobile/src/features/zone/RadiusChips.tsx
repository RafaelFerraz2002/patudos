import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Chip } from '@/components/ui/Chip';
import { spacing } from '@/theme';

/** Radius choices, all within ALERT_ZONE_RADIUS_M (1–20 km). */
export const ZONE_RADIUS_KM = [1, 2, 5, 10, 20] as const;

interface Props {
  radiusM: number;
  onChange: (radiusM: number) => void;
  disabled?: boolean;
}

export function RadiusChips({ radiusM, onChange, disabled }: Props) {
  const { t } = useTranslation();
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t('zone.radius')}>
      {ZONE_RADIUS_KM.map((km) => (
        <Chip
          key={km}
          label={t('zone.radiusValue', { km })}
          selected={radiusM === km * 1000}
          disabled={disabled}
          onPress={() => onChange(km * 1000)}
          accessibilityLabel={t('zone.radiusLabel', { km })}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
