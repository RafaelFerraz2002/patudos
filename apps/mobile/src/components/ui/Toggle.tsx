import { Switch, type SwitchProps } from 'react-native';
import { useTheme } from '@/theme';

type Props = Pick<
  SwitchProps,
  | 'value'
  | 'onValueChange'
  | 'disabled'
  | 'testID'
  | 'accessibilityState'
  | 'accessibilityLabelledBy'
> & {
  accessibilityLabel: string;
  accessibilityHint?: string;
};

/**
 * The app's on/off switch: theme colours for the thumb and both tracks (never the platform's
 * teal default); the off track uses `borderStrong` so it stays visible (≥ 3:1).
 */
export function Toggle({ accessibilityLabel, accessibilityHint, ...props }: Props) {
  const { colors } = useTheme();
  return (
    <Switch
      {...props}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      trackColor={{ true: colors.primary, false: colors.borderStrong }}
      thumbColor={colors.surface}
      ios_backgroundColor={colors.borderStrong}
    />
  );
}
