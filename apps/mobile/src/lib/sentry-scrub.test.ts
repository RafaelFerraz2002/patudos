import { scrubBreadcrumb } from './sentry-scrub';

describe('scrubBreadcrumb', () => {
  it('fetch: keeps method, path and status; drops the query string and fragment', () => {
    expect(
      scrubBreadcrumb({
        type: 'http',
        category: 'fetch',
        timestamp: 1,
        level: 'info',
        data: {
          method: 'GET',
          url: 'http://10.0.2.2:3000/v1/feed/nearby?lat=41.1579&lng=-8.6291#top',
          status_code: 200,
          'url.query': 'lat=41.1579&lng=-8.6291',
          'url.fragment': 'top',
          request_body_size: 10,
        },
      }),
    ).toEqual({
      type: 'http',
      category: 'fetch',
      timestamp: 1,
      level: 'info',
      data: { method: 'GET', url: 'http://10.0.2.2:3000/v1/feed/nearby', status_code: 200 },
    });
  });

  it('xhr and plain http breadcrumbs are scrubbed the same way', () => {
    const xhr = scrubBreadcrumb({
      type: 'http',
      category: 'xhr',
      message: 'GET /v1/map?bbox=-8.7,41.1,-8.5,41.2',
      data: { method: 'GET', url: '/v1/map?bbox=-8.7,41.1,-8.5,41.2', status_code: 200 },
    });
    expect(xhr?.data).toEqual({ method: 'GET', url: '/v1/map', status_code: 200 });
    expect(xhr?.message).toBeUndefined();

    const http = scrubBreadcrumb({ type: 'http', data: { url: '/v1/places/nearby?lat=1&lng=2' } });
    expect(http?.data).toEqual({ url: '/v1/places/nearby' });
  });

  it('navigation: keeps the route names without query or fragment', () => {
    expect(
      scrubBreadcrumb({
        category: 'navigation',
        type: 'navigation',
        message: 'Navigation to /map?lat=41.15',
        data: { from: '/alerts/abc?x=1', to: '/map?lat=41.15#here', params: { lat: 41.15 } },
      }),
    ).toEqual({
      category: 'navigation',
      type: 'navigation',
      message: 'Navigation to /map',
      data: { from: '/alerts/abc', to: '/map' },
    });
  });

  it('drops console, touch and every other kind', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'Ana Silva', level: 'log' })).toBeNull();
    expect(
      scrubBreadcrumb({ category: 'touch', message: 'Touch event within element: Bolinhas' }),
    ).toBeNull();
    expect(scrubBreadcrumb({ category: 'ui.click' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'app.lifecycle', type: 'navigation' })).toBeNull();
    expect(scrubBreadcrumb({ message: 'anything' })).toBeNull();
  });

  it('never throws on odd data', () => {
    expect(scrubBreadcrumb({ category: 'fetch', data: { url: 42 } })).toEqual({
      category: 'fetch',
      data: {},
    });
    expect(scrubBreadcrumb({ category: 'fetch' })).toEqual({ category: 'fetch', data: {} });
  });
});
