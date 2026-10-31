import { type PublicQrPage } from '@patudos/shared';
import { render, screen } from '@testing-library/react-native';
import { initI18n } from '@/i18n';
import PublicQrScreen from '../../../app/q/[token]';
import { usePublicQr } from './queries';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({ token: 'tok123' }),
  Stack: { Screen: () => null },
}));
jest.mock('./queries', () => ({ usePublicQr: jest.fn() }));
jest.mock('./QrFoundForm', () => ({
  QrFoundForm: () => {
    const { Text: RNText } = jest.requireActual('react-native');
    return <RNText>FIND FORM</RNText>;
  },
}));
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

const page: PublicQrPage = {
  animal: {
    id: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
    name: 'Thor',
    species: 'DOG',
    breed: null,
    sex: 'MALE',
    size: 'LARGE',
    colors: ['BROWN'],
    distinctiveMarks: 'Orelha esquerda dobrada',
    photos: [],
    owner: {
      id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
      displayName: 'Rui Costa',
      avatar: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      org: null,
    },
  },
  activeAlert: null,
  appUrl: 'patudos://q/tok123',
};

/** Position of a text in the rendered tree (document order). */
function position(text: string): number {
  const json = JSON.stringify(screen.toJSON());
  const index = json.indexOf(JSON.stringify(text).slice(1, -1));
  if (index < 0) throw new Error(`"${text}" not rendered`);
  return index;
}

beforeAll(() => {
  initI18n();
});

describe('PublicQrScreen (DES-04)', () => {
  it('the find form comes right after the name, before the animal details', async () => {
    (usePublicQr as jest.Mock).mockReturnValue({ isPending: false, isError: false, data: page });
    await render(<PublicQrScreen />);

    expect(position('Thor')).toBeLessThan(position('FIND FORM'));
    expect(position('FIND FORM')).toBeLessThan(position('Sinais distintivos'));
    expect(position('FIND FORM')).toBeLessThan(position('Raça'));
  });
});

describe('PublicQrScreen owner line (final review FCODE-03)', () => {
  it('an animal of a verified organization: owner with the badge and a link to its profile', async () => {
    const orgPage: PublicQrPage = {
      ...page,
      animal: {
        ...page.animal,
        owner: {
          ...page.animal.owner,
          displayName: 'Associação Patas de Exemplo',
          org: {
            publicSlug: 'associacao-patas-de-exemplo',
            kind: 'ASSOCIATION',
            name: 'Associação Patas de Exemplo',
          },
        },
      },
    };
    (usePublicQr as jest.Mock).mockReturnValue({ isPending: false, isError: false, data: orgPage });
    await render(<PublicQrScreen />);

    expect(screen.getByText('De Associação Patas de Exemplo')).toBeTruthy();
    expect(
      screen.getByLabelText('De Associação Patas de Exemplo, Organização verificada'),
    ).toBeTruthy();
  });
});
