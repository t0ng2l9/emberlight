import type Phaser from 'phaser';

export type InputMode = 'mouse' | 'touch' | 'gamepad';

type InputModeListener = (mode: InputMode) => void;

let currentMode: InputMode = 'mouse';
let globalAttached = false;
const listeners = new Set<InputModeListener>();

function notify(next: InputMode): void {
  if (next === currentMode) return;
  currentMode = next;
  for (const fn of listeners) {
    fn(currentMode);
  }
}

export function attachGlobalInputModeDetector(): void {
  if (globalAttached || typeof window === 'undefined') return;
  globalAttached = true;

  if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && window.matchMedia?.('(pointer: coarse)').matches) {
    currentMode = 'touch';
  }

  window.addEventListener(
    'pointerdown',
    (ev: PointerEvent) => {
      if (ev.pointerType === 'touch') {
        notify('touch');
      } else if (ev.pointerType === 'mouse' || ev.pointerType === 'pen') {
        notify('mouse');
      }
    },
    { passive: true },
  );

  window.addEventListener(
    'touchstart',
    () => {
      notify('touch');
    },
    { passive: true },
  );
}

export function getInputMode(): InputMode {
  return currentMode;
}

export function setInputMode(mode: InputMode): void {
  notify(mode);
}

export function isTouchInputMode(): boolean {
  return currentMode === 'touch';
}

export function isTouchPointer(ptr: Phaser.Input.Pointer): boolean {
  const raw = ptr.event as PointerEvent | TouchEvent | undefined;
  if (raw && 'pointerType' in raw) {
    if (raw.pointerType === 'touch') {
      notify('touch');
      return true;
    }
    if (raw.pointerType === 'mouse' || raw.pointerType === 'pen') {
      notify('mouse');
      return false;
    }
  }
  if (ptr.wasTouch) {
    notify('touch');
    return true;
  }
  return currentMode === 'touch';
}

export function subscribeInputMode(listener: InputModeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
