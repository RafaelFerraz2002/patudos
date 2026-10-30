import { type Sighting } from '@patudos/shared';
import { render, screen } from '@testing-library/react-native';
import { initI18n } from '@/i18n';
import { HaveItCard } from './HaveItCard';

// The reporter's name links to an organization's profile (UserName).
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

beforeAll(() => {
  initI18n();
});

describe('HaveItCard', () => {
  it('shows when they had it (seenAt), like its row in the list — not when it was sent', async () => {
    const hour = 3_600_000;
    const sighting = {
      id: 's1',
      kind: 'HAVE_IT',
      seenAt: new Date(Date.now() - 3 * hour).toISOString(),
      createdAt: new Date().toISOString(),
      reporter: null,
      contactPhone: '+351913000111',
      note: null,
    } as unknown as Sighting;
    await render(
      <HaveItCard
        sighting={sighting}
        animalName="Bolinhas"
        count={1}
        onMessage={jest.fn()}
        onSeeAll={jest.fn()}
        onHandled={jest.fn()}
      />,
    );
    expect(screen.getByText('Anónimo · há 3 h')).toBeTruthy();
    expect(screen.getByText('Ligar para +351 913 000 111')).toBeTruthy();
  });
});
