import { useCallback, useEffect, useState } from 'react';

export const SERVO_TRIM_LIMIT = 0.3;
export const SERVO_TRIM_STEP = 0.01;

const STORAGE_KEY = 'fpv-servo-trims';

export interface ServoTrims {
  steer: number;
  camYaw: number;
  camPitch: number;
}

const ZERO_TRIMS: ServoTrims = {
  steer: 0,
  camYaw: 0,
  camPitch: 0,
};

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

function clampTrim(value: number): number {
  return clamp(value, -SERVO_TRIM_LIMIT, SERVO_TRIM_LIMIT);
}

function readStoredTrims(): ServoTrims {
  if (typeof window === 'undefined') return ZERO_TRIMS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return ZERO_TRIMS;
    const parsed = JSON.parse(raw) as Partial<ServoTrims>;
    return {
      steer: clampTrim(typeof parsed.steer === 'number' ? parsed.steer : 0),
      camYaw: clampTrim(typeof parsed.camYaw === 'number' ? parsed.camYaw : 0),
      camPitch: clampTrim(typeof parsed.camPitch === 'number' ? parsed.camPitch : 0),
    };
  } catch {
    return ZERO_TRIMS;
  }
}

/**
 * Mix a -1..+1 control axis with trim so center maps to the trim offset
 * while full left/right still reach full servo travel.
 */
export function applyServoTrim(input: number, trim: number): number {
  const axis = clamp(input, -1, 1);
  const offset = clampTrim(trim);
  if (axis >= 0) {
    return offset + axis * (1 - offset);
  }
  return offset + axis * (1 + offset);
}

export function useServoTrims(): {
  trims: ServoTrims;
  nudgeTrim: (axis: keyof ServoTrims, direction: -1 | 1) => void;
  resetTrims: () => void;
} {
  const [trims, setTrims] = useState<ServoTrims>(readStoredTrims);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trims));
  }, [trims]);

  const nudgeTrim = useCallback((axis: keyof ServoTrims, direction: -1 | 1) => {
    setTrims((prev) => ({
      ...prev,
      [axis]: clampTrim(prev[axis] + direction * SERVO_TRIM_STEP),
    }));
  }, []);

  const resetTrims = useCallback(() => {
    setTrims(ZERO_TRIMS);
  }, []);

  return { trims, nudgeTrim, resetTrims };
}
