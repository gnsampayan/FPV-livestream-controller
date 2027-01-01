import { useCallback, useEffect, useRef, useState } from 'react';

/** Number of keyboard presses needed to move a servo from center to full travel. */
export const KEYBOARD_SERVO_STEPS = 5;

/** Wait after the first servo step before hold-to-repeat begins. */
const SERVO_HOLD_DELAY_MS = 350;
/** Interval between extra servo steps while a servo key stays held. */
const SERVO_HOLD_INTERVAL_MS = 180;

/** Reduced throttle used for a tap or the start of a hold. */
export const KEYBOARD_NUDGE_THROTTLE = 0.3;
/** How long W/S must stay down before throttle goes to full. */
const DRIVE_HOLD_TO_FULL_MS = 250;
/** Minimum slow pulse so a quick tap still creeps the car a little. */
const DRIVE_MIN_NUDGE_MS = 150;

type DriveMode = 'idle' | 'nudge' | 'full';
type DriveSign = -1 | 0 | 1;

interface KeyboardState {
  forward: boolean;
  backward: boolean;
  brake: boolean;
  /** Steering position in discrete steps, -KEYBOARD_SERVO_STEPS..+KEYBOARD_SERVO_STEPS. */
  steerStep: number;
  camYawStep: number;
  camPitchStep: number;
  driveMode: DriveMode;
  driveSign: DriveSign;
}

interface UseKeyboardControlsReturn {
  steer: number;    // -1..+1
  throttle: number; // -1..+1
  brake: number;    //  0..+1
  camYaw: number;   // -1..+1
  camPitch: number; // -1..+1
  isActive: boolean;
  keys: KeyboardState;
}

const EMPTY_STATE: KeyboardState = {
  forward: false,
  backward: false,
  brake: false,
  steerStep: 0,
  camYawStep: 0,
  camPitchStep: 0,
  driveMode: 'idle',
  driveSign: 0,
};

function clampStep(step: number): number {
  return Math.max(-KEYBOARD_SERVO_STEPS, Math.min(KEYBOARD_SERVO_STEPS, step));
}

function stepToAxis(step: number): number {
  return clampStep(step) / KEYBOARD_SERVO_STEPS;
}

function isHoldKey(key: string): boolean {
  return key === 'w' || key === 's' || key === ' ';
}

function isDriveKey(key: string): boolean {
  return key === 'w' || key === 's';
}

function isServoKey(key: string): boolean {
  return (
    key === 'a' ||
    key === 'd' ||
    key === 'arrowup' ||
    key === 'arrowdown' ||
    key === 'arrowleft' ||
    key === 'arrowright'
  );
}

function applyServoKey(state: KeyboardState, key: string): KeyboardState {
  switch (key) {
    case 'a':
      return { ...state, steerStep: clampStep(state.steerStep - 1) };
    case 'd':
      return { ...state, steerStep: clampStep(state.steerStep + 1) };
    case 'arrowleft':
      return { ...state, camYawStep: clampStep(state.camYawStep - 1) };
    case 'arrowright':
      return { ...state, camYawStep: clampStep(state.camYawStep + 1) };
    case 'arrowup':
      // Hardware pitch travel is reversed, so ArrowUp steps the negative axis.
      return { ...state, camPitchStep: clampStep(state.camPitchStep - 1) };
    case 'arrowdown':
      return { ...state, camPitchStep: clampStep(state.camPitchStep + 1) };
    default:
      return state;
  }
}

function applyHoldKey(state: KeyboardState, key: string, pressed: boolean): KeyboardState {
  switch (key) {
    case 'w':
      return state.forward === pressed ? state : { ...state, forward: pressed };
    case 's':
      return state.backward === pressed ? state : { ...state, backward: pressed };
    case ' ':
      return state.brake === pressed ? state : { ...state, brake: pressed };
    default:
      return state;
  }
}

function heldDriveSign(state: KeyboardState): DriveSign {
  if (state.forward === state.backward) return 0;
  return state.forward ? 1 : -1;
}

function throttleFromDrive(mode: DriveMode, sign: DriveSign): number {
  if (mode === 'idle' || sign === 0) return 0;
  const magnitude = mode === 'full' ? 1 : KEYBOARD_NUDGE_THROTTLE;
  return sign * magnitude;
}

function isKeyboardActive(state: KeyboardState): boolean {
  return (
    state.forward ||
    state.backward ||
    state.brake ||
    state.steerStep !== 0 ||
    state.camYawStep !== 0 ||
    state.camPitchStep !== 0 ||
    state.driveMode !== 'idle'
  );
}

/**
 * Keyboard input hook:
 *  - W/S tap for a short slow nudge; hold past a short delay for full throttle.
 *  - Space brakes.
 *  - A/D step steering by 1/5 of full travel; the commanded angle stays until changed.
 *  - Arrow keys step the camera servos the same way.
 *  - Holding a servo key keeps stepping after a short delay.
 *  - Step 0 commands servo center; step ±5 commands full travel.
 *
 * Drive and camera axes stay independent so the camera can pan while driving.
 */
export function useKeyboardControls(enabled: boolean = true): UseKeyboardControlsReturn {
  const [keys, setKeys] = useState<KeyboardState>(EMPTY_STATE);
  const keysRef = useRef<KeyboardState>(EMPTY_STATE);
  const heldServoKeysRef = useRef<Set<string>>(new Set());
  const holdDelayTimerRef = useRef<number | null>(null);
  const holdIntervalTimerRef = useRef<number | null>(null);
  const driveHoldTimerRef = useRef<number | null>(null);
  const driveNudgeTimerRef = useRef<number | null>(null);
  const driveStartedAtRef = useRef<number>(0);
  const forwardPressedAtRef = useRef<number>(0);
  const backwardPressedAtRef = useRef<number>(0);

  const commitKeys = useCallback((updater: (prev: KeyboardState) => KeyboardState) => {
    const next = updater(keysRef.current);
    keysRef.current = next;
    setKeys(next);
  }, []);

  const clearServoHoldTimers = useCallback(() => {
    if (holdDelayTimerRef.current !== null) {
      window.clearTimeout(holdDelayTimerRef.current);
      holdDelayTimerRef.current = null;
    }
    if (holdIntervalTimerRef.current !== null) {
      window.clearInterval(holdIntervalTimerRef.current);
      holdIntervalTimerRef.current = null;
    }
  }, []);

  const clearDriveTimers = useCallback(() => {
    if (driveHoldTimerRef.current !== null) {
      window.clearTimeout(driveHoldTimerRef.current);
      driveHoldTimerRef.current = null;
    }
    if (driveNudgeTimerRef.current !== null) {
      window.clearTimeout(driveNudgeTimerRef.current);
      driveNudgeTimerRef.current = null;
    }
  }, []);

  const applyHeldServoSteps = useCallback(() => {
    if (heldServoKeysRef.current.size === 0) return;
    commitKeys((prev) => {
      let next = prev;
      heldServoKeysRef.current.forEach((heldKey) => {
        next = applyServoKey(next, heldKey);
      });
      return next;
    });
  }, [commitKeys]);

  const startServoHoldRepeat = useCallback(() => {
    if (holdDelayTimerRef.current !== null || holdIntervalTimerRef.current !== null) {
      return;
    }
    holdDelayTimerRef.current = window.setTimeout(() => {
      holdDelayTimerRef.current = null;
      applyHeldServoSteps();
      holdIntervalTimerRef.current = window.setInterval(applyHeldServoSteps, SERVO_HOLD_INTERVAL_MS);
    }, SERVO_HOLD_DELAY_MS);
  }, [applyHeldServoSteps]);

  const stopServoHoldIfIdle = useCallback(() => {
    if (heldServoKeysRef.current.size === 0) {
      clearServoHoldTimers();
    }
  }, [clearServoHoldTimers]);

  const setDriveOutput = useCallback((mode: DriveMode, sign: DriveSign) => {
    commitKeys((prev) => {
      if (prev.driveMode === mode && prev.driveSign === sign) return prev;
      return { ...prev, driveMode: mode, driveSign: sign };
    });
  }, [commitKeys]);

  const stopDrive = useCallback(() => {
    clearDriveTimers();
    driveStartedAtRef.current = 0;
    setDriveOutput('idle', 0);
  }, [clearDriveTimers, setDriveOutput]);

  const scheduleHoldToFull = useCallback((sign: DriveSign, delayMs: number) => {
    if (driveHoldTimerRef.current !== null) {
      window.clearTimeout(driveHoldTimerRef.current);
    }
    driveHoldTimerRef.current = window.setTimeout(() => {
      driveHoldTimerRef.current = null;
      const heldSign = heldDriveSign(keysRef.current);
      if (heldSign !== sign) return;
      setDriveOutput('full', sign);
    }, delayMs);
  }, [setDriveOutput]);

  const beginDrive = useCallback((sign: DriveSign, alreadyHeldMs: number) => {
    if (sign === 0) {
      stopDrive();
      return;
    }

    clearDriveTimers();
    const now = Date.now();
    driveStartedAtRef.current = now - alreadyHeldMs;

    if (alreadyHeldMs >= DRIVE_HOLD_TO_FULL_MS) {
      setDriveOutput('full', sign);
      return;
    }

    setDriveOutput('nudge', sign);
    scheduleHoldToFull(sign, DRIVE_HOLD_TO_FULL_MS - alreadyHeldMs);
  }, [clearDriveTimers, scheduleHoldToFull, setDriveOutput, stopDrive]);

  const finishDriveRelease = useCallback((releasedSign: DriveSign) => {
    const remainingSign = heldDriveSign(keysRef.current);
    if (remainingSign !== 0) {
      const pressedAt = remainingSign === 1 ? forwardPressedAtRef.current : backwardPressedAtRef.current;
      beginDrive(remainingSign, Math.max(0, Date.now() - pressedAt));
      return;
    }

    const current = keysRef.current;
    if (current.driveMode === 'full' || current.driveSign !== releasedSign) {
      stopDrive();
      return;
    }

    const elapsed = driveStartedAtRef.current === 0 ? DRIVE_MIN_NUDGE_MS : Date.now() - driveStartedAtRef.current;
    if (current.driveMode === 'nudge' && elapsed < DRIVE_MIN_NUDGE_MS) {
      if (driveHoldTimerRef.current !== null) {
        window.clearTimeout(driveHoldTimerRef.current);
        driveHoldTimerRef.current = null;
      }
      driveNudgeTimerRef.current = window.setTimeout(() => {
        driveNudgeTimerRef.current = null;
        if (heldDriveSign(keysRef.current) === 0) {
          stopDrive();
        }
      }, DRIVE_MIN_NUDGE_MS - elapsed);
      return;
    }

    stopDrive();
  }, [beginDrive, stopDrive]);

  const reset = useCallback(() => {
    heldServoKeysRef.current.clear();
    clearServoHoldTimers();
    clearDriveTimers();
    driveStartedAtRef.current = 0;
    forwardPressedAtRef.current = 0;
    backwardPressedAtRef.current = 0;
    keysRef.current = EMPTY_STATE;
    setKeys(EMPTY_STATE);
  }, [clearDriveTimers, clearServoHoldTimers]);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (!enabled) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    const key = event.key.toLowerCase();
    if (!isHoldKey(key) && !isServoKey(key)) return;

    event.preventDefault();

    if (isServoKey(key)) {
      if (event.repeat) return;
      if (heldServoKeysRef.current.has(key)) return;
      heldServoKeysRef.current.add(key);
      commitKeys((prev) => applyServoKey(prev, key));
      startServoHoldRepeat();
      return;
    }

    if (event.repeat) return;

    if (isDriveKey(key)) {
      const now = Date.now();
      if (key === 'w') forwardPressedAtRef.current = now;
      if (key === 's') backwardPressedAtRef.current = now;
    }

    commitKeys((prev) => applyHoldKey(prev, key, true));

    if (isDriveKey(key)) {
      const nextSign = key === 'w' ? 1 : -1;
      const otherHeld = key === 'w' ? keysRef.current.backward : keysRef.current.forward;
      if (otherHeld) {
        stopDrive();
        return;
      }
      beginDrive(nextSign, 0);
    }
  }, [beginDrive, commitKeys, enabled, startServoHoldRepeat, stopDrive]);

  const handleKeyUp = useCallback((event: KeyboardEvent) => {
    if (!enabled) return;
    const key = event.key.toLowerCase();
    if (isServoKey(key)) {
      heldServoKeysRef.current.delete(key);
      stopServoHoldIfIdle();
      return;
    }
    if (!isHoldKey(key)) return;

    commitKeys((prev) => applyHoldKey(prev, key, false));

    if (isDriveKey(key)) {
      finishDriveRelease(key === 'w' ? 1 : -1);
    }
  }, [commitKeys, enabled, finishDriveRelease, stopServoHoldIfIdle]);

  const handleBlur = useCallback(() => {
    reset();
  }, [reset]);

  useEffect(() => {
    if (!enabled) {
      reset();
      return;
    }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      heldServoKeysRef.current.clear();
      clearServoHoldTimers();
      clearDriveTimers();
    };
  }, [enabled, handleKeyDown, handleKeyUp, handleBlur, reset, clearServoHoldTimers, clearDriveTimers]);

  const steer = stepToAxis(keys.steerStep);
  const throttle = throttleFromDrive(keys.driveMode, keys.driveSign);
  const brake = keys.brake ? 1 : 0;
  const camYaw = stepToAxis(keys.camYawStep);
  const camPitch = stepToAxis(keys.camPitchStep);

  return {
    steer,
    throttle,
    brake,
    camYaw,
    camPitch,
    isActive: isKeyboardActive(keys),
    keys,
  };
}
