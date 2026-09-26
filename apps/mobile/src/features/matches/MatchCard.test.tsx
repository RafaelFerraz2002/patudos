import { type Match } from '@patudos/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { i18n, initI18n } from '@/i18n';
import { MatchCard } from './MatchCard';

jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const match = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  alertId: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  foundReportId: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
  strategy: 'rules-v1',
  score: 82,
  reasons: [
    { code: 'SAME_SPECIES' },
    { code: 'DISTANCE', params: { km: 1.2 } },
    { code: 'TIME', params: { days: 2 } },
  ],
  dismissedAt: null,
  createdAt: '2026-09-26T10:00:00.000Z',
  foundReport: {
    species: 'DOG',
    custody: 'WITH_ME',
    foundAt: '2026-09-26T09:00:00.000Z',
    photos: [],
  },
} as unknown as Match;

beforeAll(() => {
  initI18n();
});

describe('MatchCard', () => {
  it('renders the score, the translated reasons and the custody', async () => {
    const onPress = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <MatchCard match={match} onPress={onPress} onLongPress={jest.fn()} />
      </I18nextProvider>,
    );

    expect(screen.getByText('82% de correspondência')).toBeTruthy();
    expect(screen.getByText('mesma espécie')).toBeTruthy();
    expect(screen.getByText('a 1,2 km')).toBeTruthy();
    expect(screen.getByText('2 dias depois')).toBeTruthy();
    expect(screen.getByText(/Está comigo/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalled();
    expect(screen.queryByText(/responder no chat/)).toBeNull();
  });

  it('tells the owner the exact spot comes after the finder replies when it is approximate', async () => {
    const approximate = {
      ...match,
      foundReport: { ...match.foundReport, approximate: true },
    } as unknown as Match;
    await render(
      <I18nextProvider i18n={i18n}>
        <MatchCard match={approximate} onPress={jest.fn()} onLongPress={jest.fn()} />
      </I18nextProvider>,
    );
    expect(
      screen.getByText('O local exato aparece quando quem o encontrou te responder no chat.'),
    ).toBeTruthy();
  });
});

describe('MatchCard (alert variant)', () => {
  it('shows the embedded alert: animal name and species', async () => {
    const alertMatch = {
      ...match,
      foundReport: undefined,
      alert: {
        lastSeenAt: '2026-09-26T09:00:00.000Z',
        photos: [],
        animal: { name: 'Bolinhas', species: 'CAT' },
      },
    } as unknown as Match;
    await render(
      <I18nextProvider i18n={i18n}>
        <MatchCard match={alertMatch} variant="alert" onPress={jest.fn()} onLongPress={jest.fn()} />
      </I18nextProvider>,
    );

    expect(screen.getByText('Bolinhas')).toBeTruthy();
    expect(screen.getByText(/Gato/)).toBeTruthy();
    expect(screen.getByText('82% de correspondência')).toBeTruthy();
  });
});
