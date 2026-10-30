import { render, screen } from '@testing-library/react-native';
import { ApiClientError } from '@/api/client';
import { initI18n } from '@/i18n';
import AlertMatchesScreen from '../../../app/alerts/[id]/matches';
import FoundMatchesScreen from '../../../app/found/[id]/matches';
import { useFoundMatches } from '@/features/found/queries';
import { useAlertMatches } from './queries';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'x' }),
  Stack: { Screen: () => null },
}));
jest.mock('@/features/found/queries', () => ({ useFoundMatches: jest.fn() }));
jest.mock('./queries', () => ({
  ...jest.requireActual('./queries'),
  useAlertMatches: jest.fn(),
  useDismissFoundMatch: () => ({ mutate: jest.fn(), isPending: false }),
  useDismissMatch: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const failed = (statusCode: number, code: string) => ({
  isPending: false,
  isError: true,
  error: new ApiClientError({ statusCode, code, message: code }),
  data: undefined,
  refetch: jest.fn(),
});

beforeAll(() => {
  initI18n();
});

describe('matches of a record that is not mine (DES-17)', () => {
  it.each([
    [404, 'FOUND_REPORT_NOT_FOUND'],
    [403, 'FORBIDDEN'],
  ])('found report, %i: "acesso restrito", no retry', async (status, code) => {
    (useFoundMatches as jest.Mock).mockReturnValue(failed(status, code));
    await render(<FoundMatchesScreen />);
    expect(screen.getByText('Só quem registou o animal vê as correspondências.')).toBeTruthy();
    expect(screen.queryByText('Tentar novamente')).toBeNull();
  });

  it('alert, 404: the same restricted state', async () => {
    (useAlertMatches as jest.Mock).mockReturnValue(failed(404, 'ALERT_NOT_FOUND'));
    await render(<AlertMatchesScreen />);
    expect(screen.getByText('Só quem registou o animal vê as correspondências.')).toBeTruthy();
    expect(screen.queryByText('Tentar novamente')).toBeNull();
  });

  it('a network failure still offers a retry', async () => {
    (useFoundMatches as jest.Mock).mockReturnValue({
      ...failed(500, 'INTERNAL_ERROR'),
      error: new Error('Network request failed'),
    });
    await render(<FoundMatchesScreen />);
    expect(screen.getByText('Tentar novamente')).toBeTruthy();
  });
});
