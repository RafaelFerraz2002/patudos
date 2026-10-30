import { renderHook } from '@testing-library/react-native';
import { palettes } from '@/theme';
import { useStackScreenOptions } from './stack-options';

describe('useStackScreenOptions', () => {
  it('bold titles on the surface header, background content (same for every stack)', async () => {
    const { result } = await renderHook(() => useStackScreenOptions());
    expect(result.current).toEqual({
      headerStyle: { backgroundColor: palettes.light.surface },
      headerTintColor: palettes.light.text,
      headerTitleStyle: { fontWeight: '700' },
      headerBackButtonDisplayMode: 'minimal',
      contentStyle: { backgroundColor: palettes.light.background },
    });
  });
});
