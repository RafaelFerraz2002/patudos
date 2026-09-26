import { type Notification, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { notificationsApi } from '@/api/notifications';
import { useSession } from '@/auth/session-store';
import { i18n, initI18n } from '@/i18n';
import { NotificationsScreen } from './NotificationsScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/notifications', () => ({
  notificationsApi: { list: jest.fn(), markRead: jest.fn(), unreadCount: jest.fn() },
}));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));
jest.mock('@/auth/user-storage', () => ({
  userStorage: {
    get: jest.fn(async () => null),
    set: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

const api = notificationsApi as jest.Mocked<typeof notificationsApi>;
const ALERT = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const sighting: Notification = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  type: 'SIGHTING',
  payload: { alertId: ALERT, sightingId: ALERT, animalName: 'Bolinhas' },
  readAt: null,
  createdAt: new Date().toISOString(),
};

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  // The unread badge polls every minute: fake timers keep that interval out of the real clock.
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d' } as PrivateUser,
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('NotificationsScreen', () => {
  it('marks a tapped notification read and opens its screen', async () => {
    api.list.mockResolvedValue({ items: [sighting], nextCursor: null, unreadCount: 1 });
    api.unreadCount.mockResolvedValue({ unreadCount: 1 });
    api.markRead.mockResolvedValue({ unreadCount: 0 });
    await render(<NotificationsScreen />, { wrapper });

    const row = await screen.findByText('Alguém viu Bolinhas');
    await act(async () => {
      fireEvent.press(row);
    });

    expect(api.markRead).toHaveBeenCalledWith([sighting.id]);
    expect(mockPush).toHaveBeenCalledWith(`/alerts/${ALERT}`);
  });

  it('shows the empty state', async () => {
    api.list.mockResolvedValue({ items: [], nextCursor: null, unreadCount: 0 });
    api.unreadCount.mockResolvedValue({ unreadCount: 0 });
    await render(<NotificationsScreen />, { wrapper });
    expect(await screen.findByText(i18n.t('notifications.empty'))).toBeTruthy();
  });
});
