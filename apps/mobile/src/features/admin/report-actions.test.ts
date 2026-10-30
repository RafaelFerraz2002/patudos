import { type Report } from '@patudos/shared';
import { ApiClientError } from '@/api/client';
import {
  availableActions,
  isDestructive,
  resolutionLabel,
  resolveErrorKey,
} from './report-actions';

const user = {
  id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  displayName: 'Rui',
  avatar: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  org: null,
};

function report(overrides: Partial<Report> = {}): Report {
  return {
    id: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
    targetType: 'POST',
    targetId: '7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60',
    reason: 'SPAM',
    details: null,
    status: 'OPEN',
    reporter: user,
    target: { excerpt: 'Olá', user, hidden: false },
    resolution: null,
    reviewedAt: null,
    createdAt: '2026-09-25T10:00:00.000Z',
    ...overrides,
  };
}

describe('availableActions', () => {
  it('offers every action for an open post with a visible author', () => {
    expect(availableActions(report())).toEqual(['DISMISS', 'HIDE_CONTENT', 'SUSPEND_USER']);
  });

  it('offers HIDE_CONTENT for alerts, sightings and found reports', () => {
    for (const targetType of ['ALERT', 'SIGHTING', 'FOUND_REPORT'] as const) {
      expect(availableActions(report({ targetType }))).toEqual([
        'DISMISS',
        'HIDE_CONTENT',
        'SUSPEND_USER',
      ]);
    }
  });

  it('never offers HIDE_CONTENT for users or animals', () => {
    expect(availableActions(report({ targetType: 'USER' }))).toEqual(['DISMISS', 'SUSPEND_USER']);
    expect(availableActions(report({ targetType: 'ANIMAL' }))).toEqual(['DISMISS', 'SUSPEND_USER']);
  });

  it('skips HIDE_CONTENT when the content is already hidden', () => {
    expect(availableActions(report({ target: { excerpt: 'x', user, hidden: true } }))).toEqual([
      'DISMISS',
      'SUSPEND_USER',
    ]);
  });

  it('only allows dismissing when the target was deleted', () => {
    expect(availableActions(report({ target: null }))).toEqual(['DISMISS']);
  });

  it('returns nothing for resolved reports', () => {
    expect(availableActions(report({ status: 'ACTIONED' }))).toEqual([]);
    expect(availableActions(report({ status: 'DISMISSED' }))).toEqual([]);
  });

  it('marks suspension as the only destructive action', () => {
    expect(isDestructive('SUSPEND_USER')).toBe(true);
    expect(isDestructive('HIDE_CONTENT')).toBe(false);
    expect(isDestructive('DISMISS')).toBe(false);
  });
});

describe('resolutionLabel', () => {
  it('is null while open', () => {
    expect(resolutionLabel(report())).toBeNull();
  });

  it('maps status to the badge key and trims the note', () => {
    expect(resolutionLabel(report({ status: 'ACTIONED', resolution: '  spam bot  ' }))).toEqual({
      statusKey: 'moderation.admin.status.ACTIONED',
      note: 'spam bot',
    });
    expect(resolutionLabel(report({ status: 'DISMISSED', resolution: '   ' }))).toEqual({
      statusKey: 'moderation.admin.status.DISMISSED',
      note: null,
    });
  });
});

describe('resolveErrorKey', () => {
  const err = (statusCode: number, code: string) =>
    new ApiClientError({ statusCode, code, message: code });

  it('translates the conflict, not-found and invalid-action codes', () => {
    expect(resolveErrorKey(err(409, 'REPORT_ALREADY_RESOLVED'))).toBe(
      'moderation.admin.errors.REPORT_ALREADY_RESOLVED',
    );
    expect(resolveErrorKey(err(404, 'REPORT_NOT_FOUND'))).toBe(
      'moderation.admin.errors.REPORT_NOT_FOUND',
    );
    expect(resolveErrorKey(err(422, 'INVALID_ACTION'))).toBe(
      'moderation.admin.errors.INVALID_ACTION',
    );
  });

  it('falls back to the common codes and then to generic', () => {
    expect(resolveErrorKey(err(403, 'FORBIDDEN'))).toBe('errors.FORBIDDEN');
    expect(resolveErrorKey(new Error('boom'))).toBe('moderation.admin.errors.generic');
  });
});
