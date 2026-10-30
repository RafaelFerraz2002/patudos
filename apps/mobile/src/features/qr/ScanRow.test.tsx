import { type QrScan, type Sighting } from '@patudos/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SightingRow } from '@/features/alerts/SightingRow';
import { initI18n } from '@/i18n';
import { ScanRow } from './ScanRow';

// The reporter's name links to an organization's profile (UserName).
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const RUI = {
  id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
  displayName: 'Rui',
  avatar: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  org: null,
};

const scan = (overrides: Partial<QrScan> = {}): QrScan => ({
  id: '5d6e7f80-9a1b-4c2d-8e3f-4a5b6c7d8e9f',
  animalId: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
  scanner: RUI,
  message: 'Está comigo',
  contactPhone: null,
  location: null,
  sightingId: null,
  createdAt: new Date().toISOString(),
  ...overrides,
});

const sighting = (overrides: Partial<Sighting> = {}): Sighting => ({
  id: '6e7f8091-ab2c-4d3e-9f4a-5b6c7d8e9f01',
  alertId: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  kind: 'SEEN',
  seenAt: new Date().toISOString(),
  location: { lat: 41.15, lng: -8.61 },
  approximate: false,
  locationProvided: true,
  note: 'Perto do café',
  photo: null,
  reporter: RUI,
  createdAt: new Date().toISOString(),
  ...overrides,
});

beforeAll(() => {
  initI18n();
});

describe('ScanRow', () => {
  it('signed-in scanner: "Enviar mensagem" calls onMessage', async () => {
    const onMessage = jest.fn();
    await render(<ScanRow scan={scan()} animalName="Bobi" onMessage={onMessage} />);
    fireEvent.press(screen.getByText('Enviar mensagem'));
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it('anonymous scan: no message button', async () => {
    await render(
      <ScanRow scan={scan({ scanner: null })} animalName="Bobi" onMessage={jest.fn()} />,
    );
    expect(screen.queryByText('Enviar mensagem')).toBeNull();
  });
});

describe('SightingRow', () => {
  it('reporter with an account and onMessage (alert owner): "Enviar mensagem"', async () => {
    const onMessage = jest.fn();
    await render(<SightingRow sighting={sighting()} step={1} onMessage={onMessage} />);
    fireEvent.press(screen.getByText('Enviar mensagem'));
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it('anonymous reporter or not the owner: no message button', async () => {
    await render(
      <SightingRow sighting={sighting({ reporter: null })} step={1} onMessage={jest.fn()} />,
    );
    expect(screen.queryByText('Enviar mensagem')).toBeNull();
    await render(<SightingRow sighting={sighting()} step={1} />);
    expect(screen.queryByText('Enviar mensagem')).toBeNull();
  });
});

describe('SightingRow without a location', () => {
  it('shows "Local não indicado" and no trail number', async () => {
    await render(
      <SightingRow sighting={sighting({ kind: 'SEEN', locationProvided: false })} step={null} />,
    );
    expect(screen.getByText('Rui · Local não indicado')).toBeTruthy();
    expect(screen.getByText('–')).toBeTruthy();
  });

  it('"Está comigo": its own variant (hand icon instead of the trail number)', async () => {
    await render(
      <SightingRow sighting={sighting({ kind: 'HAVE_IT', locationProvided: false })} step={null} />,
    );
    expect(screen.getByTestId('sighting-row-HAVE_IT')).toBeTruthy();
    expect(screen.getByText('Rui · Local não indicado')).toBeTruthy();
    expect(screen.queryByText('–')).toBeNull();
  });
});
