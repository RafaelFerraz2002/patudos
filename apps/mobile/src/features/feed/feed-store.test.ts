import { NEARBY_RADIUS_KM } from '@patudos/shared';
import { RADIUS_OPTIONS_KM, roundCoords, useFeedStore } from './feed-store';

const initial = useFeedStore.getState();

beforeEach(() => {
  useFeedStore.setState({ tab: initial.tab, radiusKm: initial.radiusKm, coords: null });
});

describe('useFeedStore', () => {
  it('starts on "A seguir" with the contract default radius and no position', () => {
    const state = useFeedStore.getState();
    expect(state.tab).toBe('following');
    expect(state.radiusKm).toBe(NEARBY_RADIUS_KM.default);
    expect(state.coords).toBeNull();
  });

  it('persists the tab choice across reads', () => {
    useFeedStore.getState().setTab('nearby');
    expect(useFeedStore.getState().tab).toBe('nearby');
  });

  it('only offers radii allowed by the contract', () => {
    for (const km of RADIUS_OPTIONS_KM) {
      expect(km).toBeGreaterThanOrEqual(NEARBY_RADIUS_KM.min);
      expect(km).toBeLessThanOrEqual(NEARBY_RADIUS_KM.max);
    }
    useFeedStore.getState().setRadiusKm(25);
    expect(useFeedStore.getState().radiusKm).toBe(25);
  });

  it('keeps the last position for the session', () => {
    useFeedStore.getState().setCoords({ lat: 41.15, lng: -8.61 });
    expect(useFeedStore.getState().coords).toEqual({ lat: 41.15, lng: -8.61 });
    useFeedStore.getState().setCoords(null);
    expect(useFeedStore.getState().coords).toBeNull();
  });
});

describe('roundCoords', () => {
  it('rounds to four decimals (~10 m) so GPS jitter does not create new query keys', () => {
    expect(roundCoords({ lat: 41.149612345, lng: -8.610987654 })).toEqual({
      lat: 41.1496,
      lng: -8.611,
    });
  });
});
