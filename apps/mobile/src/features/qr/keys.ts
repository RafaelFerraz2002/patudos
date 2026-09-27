export const qrKeys = {
  /** Owner view of the animal's QR; also the prefix of its scans and cached PNG. */
  info: (animalId: string) => ['qr', animalId] as const,
  scans: (animalId: string) => ['qr', animalId, 'scans'] as const,
  /** Local file URI of the downloaded PNG for one token. */
  png: (animalId: string, token: string) => ['qr', animalId, 'png', token] as const,
  /** Public QR page (deep link `patudos://q/<token>`). */
  public: (token: string) => ['public-qr', token] as const,
};
