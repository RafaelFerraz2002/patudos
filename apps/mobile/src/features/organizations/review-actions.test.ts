import { reviewActions, reviewBody } from './review-actions';
import { adminOrg, ORG_USER_ID } from './test-fixtures';

const ADMIN = '0f1e2d3c-4b5a-4968-8776-655443322110';

describe('reviewActions', () => {
  it('pending: approve or reject; verified: revoke; rejected: nothing', () => {
    expect(reviewActions(adminOrg(), ADMIN)).toEqual(['approve', 'reject']);
    expect(reviewActions(adminOrg({ verificationStatus: 'VERIFIED' }), ADMIN)).toEqual(['revoke']);
    expect(reviewActions(adminOrg({ verificationStatus: 'REJECTED' }), ADMIN)).toEqual([]);
  });

  it("never on the admin's own organization", () => {
    expect(reviewActions(adminOrg(), ORG_USER_ID)).toEqual([]);
    expect(reviewActions(adminOrg({ verificationStatus: 'VERIFIED' }), ORG_USER_ID)).toEqual([]);
  });
});

describe('reviewBody', () => {
  it('approve needs no reason and names the version on screen', () => {
    expect(reviewBody('approve', '', adminOrg())).toEqual({
      action: 'APPROVE',
      expectedUpdatedAt: adminOrg().updatedAt,
    });
  });

  it('reject and revoke need 10 to 500 characters', () => {
    expect(reviewBody('reject', '  curto  ', adminOrg())).toBeNull();
    expect(reviewBody('revoke', 'x'.repeat(501), adminOrg())).toBeNull();
    expect(reviewBody('reject', '  Falta a morada completa. ', adminOrg())).toEqual({
      action: 'REJECT',
      reason: 'Falta a morada completa.',
    });
  });
});
