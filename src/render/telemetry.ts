import { IS_DEMO_BUILD } from '../core/buildTarget';

export type TelemetryEventName =
  | 'session_start'
  | 'heartbeat'
  | 'prologue_start'
  | 'prologue_end'
  | 'run_start'
  | 'battle_end'
  | 'run_end';

export interface TelemetryEventData {
  keeper?: string;
  mode?: string;
  act?: number;
  floor?: number;
  result?: string;
  killedBy?: string | null;
  durationSec?: number;
  ascension?: number;
}

const PID_KEY = 'emberlight_pid_v1';
let sessionStarted = false;
let heartbeatStarted = false;

function isTrackingEnabled(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (navigator.webdriver) return false;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '') return false;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('debug') === '1' || q.get('trailer') === '1') return false;
  } catch {
    // ignore URL parse error
  }
  return true;
}

function getOrCreatePlayerId(): string {
  try {
    const existing = window.localStorage.getItem(PID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(PID_KEY, generated);
    return generated;
  } catch {
    return `ephem_${Date.now().toString(36)}`;
  }
}

export function trackEvent(event: TelemetryEventName, data: TelemetryEventData = {}): void {
  if (!isTrackingEnabled()) return;
  try {
    const payload = JSON.stringify({
      playerId: getOrCreatePlayerId(),
      event,
      buildTarget: IS_DEMO_BUILD ? 'demo' : 'full',
      ...data,
    });
    void fetch('/api/track', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // never let telemetry affect gameplay
  }
}

export function initTelemetrySession(): void {
  if (!isTrackingEnabled()) return;
  if (!sessionStarted) {
    sessionStarted = true;
    trackEvent('session_start');
  }
  if (!heartbeatStarted) {
    heartbeatStarted = true;
    window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        trackEvent('heartbeat');
      }
    }, 120_000);
  }
}
