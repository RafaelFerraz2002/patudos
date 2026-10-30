import {
  changedReviewFields,
  nextVerificationState,
  reviewTransition,
} from './org-state.js';

describe('nextVerificationState (owner edits, spec §2)', () => {
  it('PENDING stays PENDING whatever changes, without resubmitting', () => {
    expect(nextVerificationState('PENDING', [])).toEqual({
      status: 'PENDING',
      resubmit: false,
    });
    expect(nextVerificationState('PENDING', ['name', 'nif'])).toEqual({
      status: 'PENDING',
      resubmit: false,
    });
  });

  it('REJECTED goes back to PENDING on any edit (resubmit = edit)', () => {
    expect(nextVerificationState('REJECTED', [])).toEqual({
      status: 'PENDING',
      resubmit: true,
    });
    expect(nextVerificationState('REJECTED', ['phone'])).toEqual({
      status: 'PENDING',
      resubmit: true,
    });
  });

  it('VERIFIED goes back to PENDING only when name, kind or NIF change', () => {
    for (const field of ['name', 'kind', 'nif'] as const) {
      expect(nextVerificationState('VERIFIED', [field])).toEqual({
        status: 'PENDING',
        resubmit: true,
      });
    }
    expect(
      nextVerificationState('VERIFIED', [
        'phone',
        'addressText',
        'location',
        'website',
        'contactEmail',
        'openingHours',
        'description',
        'logoPhotoId',
      ]),
    ).toEqual({ status: 'VERIFIED', resubmit: false });
  });
});

describe('changedReviewFields', () => {
  const current = { name: 'Abrigo X', kind: 'SHELTER' as const, nif: null };

  it('only lists fields whose normalised value differs', () => {
    expect(changedReviewFields(current, {})).toEqual([]);
    expect(changedReviewFields(current, { name: 'Abrigo X' })).toEqual([]);
    expect(changedReviewFields(current, { nif: null })).toEqual([]);
    expect(changedReviewFields(current, { name: 'Abrigo Y' })).toEqual([
      'name',
    ]);
    expect(
      changedReviewFields(current, { kind: 'VET', nif: '123456789' }),
    ).toEqual(['kind', 'nif']);
    expect(
      changedReviewFields({ ...current, nif: '123456789' }, { nif: null }),
    ).toEqual(['nif']);
  });
});

describe('reviewTransition (admin)', () => {
  it('approves PENDING only', () => {
    expect(reviewTransition('PENDING', 'APPROVE')).toBe('VERIFIED');
    expect(reviewTransition('VERIFIED', 'APPROVE')).toBeNull();
    expect(reviewTransition('REJECTED', 'APPROVE')).toBeNull();
  });

  it('rejects PENDING and revokes VERIFIED; a REJECTED one cannot be rejected again', () => {
    expect(reviewTransition('PENDING', 'REJECT')).toBe('REJECTED');
    expect(reviewTransition('VERIFIED', 'REJECT')).toBe('REJECTED');
    expect(reviewTransition('REJECTED', 'REJECT')).toBeNull();
  });
});
