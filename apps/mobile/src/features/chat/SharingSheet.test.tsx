import { type Conversation, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { SharingSheet } from './SharingSheet';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/api/chat', () => ({ chatApi: { setSharing: jest.fn() } }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const ME = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

const conversation = (mySharing: Conversation['mySharing']): Conversation => ({
  id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
  contextType: 'ALERT',
  contextId: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  contextTitle: 'Bolinhas',
  contextThumb: null,
  other: {
    id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
    displayName: 'Rui',
    avatar: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    org: null,
    suspended: false,
  },
  otherContacts: { phone: null, email: null },
  mySharing,
  lastMessage: null,
  unreadCount: 0,
  lastMessageAt: null,
  createdAt: '2026-10-28T10:00:00.000Z',
});

const client = new QueryClient();
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function signIn(phone: string | null) {
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: ME, phone } as PrivateUser,
  });
}

async function renderSheet(c: Conversation, onClose = jest.fn()) {
  await render(
    <SharingSheet
      conversation={c}
      visible
      onClose={onClose}
      onReport={jest.fn()}
      onBlock={jest.fn()}
      onError={jest.fn()}
    />,
    { wrapper },
  );
  return onClose;
}

beforeAll(() => initI18n());
beforeEach(() => jest.clearAllMocks());

describe('SharingSheet phone switch', () => {
  it('is disabled without a phone in the profile and links to Editar perfil', async () => {
    signIn(null);
    const onClose = await renderSheet(conversation({ phone: false, email: false }));

    expect(screen.getByLabelText('Partilhar o meu telefone')).toBeDisabled();
    expect(screen.getByText('Ainda não tens telefone no perfil.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Adicionar em Editar perfil'));
    expect(onClose).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/profile/edit');
  });

  it('is enabled when the profile has a phone', async () => {
    signIn('912345678');
    await renderSheet(conversation({ phone: false, email: false }));

    expect(screen.getByLabelText('Partilhar o meu telefone')).toBeEnabled();
    expect(screen.queryByText('Ainda não tens telefone no perfil.')).toBeNull();
  });

  it('still lets an earlier phone share be switched off after the phone was removed', async () => {
    signIn(null);
    await renderSheet(conversation({ phone: true, email: false }));

    expect(screen.getByLabelText('Partilhar o meu telefone')).toBeEnabled();
  });
});
