import { useCallback, useEffect, useState } from 'react';

/** Number of keyboard presses needed to move a servo from center to full travel. */
export const KEYBOARD_SERVO_STEPS = 5;

interface KeyboardState {
  forward: boolean;
  backward: boolean;
  brake: boolean;
  /** Steering position in discrete steps, -KEYBOARD_SERVO_STEPS..+KEYBOARD_SERVO_STEPS. */
  steerStep: number;
  camYawStep: number;
  camPitchStep: number;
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
      return { ...state, camPitchStep: clampStep(state.camPitchStep + 1) };
    case 'arrowdown':
      return { ...state, camPitchStep: clampStep(state.camPitchStep - 1) };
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

function isDriveActive(state: KeyboardState): boolean {
  return state.forward || state.backward || state.brake || state.steerStep !== 0;
}

/**
 * Keyboard input hook:
 *  - W/S hold to drive forward / reverse, Space brakes.
 *  - A/D step steering by 1/5 of full travel per press and keep that angle.
 *  - Arrow keys step the camera servos the same way.
 *
 * Servo keys ignore OS key-repeat so one physical press is one increment.
 * Drive and camera axes stay independent so the camera can pan while driving.
 */
export function useKeyboardControls(enabled: boolean = true): UseKeyboardControlsReturn {
  const [keys, setKeys] = useState<KeyboardState>(EMPTY_STATE);

  const reset = useCallback(() => {
    setKeys(EMPTY_STATE);
  }, []);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (!enabled) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    const key = event.key.toLowerCase();
    if (!isHoldKey(key) && !isServoKey(key)) return;

    // Stop arrows/space from scrolling, and WASD from triggering browser find/scroll.
    event.preventDefault();

    if (isServoKey(key)) {
      // One increment per physical press; ignore auto-repeat while held.
      if (event.repeat) return;
      setKeys((prev) => applyServoKey(prev, key));
      return;
    }

    setKeys((prev) => applyHoldKey(prev, key, true));
  }, [enabled]);

  const handleKeyUp = useCallback((event: KeyboardEvent) => {
    if (!enabled) return;
    const key = event.key.toLowerCase();
    if (!isHoldKey(key)) return;
    setKeys((prev) => applyHoldKey(prev, key, false));
  }, [enabled]);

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
    };
  }, [enabled, handleKeyDown, handleKeyUp, handleBlur, reset]);

  const steer = stepToAxis(keys.steerStep);
  const throttle = keys.forward === keys.backward ? 0 : keys.forward ? 1 : -1;
  const brake = keys.brake ? 1 : 0;
  const camYaw = stepToAxis(keys.camYawStep);
  const camPitch = stepToAxis(keys.camPitchStep);

  return {
    steer,
    throttle,
    brake,
    camYaw,
    camPitch,
    isActive: isDriveActive(keys),
    keys,
  };
}
