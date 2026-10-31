import { palettes } from './index';

/** WCAG 2.x relative luminance of a #RRGGBB colour. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe.each(Object.entries(palettes))('%s palette', (_name, colors) => {
  it('control outlines (borderStrong) meet 3:1 against surface and background (WCAG 1.4.11)', () => {
    expect(contrast(colors.borderStrong, colors.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.borderStrong, colors.background)).toBeGreaterThanOrEqual(3);
  });

  it('text, muted, danger and verified text meet AA (4.5:1) on surface and background', () => {
    for (const fg of [colors.text, colors.muted, colors.danger, colors.verified])
      for (const bg of [colors.surface, colors.background])
        expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("the Google button (Google's own colours) keeps AA text and a 3:1 outline", () => {
    expect(contrast(colors.googleButtonText, colors.googleButtonBackground)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(
      contrast(colors.googleButtonBorder, colors.googleButtonBackground),
    ).toBeGreaterThanOrEqual(3);
  });
});
