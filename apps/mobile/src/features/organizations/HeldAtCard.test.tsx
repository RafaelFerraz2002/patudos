import { fireEvent, render, screen } from '@testing-library/react-native';
import { FoundCard } from '@/features/found/FoundCard';
import { initI18n } from '@/i18n';
import { HeldAtCard } from './HeldAtCard';
import { foundReport, orgRef, SLUG } from './test-fixtures';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

beforeAll(() => initI18n());
beforeEach(() => mockPush.mockClear());

describe('"Está em <organização>"', () => {
  it('HeldAtCard links to the organization profile', async () => {
    await render(<HeldAtCard org={orgRef} />);
    expect(screen.getByText('Está em Associação Patas de Exemplo')).toBeTruthy();
    expect(screen.getByText('Associação')).toBeTruthy();
    const link = screen.getByRole('link');
    expect(link.props.accessibilityLabel).toBe(
      'Este animal está em Associação Patas de Exemplo, organização verificada. Abrir a página.',
    );
    await fireEvent.press(link);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/organizations/[slug]',
      params: { slug: SLUG },
    });
  });

  it('FoundCard shows where the animal is instead of the custody', async () => {
    await render(<FoundCard report={foundReport()} onPress={jest.fn()} />);
    expect(screen.getByTestId('found-card-held-at')).toBeTruthy();
    expect(screen.getByText('Está em Associação Patas de Exemplo')).toBeTruthy();
    expect(screen.queryByText(/Está comigo/)).toBeNull();
  });

  it("FoundCard: not on the organization's own reports or list", async () => {
    await render(<FoundCard report={foundReport({ isMine: true })} onPress={jest.fn()} />);
    expect(screen.queryByTestId('found-card-held-at')).toBeNull();
    await render(<FoundCard report={foundReport()} onPress={jest.fn()} showHeldAt={false} />);
    expect(screen.queryByTestId('found-card-held-at')).toBeNull();
    // A visitor never reads the finder's first-person "Está comigo" (final review FDES-03).
    expect(screen.queryByText(/Está comigo/)).toBeNull();
  });

  it('FoundCard without heldAt keeps the custody line', async () => {
    await render(<FoundCard report={foundReport({ heldAt: null })} onPress={jest.fn()} />);
    expect(screen.queryByTestId('found-card-held-at')).toBeNull();
  });
});
