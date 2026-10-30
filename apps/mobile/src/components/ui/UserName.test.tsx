import { type PublicUser } from '@patudos/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { initI18n } from '@/i18n';
import { UserName } from './UserName';
import { VerifiedBadge } from './VerifiedBadge';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/i18n/locale-storage', () => ({
  getStoredLocale: () => 'pt-PT',
  setStoredLocale: jest.fn(),
}));

const person: PublicUser = {
  id: '5f2b4d4e-0d8b-4f3c-9a2b-1c2d3e4f5a6b',
  displayName: 'Rui Costa',
  avatar: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  org: null,
};
const org: PublicUser = {
  ...person,
  displayName: 'Associação Patas de Exemplo',
  org: {
    publicSlug: 'associacao-patas-de-exemplo',
    kind: 'ASSOCIATION',
    name: 'Associação Patas de Exemplo',
  },
};

beforeAll(() => initI18n());
beforeEach(() => mockPush.mockClear());

describe('VerifiedBadge', () => {
  it('full: shows "Verificado" and is announced as a verified organization', async () => {
    await render(<VerifiedBadge variant="full" />);
    expect(screen.getByText('Verificado')).toBeTruthy();
    expect(screen.getByLabelText('Organização verificada')).toBeTruthy();
  });

  it('compact: icon only, still announced', async () => {
    await render(<VerifiedBadge variant="compact" />);
    expect(screen.queryByText('Verificado')).toBeNull();
    expect(screen.getByLabelText('Organização verificada')).toBeTruthy();
  });
});

describe('UserName', () => {
  it('a personal account: just the name, no badge, not a link', async () => {
    await render(<UserName user={person} />);
    expect(screen.getByText('Rui Costa')).toBeTruthy();
    expect(screen.queryByLabelText(/Organização verificada/)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('an organization: name + badge, a link to its profile', async () => {
    await render(<UserName user={org} />);
    const link = screen.getByRole('link');
    expect(link.props.accessibilityLabel).toBe(
      'Associação Patas de Exemplo, Organização verificada',
    );
    await fireEvent.press(link);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/organizations/[slug]',
      params: { slug: 'associacao-patas-de-exemplo' },
    });
  });

  it('linkToOrg=false (inside another button): badge but no link', async () => {
    await render(<UserName user={org} linkToOrg={false} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByLabelText('Organização verificada')).toBeTruthy();
  });

  it('a deleted user falls back to the given name', async () => {
    await render(<UserName user={null} fallback="Utilizador removido" />);
    expect(screen.getByText('Utilizador removido')).toBeTruthy();
  });
});
