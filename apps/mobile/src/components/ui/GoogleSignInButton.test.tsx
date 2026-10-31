import { render, screen } from '@testing-library/react-native';
import * as RN from 'react-native';
import { MIN_TOUCH, palettes } from '@/theme';
import { GoogleSignInButton } from './GoogleSignInButton';

afterEach(() => jest.restoreAllMocks());

describe('GoogleSignInButton', () => {
  it('is a full-width button named by its text, at least the touch target tall', async () => {
    await render(<GoogleSignInButton label="Continuar com o Google" onPress={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Continuar com o Google' });
    expect(button.props.testID).toBe('google-sign-in');
    expect(screen.getByText('Continuar com o Google')).toBeTruthy();
    const style = RN.StyleSheet.flatten(button.props.style) as RN.ViewStyle;
    expect(style.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(style.minHeight).toBe(48);
  });

  it("uses Google's light colours", async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('light');
    await render(<GoogleSignInButton label="Continuar com o Google" />);
    expect(screen.getByRole('button')).toHaveStyle({
      backgroundColor: '#FFFFFF',
      borderColor: '#747775',
    });
    expect(screen.getByText('Continuar com o Google')).toHaveStyle({ color: '#1F1F1F' });
    expect(palettes.light.googleButtonBackground).toBe('#FFFFFF');
  });

  it("uses Google's dark colours", async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await render(<GoogleSignInButton label="Continuar com o Google" />);
    expect(screen.getByRole('button')).toHaveStyle({
      backgroundColor: '#131314',
      borderColor: '#8E918F',
    });
    expect(screen.getByText('Continuar com o Google')).toHaveStyle({ color: '#E3E3E3' });
  });

  it('while loading: busy, disabled, no text', async () => {
    const onPress = jest.fn();
    await render(<GoogleSignInButton label="Continuar com o Google" onPress={onPress} loading />);
    const button = screen.getByRole('button');
    expect(button.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(screen.queryByText('Continuar com o Google')).toBeNull();
  });
});
