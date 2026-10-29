import { type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { authedFetch } from '@/api/authed-fetch';
import { chatApi } from '@/api/chat';
import { apiFetch } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { initI18n } from '@/i18n';
import { QrFoundForm } from './QrFoundForm';
import { useSentScans } from './sent-scans-store';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/authed-fetch', () => ({ authedFetch: jest.fn() }));
jest.mock('@/api/client', () => ({
  apiFetch: jest.fn(),
  getApiBaseUrl: () => 'http://api.test',
  ApiClientError: class extends Error {},
}));
jest.mock('@/api/chat', () => ({ chatApi: { start: jest.fn() } }));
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

const authedFetchMock = authedFetch as jest.MockedFunction<typeof authedFetch>;
const apiFetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;
const startChat = chatApi.start as jest.MockedFunction<typeof chatApi.start>;

const SCAN_ID = '5d6e7f80-9a1b-4c2d-8e3f-4a5b6c7d8e9f';
const ANIMAL_ID = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';
const CONVERSATION_ID = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const signIn = () =>
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d' } as PrivateUser,
  });

async function sendFind(message: string) {
  await fireEvent.changeText(screen.getByTestId('qr-found-message'), message);
  await act(async () => {
    fireEvent.press(screen.getByTestId('qr-found-submit'));
  });
}

beforeAll(() => {
  initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  useSentScans.setState({ items: [] });
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  authedFetchMock.mockResolvedValue({ id: SCAN_ID });
  apiFetchMock.mockResolvedValue({ id: SCAN_ID });
});

describe('QrFoundForm', () => {
  it('signed in: sends the find with the bearer and chats on the returned scan', async () => {
    signIn();
    startChat.mockResolvedValue({ id: CONVERSATION_ID } as Awaited<
      ReturnType<typeof chatApi.start>
    >);
    await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });

    await sendFind('  Está comigo  ');

    expect(authedFetchMock).toHaveBeenCalledWith('/v1/public/qr/tk1/found', {
      method: 'POST',
      body: { message: 'Está comigo', contactPhone: null, location: null },
      schema: expect.anything(),
    });
    expect(apiFetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Obrigado! O dono de Bolinhas já foi avisado.')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId('qr-contact-owner'));
    });

    // The chat context is the caller's own scan, never the animal.
    expect(startChat).toHaveBeenCalledWith({ contextType: 'QR_SCAN', contextId: SCAN_ID });
    expect(startChat).not.toHaveBeenCalledWith(expect.objectContaining({ contextId: ANIMAL_ID }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/chat/[id]',
      params: { id: CONVERSATION_ID },
    });
  });

  it('signed in: reopening the page shows "Falar com o dono" on the find already sent', async () => {
    signIn();
    const first = await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });
    await sendFind('Está comigo');
    expect(useSentScans.getState().items).toEqual([
      { token: 'tk1', userId: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', scanId: SCAN_ID },
    ]);
    await first.unmount();

    startChat.mockResolvedValue({ id: CONVERSATION_ID } as Awaited<
      ReturnType<typeof chatApi.start>
    >);
    const again = await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });
    expect(screen.queryByTestId('qr-found-submit')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByTestId('qr-contact-owner'));
    });
    expect(startChat).toHaveBeenCalledWith({ contextType: 'QR_SCAN', contextId: SCAN_ID });
    await again.unmount();

    // Another collar, or another account on the same phone: the empty form.
    const other = await render(<QrFoundForm token="tk2" animalName="Mia" />, { wrapper });
    expect(screen.getByTestId('qr-found-submit')).toBeTruthy();
    await other.unmount();
    useSession.setState({
      user: { id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' } as PrivateUser,
    });
    await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });
    expect(screen.getByTestId('qr-found-submit')).toBeTruthy();
  });

  it('anonymous: invites to sign in before sending and comes back to the QR page', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });

    expect(
      screen.getByText('Inicia sessão antes de enviar para poderes falar com o dono pela app.'),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('qr-found-sign-in'));
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { redirect: '/q/tk1' },
    });
  });

  it('anonymous: sends the find without a token and shows only the thanks', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });

    await fireEvent.changeText(screen.getByTestId('qr-found-phone'), '912 345 678');
    await sendFind('Está comigo');

    expect(apiFetchMock).toHaveBeenCalledWith('/v1/public/qr/tk1/found', {
      method: 'POST',
      body: { message: 'Está comigo', contactPhone: '912 345 678', location: null },
      schema: expect.anything(),
    });
    expect(authedFetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Obrigado! O dono de Bolinhas já foi avisado.')).toBeTruthy();
    // No dead-end sign-in prompt after the fact, and no hint since a phone was left.
    expect(screen.queryByTestId('qr-found-sign-in')).toBeNull();
    expect(screen.queryByText(/Da próxima vez/)).toBeNull();
    expect(screen.queryByTestId('qr-contact-owner')).toBeNull();
    expect(startChat).not.toHaveBeenCalled();
  });

  it('anonymous without a phone: suggests leaving a number next time', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });

    await sendFind('Está comigo');

    expect(screen.getByText('Obrigado! O dono de Bolinhas já foi avisado.')).toBeTruthy();
    expect(screen.getByText(/Da próxima vez, deixa o teu número/)).toBeTruthy();
    expect(screen.queryByTestId('qr-found-sign-in')).toBeNull();
  });

  it('anonymous: needs a phone or a message of 10+ characters before sending', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });

    await sendFind('Achei-o');

    expect(apiFetchMock).not.toHaveBeenCalled();
    expect(screen.getByText(/Deixa o teu telefone ou uma mensagem com pelo menos 10/)).toBeTruthy();
  });

  it('rejects an invalid phone before sending', async () => {
    signIn();
    await render(<QrFoundForm token="tk1" animalName="Bolinhas" />, { wrapper });

    await fireEvent.changeText(screen.getByTestId('qr-found-phone'), 'abc');
    await sendFind('Está comigo');

    expect(authedFetchMock).not.toHaveBeenCalled();
    expect(
      screen.getByText('Introduz um número de telefone válido (9 a 20 dígitos).'),
    ).toBeTruthy();
  });
});
