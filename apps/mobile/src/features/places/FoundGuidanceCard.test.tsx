import { type NearbyPlacePage } from '@patudos/shared';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { Linking, Platform } from 'react-native';
import { placesApi } from '@/api/places';
import { initI18n } from '@/i18n';
import { FoundGuidanceCard } from './FoundGuidanceCard';
import { orgPlace, osmShelterBare, osmVet } from './test-fixtures';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/api/places', () => ({ placesApi: { guidance: jest.fn() } }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));
jest.mock('@/auth/user-storage', () => ({
  userStorage: { get: jest.fn(async () => null), set: jest.fn(), clear: jest.fn() },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

const api = placesApi as jest.Mocked<typeof placesApi>;
const POINT = { lat: 41.1579, lng: -8.6291 };
const TITLE = 'Leva-o a um veterinário para ler o microchip (SIAC)';
const page = (items: NearbyPlacePage['items']): NearbyPlacePage => ({ items, nextCursor: null });

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const renderCard = (custody: 'WITH_ME' | 'SEEN_ON_STREET' = 'WITH_ME') =>
  render(<FoundGuidanceCard point={POINT} custody={custody} />, { wrapper });

let openURL: jest.SpyInstance;
beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  onlineManager.setOnline(true);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
});
afterAll(() => onlineManager.setOnline(true));

describe('FoundGuidanceCard', () => {
  it('shows the title and why while loading', async () => {
    api.guidance.mockReturnValue(new Promise(() => {}));
    await renderCard();
    expect(screen.getByTestId('found-guidance')).toBeTruthy();
    expect(screen.getByRole('header', { name: TITLE })).toBeTruthy();
    expect(screen.getByText(/Cães, gatos e furões têm microchip obrigatório/)).toBeTruthy();
    expect(screen.getByLabelText('A procurar locais por perto…')).toBeTruthy();
  });

  it('lists organizations and OSM places, nearest first, with the attribution', async () => {
    api.guidance.mockResolvedValue(page([orgPlace, osmVet]));
    await renderCard();
    const list = await screen.findByTestId('found-guidance-list');
    expect(api.guidance).toHaveBeenCalledWith({ lat: 41.158, lng: -8.629 });
    const text = JSON.stringify(screen.toJSON());
    expect(text.indexOf('Associação Patas de Exemplo')).toBeLessThan(
      text.indexOf('Clínica Veterinária Exemplo da Boavista'),
    );
    // An ORG item shows its own kind and the seal; an OSM one the place kind.
    expect(within(list).getByText('Associação · 1,1 km')).toBeTruthy();
    expect(within(list).getByText('Veterinário · 2,4 km')).toBeTruthy();
    expect(within(list).getAllByTestId('verified-badge')).toHaveLength(1);
    expect(within(list).getByText('Segunda a sexta: 10h–18h · Sábado: 10h–13h')).toBeTruthy();
    expect(within(list).getByText('Mo-Fr 09:00-19:00')).toBeTruthy();
    const attribution = screen.getByRole('link', { name: '© contribuidores do OpenStreetMap' });
    await fireEvent.press(attribution);
    expect(openURL).toHaveBeenCalledWith('https://www.openstreetmap.org/copyright');
  });

  it('a list of organizations only has no attribution', async () => {
    api.guidance.mockResolvedValue(page([orgPlace]));
    await renderCard();
    await screen.findByTestId('found-guidance-list');
    expect(screen.queryByText('© contribuidores do OpenStreetMap')).toBeNull();
  });

  it('empty: the short, factual advice (no attribution)', async () => {
    api.guidance.mockResolvedValue(page([]));
    await renderCard();
    const empty = await screen.findByTestId('found-guidance-empty');
    expect(empty).toHaveTextContent(/^Não encontrámos veterinários nem abrigos até 50 km\./);
    expect(screen.queryByText('© contribuidores do OpenStreetMap')).toBeNull();
  });

  it('error: says so and tries again', async () => {
    api.guidance.mockRejectedValueOnce(new Error('Network request failed'));
    await renderCard();
    expect(await screen.findByText('Não foi possível carregar os locais.')).toBeTruthy();
    api.guidance.mockResolvedValueOnce(page([osmVet]));
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar outra vez' }));
    expect(await screen.findByTestId('found-guidance-list')).toBeTruthy();
    expect(api.guidance).toHaveBeenCalledTimes(2);
  });

  it('offline: the title and why stay, the list waits for the network', async () => {
    onlineManager.setOnline(false);
    api.guidance.mockResolvedValue(page([osmVet]));
    await renderCard();
    expect(screen.getByRole('header', { name: TITLE })).toBeTruthy();
    expect(
      screen.getByText('Sem rede. A lista de locais aparece quando voltares a ter ligação.'),
    ).toBeTruthy();
    expect(api.guidance).not.toHaveBeenCalled();
    await act(async () => onlineManager.setOnline(true));
    expect(await screen.findByTestId('found-guidance-list')).toBeTruthy();
  });

  it('seen on the street: the "if you can pick it up safely" variant', async () => {
    api.guidance.mockResolvedValue(page([]));
    await renderCard('SEEN_ON_STREET');
    await screen.findByTestId('found-guidance-empty');
    expect(screen.getByText(/^Se o conseguires recolher em segurança/)).toBeTruthy();
    expect(screen.queryByText(/^Cães, gatos e furões/)).toBeNull();
  });

  it('"Ligar" only with a phone; labels carry the name', async () => {
    api.guidance.mockResolvedValue(page([osmVet, osmShelterBare]));
    await renderCard();
    await screen.findByTestId('found-guidance-list');
    expect(screen.getAllByRole('button', { name: /^Ligar para / })).toHaveLength(1);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Ligar para Clínica Veterinária Exemplo da Boavista' }),
    );
    expect(openURL).toHaveBeenCalledWith('tel:+351200000101');
    expect(
      screen.getByRole('button', {
        name: 'Direções para Gatil Associativo Imaginário de Amarante',
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Direções para / })).toHaveLength(2);
  });

  it('"Direções" opens the maps app at the place', async () => {
    api.guidance.mockResolvedValue(page([osmVet]));
    await renderCard();
    await screen.findByTestId('found-guidance-list');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Direções para Clínica Veterinária Exemplo da Boavista' }),
    );
    expect(openURL).toHaveBeenCalledWith(
      Platform.OS === 'ios'
        ? expect.stringContaining('maps://?daddr=41.1601,-8.6402')
        : expect.stringContaining('geo:41.1601,-8.6402'),
    );
  });

  it('tapping an organization opens its profile; OSM places are not links', async () => {
    api.guidance.mockResolvedValue(page([orgPlace, osmVet]));
    await renderCard();
    await screen.findByTestId('found-guidance-list');
    expect(screen.getAllByRole('link')).toHaveLength(2); // the organization + the attribution
    await fireEvent.press(
      screen.getByRole('link', { name: 'Abrir o perfil de Associação Patas de Exemplo' }),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/organizations/[slug]',
      params: { slug: 'associacao-patas-de-exemplo' },
    });
  });
});

describe('FoundGuidanceCard cache', () => {
  it('does not refetch the same point while fresh', async () => {
    api.guidance.mockResolvedValue(page([osmVet]));
    await renderCard();
    await screen.findByTestId('found-guidance-list');
    await renderCard();
    await waitFor(() => expect(screen.getByTestId('found-guidance-list')).toBeTruthy());
    expect(api.guidance).toHaveBeenCalledTimes(1);
  });
});
