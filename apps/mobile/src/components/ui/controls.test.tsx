import { render, screen } from '@testing-library/react-native';
import { palettes } from '@/theme';
import { Button } from './Button';
import { Chip } from './Chip';
import { TextField } from './TextField';
import { Toggle } from './Toggle';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const colors = palettes.light;

describe('control outlines use borderStrong (≥ 3:1, DES-07)', () => {
  it('secondary Button', async () => {
    await render(<Button label="Partilhar" variant="secondary" />);
    expect(screen.getByRole('button')).toHaveStyle({ borderColor: colors.borderStrong });
  });

  it('unselected Chip (selected keeps the primary fill)', async () => {
    await render(<Chip label="Mia" selected={false} onPress={jest.fn()} />);
    expect(screen.getByRole('button')).toHaveStyle({ borderColor: colors.borderStrong });
  });

  it('TextField', async () => {
    await render(<TextField label="Email" testID="email" />);
    // The outlined row is the input's host parent.
    expect(screen.getByTestId('email').parent).toHaveStyle({
      borderColor: colors.borderStrong,
    });
  });
});

describe('Button variant="danger" (DES-06)', () => {
  it('danger text and border on the surface', async () => {
    await render(<Button label="Cancelar alerta" variant="danger" />);
    expect(screen.getByRole('button')).toHaveStyle({
      borderColor: colors.danger,
      backgroundColor: colors.surface,
    });
    expect(screen.getByText('Cancelar alerta')).toHaveStyle({ color: colors.danger });
  });
});

describe('Toggle (DES-18)', () => {
  it('theme thumb and tracks, off track with borderStrong', async () => {
    await render(<Toggle value={false} onValueChange={jest.fn()} accessibilityLabel="Ativar" />);
    // Host props of the (iOS, in Jest) native switch: tint = off track, onTint = on track.
    const toggle = screen.getByLabelText('Ativar');
    expect(toggle.props.thumbTintColor).toBe(colors.surface);
    expect(toggle.props.tintColor).toBe(colors.borderStrong);
    expect(toggle.props.onTintColor).toBe(colors.primary);
  });
});
