import { render, screen } from '@testing-library/react-native';
import { initI18n } from '@/i18n';
import { palettes } from '@/theme';
import { ContactActions } from './ContactActions';

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

beforeAll(() => {
  initI18n();
});

const primary = { backgroundColor: palettes.light.primary };
const secondary = { backgroundColor: palettes.light.surface };

describe('ContactActions (one hierarchy for every contact)', () => {
  it('strong: "Ligar para <formatted>" first and primary, the message secondary', async () => {
    await render(
      <ContactActions
        phone="+351913000111"
        onMessage={jest.fn()}
        emphasis="strong"
        testIDPrefix="x"
      />,
    );
    const [call, message] = screen.getAllByRole('button');
    expect(call).toHaveProp('accessibilityLabel', 'Ligar para +351 913 000 111');
    expect(call).toHaveStyle(primary);
    expect(message).toHaveProp('accessibilityLabel', 'Enviar mensagem');
    expect(message).toHaveStyle(secondary);
  });

  it('strong without a phone: the message is the primary action', async () => {
    await render(<ContactActions onMessage={jest.fn()} emphasis="strong" testIDPrefix="x" />);
    expect(screen.getByRole('button', { name: 'Enviar mensagem' })).toHaveStyle(primary);
  });

  it('quiet: both secondary, same order', async () => {
    await render(
      <ContactActions phone="913000111" onMessage={jest.fn()} emphasis="quiet" testIDPrefix="x" />,
    );
    const [call, message] = screen.getAllByRole('button');
    expect(call).toHaveProp('accessibilityLabel', 'Ligar para 913 000 111');
    expect(call).toHaveStyle(secondary);
    expect(message).toHaveStyle(secondary);
  });
});
