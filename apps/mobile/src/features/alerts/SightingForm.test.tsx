import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, fireEvent } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { chatApi } from '@/api/chat';
import { initI18n } from '@/i18n';
import { askForPushAt } from '@/notifications/push-prompt';
import { SightingForm } from './SightingForm';

const ALERT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const PIN = { lat: 41.15, lng: -8.61 };
const CONVERSATION_ID = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const mockMutate = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, replace: mockReplace }),
  Stack: { Screen: () => null },
}));
jest.mock('@/api/chat', () => ({ chatApi: { start: jest.fn() } }));
jest.mock('@/notifications/push-prompt', () => ({ askForPushAt: jest.fn(async () => {}) }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));
jest.mock('./queries', () => ({
  useAddSighting: () => ({ mutate: mockMutate, isPending: false }),
}));
jest.mock('./use-pin-location', () => ({
  usePinLocation: () => ({
    pin: { lat: 41.15, lng: -8.61 },
    showLocationCard: false,
    location: {},
    dismissAsk: jest.fn(),
    onChange: jest.fn(),
    locateMe: jest.fn(),
    locating: false,
  }),
}));
jest.mock('./LocationPicker', () => ({ LocationPicker: () => null }));
jest.mock('@/features/animals/use-photo-uploads', () => ({
  usePhotoUploads: () => ({
    entries: [],
    tiles: [],
    permissionPrompt: null,
    uploading: false,
    add: jest.fn(),
    remove: jest.fn(),
    retry: jest.fn(),
    dismissPermission: jest.fn(),
    confirmPermission: jest.fn(),
  }),
}));

beforeAll(() => {
  initI18n();
});
let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
beforeEach(() => {
  jest.clearAllMocks();
  mockMutate.mockReset();
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
});

/** Makes the mocked mutation succeed (or queue) like useAddSighting would. */
function succeedWith(outcome: { queued: boolean }) {
  mockMutate.mockImplementation((_vars, opts: { onSuccess: (o: unknown) => void }) =>
    opts.onSuccess(outcome),
  );
}

describe('SightingForm', () => {
  it('"Vi-o" by default: no phone field, a plain sighting', async () => {
    await render(<SightingForm alertId={ALERT_ID} />, { wrapper });
    expect(screen.queryByTestId('sighting-phone')).toBeNull();
    await fireEvent.press(screen.getByTestId('sighting-submit'));
    const { body } = mockMutate.mock.calls[0][0];
    expect(body.location).toEqual(PIN);
    expect(body).not.toHaveProperty('kind');
  });

  it('"Está comigo": optional phone, kind HAVE_IT and "Avisar o dono"', async () => {
    await render(<SightingForm alertId={ALERT_ID} />, { wrapper });
    await fireEvent.press(screen.getByTestId('sighting-kind-HAVE_IT'));

    expect(screen.getByText(/Só o dono vê este aviso/)).toBeTruthy();
    expect(screen.getByText('Avisar o dono')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('sighting-phone'), '912 345 678');
    await fireEvent.changeText(screen.getByTestId('sighting-note'), 'Está comigo em casa');
    await fireEvent.press(screen.getByTestId('sighting-submit'));

    expect(mockMutate.mock.calls[0][0].body).toMatchObject({
      kind: 'HAVE_IT',
      contactPhone: '912 345 678',
      note: 'Está comigo em casa',
      location: PIN,
    });
  });

  it('"Está comigo" with an invalid phone: the field error, nothing sent', async () => {
    await render(<SightingForm alertId={ALERT_ID} />, { wrapper });
    await fireEvent.press(screen.getByTestId('sighting-kind-HAVE_IT'));
    await fireEvent.changeText(screen.getByTestId('sighting-phone'), 'liga-me');
    await fireEvent.press(screen.getByTestId('sighting-submit'));

    expect(mockMutate).not.toHaveBeenCalled();
    expect(screen.getByText(/número de telefone válido/)).toBeTruthy();
  });

  it('"Vi-o" sent: back to the alert, no push prompt', async () => {
    succeedWith({ queued: false });
    await render(<SightingForm alertId={ALERT_ID} />, { wrapper });
    await fireEvent.press(screen.getByTestId('sighting-submit'));
    expect(mockBack).toHaveBeenCalled();
    expect(askForPushAt).not.toHaveBeenCalled();
  });

  it('"Está comigo" sent: a confirmation with "Falar com o dono", not a silent back', async () => {
    succeedWith({ queued: false });
    (chatApi.start as jest.Mock).mockResolvedValue({ id: CONVERSATION_ID });
    await render(<SightingForm alertId={ALERT_ID} />, { wrapper });
    await fireEvent.press(screen.getByTestId('sighting-kind-HAVE_IT'));
    await fireEvent.press(screen.getByTestId('sighting-submit'));

    expect(mockBack).not.toHaveBeenCalled();
    expect(screen.getByText(/Enviámos o teu aviso ao dono/)).toBeTruthy();
    expect(screen.queryByTestId('sighting-submit')).toBeNull();
    expect(askForPushAt).toHaveBeenCalledWith('haveIt');

    await act(async () => {
      fireEvent.press(screen.getByTestId('sighting-contact-owner'));
    });
    expect(chatApi.start).toHaveBeenCalledWith({ contextType: 'ALERT', contextId: ALERT_ID });
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/chat/[id]',
      params: { id: CONVERSATION_ID },
    });

    await fireEvent.press(screen.getByTestId('sighting-back'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('"Está comigo" queued offline: says the message (not "o avistamento") will be sent', async () => {
    succeedWith({ queued: true });
    await render(<SightingForm alertId={ALERT_ID} />, { wrapper });
    await fireEvent.press(screen.getByTestId('sighting-kind-HAVE_IT'));
    await fireEvent.press(screen.getByTestId('sighting-submit'));
    expect(screen.getByText(/o aviso fica guardado/)).toBeTruthy();
    expect(screen.queryByText(/o avistamento fica guardado/)).toBeNull();
    // Locked after queueing: the kind switch says so.
    expect(screen.getByTestId('sighting-kind-SEEN').props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });
});
