import { useState, useEffect, useRef, useCallback } from 'react';
import type {
  ControlCommand,
  AuthMessage,
  ClaimControlMessage,
  ReleaseControlMessage,
  ServerMessage,
  StatusMessage,
  TelemetryMessage,
  ConnectionState
} from '../types';

// A control message is ~100 bytes; more than a few queued means the uplink
// cannot keep up and new commands should replace, not extend, the backlog.
const MAX_BUFFERED_BYTES = 512;

interface UseControlSocketOptions {
  url: string;
  token: string;
  onStatus?: (status: StatusMessage) => void;
  onTelemetry?: (telemetry: TelemetryMessage) => void;
  onError?: (error: string) => void;
}

interface UseControlSocketReturn {
  connectionState: ConnectionState;
  piConnected: boolean;
  browserClients: number;
  isController: boolean;
  controllerPresent: boolean;
  claimPending: boolean;
  claimError: string | null;
  sendControl: (
    steer: number,
    throttle: number,
    brake?: number,
    camYaw?: number,
    camPitch?: number,
    /** Bypass the backlog guard. Use for safety commands (e.g. stop). */
    force?: boolean
  ) => void;
  claimControl: (username: string, password: string) => void;
  releaseControl: () => void;
  connect: () => void;
  disconnect: () => void;
}

export function useControlSocket({
  url,
  token,
  onStatus,
  onTelemetry,
  onError
}: UseControlSocketOptions): UseControlSocketReturn {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [piConnected, setPiConnected] = useState(false);
  const [browserClients, setBrowserClients] = useState(0);
  const [isController, setIsController] = useState(false);
  const [controllerPresent, setControllerPresent] = useState(false);
  const [claimPending, setClaimPending] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const reconnectAttempts = useRef(0);
  const isControllerRef = useRef(false);

  const setControllerState = useCallback((next: boolean) => {
    isControllerRef.current = next;
    setIsController(next);
  }, []);

  const clearReconnectTimeout = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
  }, []);

  const scheduleReconnect = useCallback(() => {
    clearReconnectTimeout();
    const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 30000);
    reconnectAttempts.current++;

    reconnectTimeoutRef.current = window.setTimeout(() => {
      if (connectionState !== 'connected') {
        connect();
      }
    }, delay);
  }, [connectionState, clearReconnectTimeout]);

  const connect = useCallback(() => {
    // Bail if we already have an OPEN or CONNECTING socket. Without the
    // CONNECTING check a second connect() call during the handshake would
    // open a duplicate socket, overwrite wsRef.current, and leave the first
    // one to die with code 1006 (which is what produces the "first attempt
    // fails, retry succeeds" symptom we were seeing in the UI).
    const existing = wsRef.current;
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      return;
    }

    setConnectionState('connecting');

    try {
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('[Control] WebSocket connected');
        reconnectAttempts.current = 0;

        // Send authentication. Every browser starts as a viewer.
        const authMsg: AuthMessage = {
          type: 'auth',
          token,
          clientType: 'browser'
        };
        ws.send(JSON.stringify(authMsg));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as ServerMessage;

          switch (msg.type) {
            case 'auth_success':
              setConnectionState('connected');
              setControllerState(false);
              setClaimPending(false);
              console.log('[Control] Authenticated as viewer');
              break;

            case 'status':
              setPiConnected(msg.piConnected);
              setBrowserClients(msg.browserClients);
              setControllerPresent(msg.controllerPresent === true);
              if (msg.youAreController !== undefined) {
                setControllerState(msg.youAreController);
              }
              onStatus?.(msg);
              break;

            case 'telemetry':
              onTelemetry?.(msg);
              break;

            case 'control_granted':
              setControllerState(true);
              setControllerPresent(true);
              setClaimPending(false);
              setClaimError(null);
              break;

            case 'control_denied':
              setControllerState(false);
              setClaimPending(false);
              setClaimError(msg.reason);
              break;

            case 'control_released':
              setControllerState(false);
              setClaimPending(false);
              break;

            case 'error':
              console.error('[Control] Server error:', msg.message);
              onError?.(msg.message);
              break;
          }
        } catch (e) {
          console.error('[Control] Failed to parse message:', e);
        }
      };

      ws.onerror = (error) => {
        console.error('[Control] WebSocket error:', error);
        setConnectionState('error');
      };

      ws.onclose = (event) => {
        console.log('[Control] WebSocket closed:', event.code, event.reason);
        setConnectionState('disconnected');
        setPiConnected(false);
        setControllerState(false);
        setControllerPresent(false);
        setClaimPending(false);
        wsRef.current = null;

        // Auto-reconnect unless intentionally closed
        if (event.code !== 1000) {
          scheduleReconnect();
        }
      };
    } catch (error) {
      console.error('[Control] Failed to connect:', error);
      setConnectionState('error');
      scheduleReconnect();
    }
  }, [url, token, onStatus, onTelemetry, onError, scheduleReconnect, setControllerState]);

  const disconnect = useCallback(() => {
    clearReconnectTimeout();
    if (wsRef.current) {
      wsRef.current.close(1000, 'User disconnect');
      wsRef.current = null;
    }
    setConnectionState('disconnected');
    setControllerState(false);
    setControllerPresent(false);
  }, [clearReconnectTimeout, setControllerState]);

  const sendControl = useCallback((
    steer: number,
    throttle: number,
    brake?: number,
    camYaw?: number,
    camPitch?: number,
    force = false
  ) => {
    const socket = wsRef.current;
    if (socket?.readyState !== WebSocket.OPEN || !isControllerRef.current) {
      return;
    }

    // Latest state wins: if earlier commands are still queued in the socket
    // (slow uplink), skip this one instead of piling more behind them. The
    // next tick carries fresher input, and a deep queue would otherwise be
    // delivered late as a burst of stale steering. Safety commands (force)
    // are always sent.
    if (!force && socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      return;
    }

    const command: ControlCommand = {
      type: 'control',
      timestamp: Date.now(),
      steer: Math.max(-1, Math.min(1, steer)),
      throttle: Math.max(-1, Math.min(1, throttle)),
      brake: brake !== undefined ? Math.max(0, Math.min(1, brake)) : undefined,
      camYaw: camYaw !== undefined ? Math.max(-1, Math.min(1, camYaw)) : undefined,
      camPitch: camPitch !== undefined ? Math.max(-1, Math.min(1, camPitch)) : undefined,
    };

    socket.send(JSON.stringify(command));
  }, []);

  const claimControl = useCallback((username: string, password: string) => {
    const socket = wsRef.current;
    if (socket?.readyState !== WebSocket.OPEN) {
      setClaimError('Not connected to the control relay.');
      return;
    }

    const message: ClaimControlMessage = {
      type: 'claim_control',
      username,
      password,
    };
    setClaimPending(true);
    setClaimError(null);
    socket.send(JSON.stringify(message));
  }, []);

  const releaseControl = useCallback(() => {
    const socket = wsRef.current;
    if (socket?.readyState !== WebSocket.OPEN) {
      return;
    }
    const message: ReleaseControlMessage = { type: 'release_control' };
    socket.send(JSON.stringify(message));
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearReconnectTimeout();
      if (wsRef.current) {
        wsRef.current.close(1000, 'Component unmount');
      }
    };
  }, [clearReconnectTimeout]);

  return {
    connectionState,
    piConnected,
    browserClients,
    isController,
    controllerPresent,
    claimPending,
    claimError,
    sendControl,
    claimControl,
    releaseControl,
    connect,
    disconnect
  };
}
