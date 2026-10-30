import { type Alert } from '@patudos/shared';
import { render, screen } from '@testing-library/react-native';
import { initI18n } from '@/i18n';
import { AlertCard } from './AlertCard';

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const alert = {
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  status: 'ACTIVE',
  lastSeenAt: '2026-09-26T10:00:00.000Z',
  photos: [],
  animal: { name: 'Bolinhas', species: 'DOG' },
} as unknown as Alert;

beforeAll(() => {
  initI18n();
});

describe('AlertCard', () => {
  it('never cuts the last-seen line, even with a large font (DES-12)', async () => {
    await render(<AlertCard alert={alert} onPress={jest.fn()} />);
    const lastSeen = screen.getByTestId('alert-card-last-seen');
    expect(lastSeen.props.numberOfLines).toBeUndefined();
    expect(lastSeen.props.children).toMatch(/^Visto pela última vez: /);
  });
});
