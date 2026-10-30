import { type FoundReport } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { placesApi } from '@/api/places';
import { initI18n } from '@/i18n';
import { foundReport, orgRef } from '@/features/organizations/test-fixtures';
import FoundDetailScreen from '../../../app/found/[id]/index';
import { foundKeys } from './keys';

// Renders the whole found screen: the first test also pays for loading it.
jest.setTimeout(20_000);

let mockParams: { id: string; fresh?: string } = { id: 'x' };
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));
jest.mock('@/api/found', () => ({ foundApi: { get: jest.fn(), matches: jest.fn() } }));
jest.mock('@/api/places', () => ({ placesApi: { guidance: jest.fn() } }));
jest.mock('@/features/posts/PhotoCarousel', () => ({ PhotoCarousel: () => null }));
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

const places = placesApi as jest.Mocked<typeof placesApi>;
/** My own report: exact point (the reporter sees it), with me, nobody holding it. */
const mine = (overrides: Partial<FoundReport> = {}) =>
  foundReport({
    isMine: true,
    heldAt: null,
    approximate: false,
    location: { lat: 41.157_94, lng: -8.629_12 },
    ...overrides,
  });

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
async function show(report: FoundReport, fresh = false) {
  mockParams = { id: report.id, ...(fresh ? { fresh: '1' } : {}) };
  // useCreateFoundReport seeds the detail and its matches before opening the screen.
  client.setQueryData(foundKeys.detail(report.id), report);
  client.setQueryData(foundKeys.matches(report.id), {
    pages: [{ items: [], nextCursor: null }],
    pageParams: [undefined],
  });
  await render(<FoundDetailScreen />, { wrapper });
}
type Node = { props?: { testID?: string }; children?: (Node | string)[] | null } | string;
/** testIDs and texts of the rendered tree, in document order. */
function flatten(node: Node | Node[] | null, out: string[] = []): string[] {
  if (node === null) return out;
  if (Array.isArray(node)) {
    node.forEach((child) => flatten(child, out));
  } else if (typeof node === 'string') {
    out.push(node);
  } else {
    if (node.props?.testID) out.push(node.props.testID);
    flatten(node.children ?? null, out);
  }
  return out;
}
/** Position of a testID or text in the rendered tree (document order). */
function position(item: string): number {
  const index = flatten(screen.toJSON() as Node | Node[] | null).indexOf(item);
  if (index < 0) throw new Error(`"${item}" not rendered`);
  return index;
}

beforeAll(() => initI18n());
beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } },
  });
  places.guidance.mockResolvedValue({ items: [], nextCursor: null });
});

describe('found detail: the vet/microchip guidance (R10)', () => {
  it("my open report, nobody holding it: the card around the report's exact point", async () => {
    await show(mine());
    expect(await screen.findByTestId('found-guidance-empty')).toBeTruthy();
    expect(screen.getByTestId('found-guidance')).toBeTruthy();
    expect(places.guidance).toHaveBeenCalledWith({ lat: 41.158, lng: -8.629 });
  });

  it('right after sending (fresh): just under the immediate matches, above the details', async () => {
    await show(mine(), true);
    await screen.findByTestId('found-guidance-empty');
    expect(position('immediate-matches-none')).toBeLessThan(position('found-guidance'));
    expect(position('found-guidance')).toBeLessThan(position('found-status-badge'));
  });

  it('on later visits: at the end, after the actions', async () => {
    await show(mine());
    await screen.findByTestId('found-guidance-empty');
    expect(position('Fechar registo')).toBeLessThan(position('found-guidance'));
  });

  it('seen on the street: the "pick it up safely" variant', async () => {
    await show(mine({ custody: 'SEEN_ON_STREET' }));
    await screen.findByTestId('found-guidance-empty');
    expect(screen.getByText(/^Se o conseguires recolher em segurança/)).toBeTruthy();
  });

  it.each([
    ['not mine', { isMine: false }],
    ['reunited', { status: 'REUNITED' as const }],
    ['closed', { status: 'CLOSED' as const }],
    ['already held by a verified organization', { heldAt: orgRef }],
  ])('no card when %s', async (_label, overrides) => {
    await show(mine(overrides));
    expect(screen.getByTestId('found-status-badge')).toBeTruthy();
    expect(screen.queryByTestId('found-guidance')).toBeNull();
    expect(places.guidance).not.toHaveBeenCalled();
  });
});
