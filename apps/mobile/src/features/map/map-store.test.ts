import { useMapStore } from './map-store';

beforeEach(() => {
  useMapStore.setState({ types: ['ALERT', 'FOUND', 'SIGHTING'], species: null });
});

describe('useMapStore', () => {
  it('toggles types off and back on in a stable order', () => {
    useMapStore.getState().toggleType('FOUND');
    expect(useMapStore.getState().types).toEqual(['ALERT', 'SIGHTING']);
    useMapStore.getState().toggleType('FOUND');
    expect(useMapStore.getState().types).toEqual(['ALERT', 'FOUND', 'SIGHTING']);
  });

  it('keeps at least one type on', () => {
    useMapStore.getState().toggleType('ALERT');
    useMapStore.getState().toggleType('FOUND');
    useMapStore.getState().toggleType('SIGHTING');
    expect(useMapStore.getState().types).toEqual(['SIGHTING']);
  });

  it('sets and clears the species filter', () => {
    useMapStore.getState().setSpecies('CAT');
    expect(useMapStore.getState().species).toBe('CAT');
    useMapStore.getState().setSpecies(null);
    expect(useMapStore.getState().species).toBeNull();
  });
});
