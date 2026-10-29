import { render, screen, fireEvent } from '@testing-library/react-native';
import { initI18n } from '@/i18n';
import { SightingForm } from './SightingForm';

const ALERT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const PIN = { lat: 41.15, lng: -8.61 };
const mockMutate = jest.fn();

jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }) }));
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
beforeEach(() => mockMutate.mockReset());

describe('SightingForm', () => {
  it('"Vi-o" by default: no phone field, a plain sighting', async () => {
    await render(<SightingForm alertId={ALERT_ID} />);
    expect(screen.queryByTestId('sighting-phone')).toBeNull();
    await fireEvent.press(screen.getByTestId('sighting-submit'));
    const { body } = mockMutate.mock.calls[0][0];
    expect(body.location).toEqual(PIN);
    expect(body).not.toHaveProperty('kind');
  });

  it('"Está comigo": optional phone, kind HAVE_IT and "Avisar o dono"', async () => {
    await render(<SightingForm alertId={ALERT_ID} />);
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
    await render(<SightingForm alertId={ALERT_ID} />);
    await fireEvent.press(screen.getByTestId('sighting-kind-HAVE_IT'));
    await fireEvent.changeText(screen.getByTestId('sighting-phone'), 'liga-me');
    await fireEvent.press(screen.getByTestId('sighting-submit'));

    expect(mockMutate).not.toHaveBeenCalled();
    expect(screen.getByText(/número de telefone válido/)).toBeTruthy();
  });
});
