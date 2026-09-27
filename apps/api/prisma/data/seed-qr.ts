import { BOLINHAS_LAST_SEEN, offsetMeters } from './seed-lost-found.js';

/**
 * Phase 4 seed: two "Encontrei este animal" scans of Bolinhas's collar QR — one anonymous
 * (scanned on the street, leaves a contact phone) and one from Rui (the neighbour who already
 * reported the earlier sightings), now signed in. Both go through `QrService.found`
 * (`seedQr()` in seed.ts) so the HAVE_IT sighting and the single `QR_SCAN` notification are
 * produced by the real logic, exactly as `POST /public/qr/:token/found` would. Idempotent by
 * natural key (animal + scanner-or-anonymous + message), since anonymous finds have no
 * `clientRequestId` to dedupe on (PLAN.md §8, decision 35).
 */
export interface SeedQrScan {
  ownerEmail: string;
  animalName: string;
  /** null = anonymous (web); an email = the signed-in scanner. */
  scannerEmail: string | null;
  message: string;
  contactPhone?: string;
  location?: { lat: number; lng: number };
  /** Hashed for anonymous scans only (ipHash); ignored when scannerEmail is set. */
  ip: string;
}

/** A street corner a couple hundred metres from where Bolinhas was last seen. */
const anonymousScanSpot = offsetMeters(BOLINHAS_LAST_SEEN, -120, 90);

export const SEED_QR_SCANS: SeedQrScan[] = [
  {
    ownerEmail: 'ana.silva@patudos.dev',
    animalName: 'Bolinhas',
    scannerEmail: null,
    message:
      'Li o código na coleira dele perto da bomba de gasolina da Boavista. Está comigo, calmo e com água.',
    contactPhone: '+351913000111',
    location: anonymousScanSpot,
    ip: '203.0.113.42',
  },
  {
    ownerEmail: 'ana.silva@patudos.dev',
    animalName: 'Bolinhas',
    scannerEmail: 'rui.costa@patudos.dev',
    message:
      'Ana, sou eu outra vez — desta vez li o QR da coleira dele mesmo ao pé de casa. Já vou a caminho para to entregar.',
    location: BOLINHAS_LAST_SEEN,
    ip: '198.51.100.7',
  },
];
