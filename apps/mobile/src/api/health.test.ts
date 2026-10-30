import { authedFetch } from './authed-fetch';
import { healthApi } from './health';

jest.mock('./authed-fetch', () => ({ authedFetch: jest.fn() }));

const authedFetchMock = authedFetch as jest.MockedFunction<typeof authedFetch>;

beforeEach(() => {
  authedFetchMock.mockReset();
  authedFetchMock.mockResolvedValue(undefined);
});

const calls = () =>
  authedFetchMock.mock.calls.map(([path, opts]) => [path, opts?.method, opts?.body]);

describe('healthApi', () => {
  it('lists an animal booklet with repeated type filters, cursor and limit', async () => {
    await healthApi.list('an1');
    await healthApi.list('an1', { types: ['DEWORMING_INTERNAL', 'DEWORMING_EXTERNAL'] });
    await healthApi.list('an1', { types: ['WEIGHT'], limit: 2, cursor: 'c/1' });
    expect(calls().map(([path]) => path)).toEqual([
      '/v1/animals/an1/health',
      '/v1/animals/an1/health?type=DEWORMING_INTERNAL&type=DEWORMING_EXTERNAL',
      '/v1/animals/an1/health?type=WEIGHT&cursor=c%2F1&limit=2',
    ]);
  });

  it('creates, reads, edits and deletes one entry (always with the bearer)', async () => {
    const body = { type: 'VACCINE' as const, date: '2026-10-30', title: 'Raiva' };
    await healthApi.create('an1', body);
    await healthApi.get('an1', 'e1');
    await healthApi.update('an1', 'e1', { nextDueAt: null });
    await healthApi.remove('an1', 'e1');
    expect(calls()).toEqual([
      ['/v1/animals/an1/health', 'POST', body],
      ['/v1/animals/an1/health/e1', undefined, undefined],
      ['/v1/animals/an1/health/e1', 'PATCH', { nextDueAt: null }],
      ['/v1/animals/an1/health/e1', 'DELETE', undefined],
    ]);
  });

  it('reads the upcoming care of every animal, or of one', async () => {
    await healthApi.upcoming();
    await healthApi.upcoming({ animalId: 'an1', cursor: 'x' });
    expect(calls().map(([path]) => path)).toEqual([
      '/v1/me/health/upcoming',
      '/v1/me/health/upcoming?animalId=an1&cursor=x',
    ]);
  });

  it('encodes ids so a value can never add path segments', async () => {
    await healthApi.get('an1', '../x');
    expect(calls()[0]?.[0]).toBe('/v1/animals/an1/health/..%2Fx');
  });
});
