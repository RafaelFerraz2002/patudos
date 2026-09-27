import { act, renderHook } from '@testing-library/react-native';
import { LOCATION_TIMEOUT_MS, useApproxLocation } from './use-location';

jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  PermissionStatus: { UNDETERMINED: 'undetermined' },
  Accuracy: { Balanced: 3 },
}));

const location = jest.requireMock('expo-location') as {
  getForegroundPermissionsAsync: jest.Mock;
  getLastKnownPositionAsync: jest.Mock;
  getCurrentPositionAsync: jest.Mock;
};

const fix = (lat: number, lng: number) => ({ coords: { latitude: lat, longitude: lng } });

describe('useApproxLocation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    location.getForegroundPermissionsAsync.mockResolvedValue({
      granted: true,
      status: 'granted',
      canAskAgain: true,
    });
    // Never resolves: a GPS that never delivers a fresh fix.
    location.getCurrentPositionAsync.mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function requestAndTimeOut() {
    const { result } = await renderHook(() => useApproxLocation());
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = result.current.request();
      await Promise.resolve();
    });
    expect(result.current.status).toBe('locating');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(LOCATION_TIMEOUT_MS);
    });
    return { result, value: await pending };
  }

  it('gives up with "unavailable" when no fix arrives in time and nothing is known', async () => {
    location.getLastKnownPositionAsync.mockResolvedValue(null);

    const { result, value } = await requestAndTimeOut();

    expect(value).toBeNull();
    expect(result.current.status).toBe('unavailable');
    expect(result.current.coords).toBeNull();
    // Fresh last-known first, then any last-known after the timeout.
    expect(location.getLastKnownPositionAsync).toHaveBeenNthCalledWith(1, { maxAge: 300_000 });
    expect(location.getLastKnownPositionAsync).toHaveBeenNthCalledWith(2);
  });

  it('falls back to an older last-known position after the timeout', async () => {
    location.getLastKnownPositionAsync
      .mockResolvedValueOnce(null) // nothing from the last 5 minutes
      .mockResolvedValueOnce(fix(41.1579, -8.6291)); // older one

    const { result, value } = await requestAndTimeOut();

    expect(value).toEqual({ lat: 41.1579, lng: -8.6291 });
    expect(result.current.status).toBe('granted');
    expect(result.current.coords).toEqual({ lat: 41.1579, lng: -8.6291 });
  });

  it('uses the current position when it arrives before the timeout', async () => {
    location.getLastKnownPositionAsync.mockResolvedValue(null);
    location.getCurrentPositionAsync.mockResolvedValue(fix(38.7223, -9.1393));
    const { result } = await renderHook(() => useApproxLocation());

    const clearSpy = jest.spyOn(global, 'clearTimeout');
    let value: unknown;
    await act(async () => {
      value = await result.current.request();
    });

    expect(value).toEqual({ lat: 38.7223, lng: -9.1393 });
    expect(result.current.status).toBe('granted');
    // The timeout timer is cleared once the fix arrives: nothing happens when it would have fired.
    expect(clearSpy).toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(LOCATION_TIMEOUT_MS);
    });
    expect(location.getLastKnownPositionAsync).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('granted');
    clearSpy.mockRestore();
  });
});
