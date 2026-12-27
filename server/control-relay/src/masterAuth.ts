/**
 * Single-operator login for the control relay.
 *
 * There is exactly one master account. Credentials live only in this server
 * module; the web app never receives them. Comparison is constant-time so a
 * failed attempt does not leak whether the username or the password was wrong.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

const MASTER_USERNAME = 'glenn';
const MASTER_PASSWORD = 'realfakedoors';

export const MAX_CREDENTIAL_LENGTH = 128;
export const MAX_CLAIM_FAILURES = 5;
export const CLAIM_LOCKOUT_MS = 30_000;

export interface ClaimAttemptState {
  failures: number;
  lockedUntil: number;
}

export function createClaimAttemptState(): ClaimAttemptState {
  return { failures: 0, lockedUntil: 0 };
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function safeEqual(left: string, right: string): boolean {
  return timingSafeEqual(digest(left), digest(right));
}

export function credentialsMatch(username: string, password: string): boolean {
  const usernameOk = safeEqual(username, MASTER_USERNAME);
  const passwordOk = safeEqual(password, MASTER_PASSWORD);
  return usernameOk && passwordOk;
}

export function isClaimLocked(state: ClaimAttemptState, now: number): boolean {
  return now < state.lockedUntil;
}

export function recordClaimFailure(state: ClaimAttemptState, now: number): ClaimAttemptState {
  const failures = state.failures + 1;
  if (failures >= MAX_CLAIM_FAILURES) {
    return { failures: 0, lockedUntil: now + CLAIM_LOCKOUT_MS };
  }
  return { failures, lockedUntil: state.lockedUntil };
}

export function recordClaimSuccess(): ClaimAttemptState {
  return createClaimAttemptState();
}

export function isCredentialField(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_CREDENTIAL_LENGTH;
}
