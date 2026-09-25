import { type Photo } from '@patudos/shared';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/theme';
import { getInitials } from './initials';

interface Props {
  name: string;
  photo: Photo | null;
  size?: number;
  accessibilityLabel: string;
}

/** Round avatar: the thumb variant when there is a photo, otherwise initials on the brand colour. */
export function Avatar({ name, photo, size = 72, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (photo) {
    return (
      <Image
        source={{ uri: photo.thumb.url }}
        style={[round, { backgroundColor: colors.border }]}
        contentFit="cover"
        accessibilityLabel={accessibilityLabel}
        accessible
      />
    );
  }
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={[styles.placeholder, round, { backgroundColor: colors.primary }]}
    >
      <Text style={[styles.initials, { color: colors.onPrimary, fontSize: size * 0.38 }]}>
        {getInitials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  initials: { fontWeight: '700' },
});
