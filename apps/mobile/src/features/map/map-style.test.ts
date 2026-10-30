import { renderHook } from '@testing-library/react-native';
import * as RN from 'react-native';
import { DARK_MAP_STYLE, useMapStyle } from './map-style';

describe('useMapStyle', () => {
  afterEach(() => jest.restoreAllMocks());

  it('dark scheme: the night style', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    const { result } = await renderHook(() => useMapStyle());
    expect(result.current).toBe(DARK_MAP_STYLE);
  });

  it("light scheme: Google's default (no custom style)", async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('light');
    const { result } = await renderHook(() => useMapStyle());
    expect(result.current).toBeUndefined();
  });
});
