import { routeForNotification } from './handle-notification';

describe('routeForNotification', () => {
  it.each([
    ['ALERT_NEARBY', { alertId: 'a1' }, '/alerts/a1'],
    ['SIGHTING', { alertId: 'a1', sightingId: 's1' }, '/alerts/a1'],
    ['HAVE_IT', { alertId: 'a1', sightingId: 's1' }, '/alerts/a1?focus=s1'],
    ['HAVE_IT', { alertId: 'a1' }, '/alerts/a1'],
    ['FOUND_NEARBY', { foundReportId: 'f1' }, '/found/f1'],
    ['MATCH', { matchId: 'm1', alertId: 'a1', foundReportId: 'f1' }, '/alerts/a1/matches'],
    [
      'MATCH',
      { matchId: 'm1', alertId: 'a1', foundReportId: 'f1', side: 'ALERT' },
      '/alerts/a1/matches',
    ],
    [
      'MATCH',
      { matchId: 'm1', alertId: 'a1', foundReportId: 'f1', side: 'FOUND' },
      '/found/f1/matches',
    ],
    ['MESSAGE', { conversationId: 'c1', fromName: 'Rui' }, '/chat/c1'],
    [
      'QR_SCAN',
      { animalId: 'an1', scanId: 's1', animalName: 'Bolinhas', hasContact: true },
      '/animals/an1/qr',
    ],
    [
      'QR_SCAN',
      {
        animalId: 'an1',
        scanId: 's1',
        animalName: 'Bolinhas',
        hasContact: false,
        alertId: 'a1',
        sightingId: 'si1',
      },
      '/alerts/a1?focus=si1',
    ],
  ])('routes %s', (type, payload, expected) => {
    expect(routeForNotification({ ...payload, type, notificationId: 'n1' })).toBe(expected);
  });

  it('HEALTH_REMINDER opens the animal on its "Saúde" tab', () => {
    expect(
      routeForNotification({
        type: 'HEALTH_REMINDER',
        animalId: 'an1',
        animalName: 'Bolinhas',
        items: [],
        moreCount: 0,
      }),
    ).toBe('/animals/an1?tab=health');
    expect(routeForNotification({ type: 'HEALTH_REMINDER', animalName: 'Bolinhas' })).toBeNull();
    expect(routeForNotification({ type: 'HEALTH_REMINDER', animalId: '../x' })).toBe(
      '/animals/..%2Fx?tab=health',
    );
  });

  it('ORG_VERIFICATION (approved or rejected) opens "A minha organização"', () => {
    for (const status of ['VERIFIED', 'REJECTED']) {
      expect(
        routeForNotification({
          type: 'ORG_VERIFICATION',
          organizationId: 'o1',
          status,
          reason: null,
        }),
      ).toBe('/profile/organization');
    }
  });

  it('returns null for unknown types, missing ids and empty data', () => {
    expect(routeForNotification({ type: 'SOMETHING_NEW', alertId: 'a1' })).toBeNull();
    expect(routeForNotification({ type: 'ALERT_NEARBY' })).toBeNull();
    expect(routeForNotification({ type: 'MESSAGE', conversationId: 42 })).toBeNull();
    expect(routeForNotification({ type: 'QR_SCAN', scanId: 's1' })).toBeNull();
    expect(routeForNotification({})).toBeNull();
    expect(routeForNotification(null)).toBeNull();
  });

  it('never lets a payload inject extra path segments', () => {
    expect(routeForNotification({ type: 'MESSAGE', conversationId: '../admin' })).toBe(
      '/chat/..%2Fadmin',
    );
    expect(routeForNotification({ type: 'HAVE_IT', alertId: 'a1', sightingId: 'x&y=1' })).toBe(
      '/alerts/a1?focus=x%26y%3D1',
    );
  });
});
