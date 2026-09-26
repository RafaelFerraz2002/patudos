import { useSession } from '@/auth/session-store';
import { alertsApi } from './alerts';
import { authedFetch } from './authed-fetch';
import { apiFetch } from './client';
import { foundApi } from './found';
import { mapApi } from './map';
import { notificationsApi } from './notifications';

jest.mock('./authed-fetch', () => ({ authedFetch: jest.fn() }));
jest.mock('./client', () => ({
  apiFetch: jest.fn(),
  getApiBaseUrl: () => 'http://api.test',
  ApiClientError: class extends Error {},
}));
jest.mock('@/auth/user-storage', () => ({
  userStorage: {
    get: jest.fn(async () => null),
    set: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));
const authedFetchMock = authedFetch as jest.MockedFunction<typeof authedFetch>;
const apiFetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;

const signedIn = () =>
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
  });
const signedOut = () => useSession.setState({ status: 'signedOut', tokens: null });

const authedCalls = () => authedFetchMock.mock.calls.map(([path, opts]) => [path, opts?.method]);

beforeEach(() => {
  authedFetchMock.mockReset();
  apiFetchMock.mockReset();
  authedFetchMock.mockResolvedValue(undefined);
  apiFetchMock.mockResolvedValue(undefined);
});

describe('alertsApi', () => {
  it('builds the public reads (anonymous when signed out)', async () => {
    signedOut();
    await alertsApi.get('a1');
    await alertsApi.nearby({ lat: 41.15, lng: -8.61, radiusKm: 10 });
    await alertsApi.nearby({ lat: 41.15, lng: -8.61, radiusKm: 10, cursor: 'c/1' });
    await alertsApi.sightings('a1');
    await alertsApi.sightings('a1', { cursor: 'c2', order: 'seenAt' });
    expect(apiFetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/v1/alerts/a1',
      '/v1/alerts/nearby?lat=41.15&lng=-8.61&radiusKm=10',
      '/v1/alerts/nearby?lat=41.15&lng=-8.61&radiusKm=10&cursor=c%2F1',
      '/v1/alerts/a1/sightings',
      '/v1/alerts/a1/sightings?cursor=c2&order=seenAt',
    ]);
    expect(authedFetchMock).not.toHaveBeenCalled();
  });

  it('sends the token on public reads when signed in', async () => {
    signedIn();
    await alertsApi.get('a1');
    expect(authedFetchMock).toHaveBeenCalledWith('/v1/alerts/a1', expect.anything());
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it('builds the owner/authenticated calls', async () => {
    signedOut();
    await alertsApi.mine();
    await alertsApi.mine({ status: 'ACTIVE', cursor: 'c1' });
    await alertsApi.update('a1', { description: 'x' });
    await alertsApi.markFound('a1', { createPost: true, caption: 'Em casa!' });
    await alertsApi.cancel('a1');
    await alertsApi.matches('a1');
    await alertsApi.matches('a1', 'c1', true);
    expect(authedCalls()).toEqual([
      ['/v1/me/alerts', undefined],
      ['/v1/me/alerts?status=ACTIVE&cursor=c1', undefined],
      ['/v1/alerts/a1', 'PATCH'],
      ['/v1/alerts/a1/found', 'POST'],
      ['/v1/alerts/a1/cancel', 'POST'],
      ['/v1/alerts/a1/matches', undefined],
      ['/v1/alerts/a1/matches?cursor=c1&includeDismissed=true', undefined],
    ]);
    expect(authedFetchMock.mock.calls[3]?.[1]?.body).toEqual({
      createPost: true,
      caption: 'Em casa!',
    });
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it('sends the Idempotency-Key on emergency creations', async () => {
    const body = {
      animalId: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
      lastSeenAt: '2026-09-26T10:00:00.000Z',
      lastSeenLocation: { lat: 41.15, lng: -8.61 },
    };
    await alertsApi.create(body, 'key-1');
    const sighting = { seenAt: '2026-09-26T11:00:00.000Z', location: { lat: 41.1, lng: -8.6 } };
    await alertsApi.addSighting('a1', sighting, 'key-2');

    expect(authedFetchMock.mock.calls[0]).toEqual([
      '/v1/alerts',
      expect.objectContaining({ method: 'POST', body, headers: { 'Idempotency-Key': 'key-1' } }),
    ]);
    expect(authedFetchMock.mock.calls[1]).toEqual([
      '/v1/alerts/a1/sightings',
      expect.objectContaining({
        method: 'POST',
        body: sighting,
        headers: { 'Idempotency-Key': 'key-2' },
      }),
    ]);
  });

  it('points the poster at the API base URL', () => {
    expect(alertsApi.posterUrl('a1')).toBe('http://api.test/v1/alerts/a1/poster.pdf');
  });
});

describe('other lost & found APIs', () => {
  it('builds the found-report, notification and map paths', async () => {
    signedOut();
    await foundApi.create(
      {
        species: 'DOG',
        size: 'SMALL',
        colors: ['BLACK'],
        sex: 'UNKNOWN',
        custody: 'WITH_ME',
        location: { lat: 41, lng: -8 },
        foundAt: '2026-09-26T10:00:00.000Z',
      },
      'key-3',
    );
    await foundApi.mine({ status: 'OPEN' });
    await foundApi.matches('f1', undefined, true);
    await notificationsApi.unregisterDevice('ExponentPushToken[abc]');
    await notificationsApi.markRead();
    await mapApi.items({ bbox: '-8.7,41.1,-8.5,41.2', types: 'ALERT,FOUND' });

    expect(authedFetchMock.mock.calls[0]?.[1]?.headers).toEqual({ 'Idempotency-Key': 'key-3' });
    expect(authedCalls().slice(1)).toEqual([
      ['/v1/me/found-reports?status=OPEN', undefined],
      ['/v1/found-reports/f1/matches?includeDismissed=true', undefined],
      ['/v1/me/devices/ExponentPushToken%5Babc%5D', 'DELETE'],
      ['/v1/me/notifications/read', 'POST'],
    ]);
    expect(apiFetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/v1/map?bbox=-8.7%2C41.1%2C-8.5%2C41.2&types=ALERT%2CFOUND',
    ]);
  });
});
