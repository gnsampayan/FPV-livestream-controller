import type { ServoTrims } from '../hooks/useServoTrims';

interface ServoTrimPanelProps {
  trims: ServoTrims;
  disabled?: boolean;
  onNudge: (axis: keyof ServoTrims, direction: -1 | 1) => void;
  onReset: () => void;
}

interface TrimRowProps {
  label: string;
  value: number;
  disabled: boolean;
  onNudge: (direction: -1 | 1) => void;
}

function formatTrim(value: number): string {
  const percent = Math.round(value * 100);
  if (percent > 0) return `+${percent}%`;
  return `${percent}%`;
}

function TrimRow({ label, value, disabled, onNudge }: TrimRowProps) {
  return (
    <div className="trim-row">
      <span className="trim-label">{label}</span>
      <button
        type="button"
        className="trim-btn"
        disabled={disabled}
        onClick={() => onNudge(-1)}
        aria-label={`${label} trim left`}
      >
        −
      </button>
      <span className="trim-value">{formatTrim(value)}</span>
      <button
        type="button"
        className="trim-btn"
        disabled={disabled}
        onClick={() => onNudge(1)}
        aria-label={`${label} trim right`}
      >
        +
      </button>
    </div>
  );
}

export function ServoTrimPanel({ trims, disabled = false, onNudge, onReset }: ServoTrimPanelProps) {
  return (
    <div className="p-3 space-y-2">
      <TrimRow
        label="Steer"
        value={trims.steer}
        disabled={disabled}
        onNudge={(direction) => onNudge('steer', direction)}
      />
      <TrimRow
        label="Cam Yaw"
        value={trims.camYaw}
        disabled={disabled}
        onNudge={(direction) => onNudge('camYaw', direction)}
      />
      <TrimRow
        label="Cam Pitch"
        value={trims.camPitch}
        disabled={disabled}
        onNudge={(direction) => onNudge('camPitch', direction)}
      />
      <button
        type="button"
        className="trim-reset"
        disabled={disabled}
        onClick={onReset}
      >
        RESET TRIMS
      </button>
      <p className="text-[10px] text-gray-600 text-center">
        Centered controls sit at the trim offset. Full left/right still reach full travel.
      </p>
    </div>
  );
}
