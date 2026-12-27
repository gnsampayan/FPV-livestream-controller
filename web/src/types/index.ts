// Control command sent to the Pi
export interface ControlCommand {
  type: 'control';
  timestamp: number;
  steer: number;     // -1 (full left) to 1 (full right)
  throttle: number;  // -1 (full reverse) to 1 (full forward)
  brake?: number;    //  0 to 1 (optional)
  camYaw?: number;   // -1 (full left)  to 1 (full right)
  camPitch?: number; // -1 (full down)  to 1 (full up)
}

// Arduino link health published by the Pi daemon in telemetry
export interface ArduinoLink {
  framesSinceBoot: number;
  failsafeActive: boolean;
  linkAgeMs: number | null;
}

// Authentication message
export interface AuthMessage {
  type: 'auth';
  token: string;
  clientType: 'browser';
}

export interface ClaimControlMessage {
  type: 'claim_control';
  username: string;
  password: string;
}

export interface ReleaseControlMessage {
  type: 'release_control';
}

// Status update from server
export interface StatusMessage {
  type: 'status';
  piConnected: boolean;
  browserClients: number;
  latency?: number;
  controllerPresent?: boolean;
  youAreController?: boolean;
}

// Telemetry from Pi
export interface TelemetryMessage {
  type: 'telemetry';
  timestamp: number;
  cpuTemp?: number;
  battery?: number;
  /** Pi Wi-Fi signal level in dBm (absent when the Pi is on LTE/Ethernet). */
  rssi?: number;
  /** Relay <-> Pi round-trip time in ms; null until the first echo arrives. */
  rttMs?: number | null;
  /** Raspberry Pi firmware throttle bitfield (see THROTTLE_* masks). */
  throttledFlags?: number;
  arduino?: ArduinoLink;
}

// Bits of TelemetryMessage.throttledFlags ("vcgencmd get_throttled").
export const THROTTLE_UNDERVOLTAGE_NOW = 0x1;
export const THROTTLE_FREQ_CAPPED_NOW = 0x2;
export const THROTTLE_THROTTLED_NOW = 0x4;
export const THROTTLE_SOFT_TEMP_LIMIT_NOW = 0x8;
export const THROTTLE_ACTIVE_MASK =
  THROTTLE_UNDERVOLTAGE_NOW |
  THROTTLE_FREQ_CAPPED_NOW |
  THROTTLE_THROTTLED_NOW |
  THROTTLE_SOFT_TEMP_LIMIT_NOW;

// Error message
export interface ErrorMessage {
  type: 'error';
  message: string;
}

// Auth success message
export interface AuthSuccessMessage {
  type: 'auth_success';
}

export interface ControlGrantedMessage {
  type: 'control_granted';
}

export interface ControlDeniedMessage {
  type: 'control_denied';
  reason: string;
}

export interface ControlReleasedMessage {
  type: 'control_released';
}

// Union type for all incoming messages
export type ServerMessage =
  | StatusMessage
  | TelemetryMessage
  | ErrorMessage
  | AuthSuccessMessage
  | ControlGrantedMessage
  | ControlDeniedMessage
  | ControlReleasedMessage;

// Connection state
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

// Janus session types
export interface JanusSession {
  destroy: () => void;
  attach: (options: JanusPluginOptions) => void;
}

export interface JanusPluginOptions {
  plugin: string;
  opaqueId?: string;
  success: (pluginHandle: JanusPluginHandle) => void;
  error: (error: string) => void;
  onmessage: (msg: JanusMessage, jsep?: RTCSessionDescriptionInit) => void;
  onremotetrack: (track: MediaStreamTrack, mid: string, on: boolean) => void;
  oncleanup: () => void;
}

export interface JanusPluginHandle {
  send: (params: { message: Record<string, unknown>; jsep?: RTCSessionDescriptionInit }) => void;
  createAnswer: (params: {
    jsep: RTCSessionDescriptionInit;
    media: { audioSend: boolean; videoSend: boolean };
    success: (jsep: RTCSessionDescriptionInit) => void;
    error: (error: string) => void;
  }) => void;
  detach: () => void;
}

export interface JanusMessage {
  streaming?: string;
  result?: {
    status?: string;
  };
  error?: string;
}

