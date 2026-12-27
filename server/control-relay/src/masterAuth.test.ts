import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CLAIM_LOCKOUT_MS,
  MAX_CLAIM_FAILURES,
  createClaimAttemptState,
  credentialsMatch,
  isClaimLocked,
  isCredentialField,
  recordClaimFailure,
  recordClaimSuccess,
} from './masterAuth';

describe('credentialsMatch', () => {
  it('accepts only the single master username and password', () => {
    assert.equal(credentialsMatch('glenn', 'realfakedoors'), true);
    assert.equal(credentialsMatch('glenn', 'wrong'), false);
    assert.equal(credentialsMatch('other', 'realfakedoors'), false);
    assert.equal(credentialsMatch('Glenn', 'realfakedoors'), false);
  });
});

describe('claim lockout', () => {
  it('locks after too many failures and clears after success', () => {
    let state = createClaimAttemptState();
    const start = 1_000;
    for (let i = 0; i < MAX_CLAIM_FAILURES - 1; i++) {
      state = recordClaimFailure(state, start);
      assert.equal(isClaimLocked(state, start), false);
    }
    state = recordClaimFailure(state, start);
    assert.equal(isClaimLocked(state, start), true);
    assert.equal(isClaimLocked(state, start + CLAIM_LOCKOUT_MS - 1), true);
    assert.equal(isClaimLocked(state, start + CLAIM_LOCKOUT_MS), false);

    state = recordClaimSuccess();
    assert.equal(isClaimLocked(state, start), false);
    assert.equal(state.failures, 0);
  });
});

describe('isCredentialField', () => {
  it('rejects empty, non-string, and oversized values', () => {
    assert.equal(isCredentialField('glenn'), true);
    assert.equal(isCredentialField(''), false);
    assert.equal(isCredentialField(12), false);
    assert.equal(isCredentialField('x'.repeat(129)), false);
  });
});
