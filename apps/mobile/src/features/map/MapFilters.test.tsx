import { type MapItem } from '@patudos/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { initI18n } from '@/i18n';
import { palettes } from '@/theme';
import { MapFilters } from './MapFilters';
import { MapItemCard } from './MapItemCard';
import { useMapStore } from './map-store';
import { typeColor } from './type-color';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const org: MapItem = {
  type: 'ORG',
  id: '969b5d13-c883-40bc-8a04-f511f497201b',
  lat: 41.1525,
  lng: -8.6183,
  species: null,
  orgKind: 'ASSOCIATION',
  slug: 'associacao-patas-de-exemplo',
  title: 'Associação Patas de Exemplo',
  thumb: null,
  at: '2026-10-01T10:00:00.000Z',
  alertId: null,
};

beforeAll(() => initI18n());
beforeEach(() => {
  mockPush.mockClear();
  useMapStore.setState({ types: ['ALERT', 'FOUND', 'SIGHTING', 'ORG'], species: null });
});

describe('map organizations layer', () => {
  it('"Abrigos e veterinários" is on by default and toggles the ORG layer', async () => {
    await render(<MapFilters />);
    const chip = screen.getByLabelText('Abrigos e veterinários');
    expect(chip.props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(chip);
    expect(useMapStore.getState().types).toEqual(['ALERT', 'FOUND', 'SIGHTING']);
    await fireEvent.press(chip);
    expect(useMapStore.getState().types).toEqual(['ALERT', 'FOUND', 'SIGHTING', 'ORG']);
  });

  it('organizations use the verified colour', () => {
    expect(typeColor('ORG', palettes.light)).toBe(palettes.light.verified);
    expect(typeColor('ORG', palettes.dark)).toBe(palettes.dark.verified);
  });

  it('the ORG card shows name, seal and type, and opens the profile', async () => {
    await render(<MapItemCard item={org} onClose={jest.fn()} />);
    expect(screen.getByText('Associação Patas de Exemplo')).toBeTruthy();
    expect(screen.getByLabelText('Organização verificada')).toBeTruthy();
    expect(screen.getByText('Associação')).toBeTruthy();
    await fireEvent.press(screen.getByText('Ver perfil'));
    expect(mockPush).toHaveBeenCalledWith('/organizations/associacao-patas-de-exemplo');
  });
});
