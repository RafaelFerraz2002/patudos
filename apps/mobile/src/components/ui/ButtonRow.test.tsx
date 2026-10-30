import { render, screen } from '@testing-library/react-native';
import { Button } from './Button';
import { ButtonRow } from './ButtonRow';

let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 400, height: 800, scale: 3, fontScale: mockFontScale }),
}));

describe('ButtonRow (DES-12)', () => {
  it('side by side at the default font size', async () => {
    mockFontScale = 1;
    await render(
      <ButtonRow>
        <Button label="Partilhar" />
        <Button label="Cartaz para imprimir" variant="secondary" />
      </ButtonRow>,
    );
    expect(screen.getByTestId('button-row')).toHaveStyle({ flexDirection: 'row' });
  });

  it('stacked when the font scale is above 1.2', async () => {
    mockFontScale = 1.3;
    await render(
      <ButtonRow>
        <Button label="Partilhar" />
        <Button label="Cartaz para imprimir" variant="secondary" />
      </ButtonRow>,
    );
    expect(screen.getByTestId('button-row')).toHaveStyle({ flexDirection: 'column' });
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });
});
