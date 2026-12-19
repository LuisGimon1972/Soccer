import { onBeforeUnmount, onMounted } from 'vue';
import { createEmptyInput } from '../game/soccer/soccerAi';
import type { GameMode, SoccerInputState } from '../game/soccer/soccerTypes';

export interface UseSoccerControlsOptions {
  getMode: () => GameMode;
  isMatchActive?: () => boolean;
  isInputBlocked?: () => boolean;
  onInputsChange: (p1: SoccerInputState, p2: SoccerInputState) => void;
}

const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function useSoccerControls({
  getMode,
  isMatchActive,
  isInputBlocked,
  onInputsChange,
}: UseSoccerControlsOptions) {
  const heldCodes = new Set<string>();

  let p1KickJustReleased = false;
  let p2KickJustReleased = false;
  let p1PassJustPressed = false;
  let p2PassJustPressed = false;
  let p1SwitchPlayer = false;
  let p2SwitchPlayer = false;

  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchSprint = false;
  let touchKickHeld = false;
  let touchPassJustPressed = false;

  function buildP1Input(): SoccerInputState {
    const mode = getMode();
    const isPve = mode === 'pve';

    const keyX = (heldCodes.has('KeyD') ? 1 : 0) - (heldCodes.has('KeyA') ? 1 : 0);
    const keyY = (heldCodes.has('KeyS') ? 1 : 0) - (heldCodes.has('KeyW') ? 1 : 0);

    const arrowX = isPve
      ? (heldCodes.has('ArrowRight') ? 1 : 0) - (heldCodes.has('ArrowLeft') ? 1 : 0)
      : 0;
    const arrowY = isPve
      ? (heldCodes.has('ArrowDown') ? 1 : 0) - (heldCodes.has('ArrowUp') ? 1 : 0)
      : 0;

    const moveX = Math.max(-1, Math.min(1, keyX + arrowX + touchMoveX));
    const moveY = Math.max(-1, Math.min(1, keyY + arrowY + touchMoveY));

    const sprintKey = heldCodes.has('ShiftLeft');

    return {
      moveX,
      moveY,
      sprint: sprintKey || touchSprint,
      kickHeld: heldCodes.has('Space') || touchKickHeld,
      kickJustReleased: p1KickJustReleased,
      passJustPressed: p1PassJustPressed || touchPassJustPressed,
      switchPlayer: p1SwitchPlayer,
    };
  }

  function buildP2Input(): SoccerInputState {
    if (getMode() !== 'pvp') {
      return createEmptyInput();
    }

    const moveX = (heldCodes.has('ArrowRight') ? 1 : 0) - (heldCodes.has('ArrowLeft') ? 1 : 0);
    const moveY = (heldCodes.has('ArrowDown') ? 1 : 0) - (heldCodes.has('ArrowUp') ? 1 : 0);

    return {
      moveX,
      moveY,
      sprint: heldCodes.has('ShiftRight'),
      kickHeld: heldCodes.has('Enter'),
      kickJustReleased: p2KickJustReleased,
      passJustPressed: p2PassJustPressed,
      switchPlayer: p2SwitchPlayer,
    };
  }

  function emitNow(): void {
    const p1 = buildP1Input();
    const p2 = buildP2Input();
    onInputsChange(p1, p2);

    p1KickJustReleased = false;
    p2KickJustReleased = false;
    p1PassJustPressed = false;
    p2PassJustPressed = false;
    p1SwitchPlayer = false;
    p2SwitchPlayer = false;
    touchPassJustPressed = false;
  }

  function resetAllInputs(): void {
    const hadSpace = heldCodes.has('Space');
    const hadEnter = heldCodes.has('Enter');
    const hadTouchKick = touchKickHeld;

    heldCodes.clear();
    touchMoveX = 0;
    touchMoveY = 0;
    touchSprint = false;
    touchKickHeld = false;
    touchPassJustPressed = false;

    if (hadSpace || hadTouchKick) p1KickJustReleased = true;
    if (hadEnter) p2KickJustReleased = true;

    emitNow();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (isEditableTarget(event.target)) return;

    if (isInputBlocked?.()) {
      if (PREVENT_DEFAULT_CODES.has(event.code)) {
        event.preventDefault();
      }
      return;
    }

    if (event.metaKey || event.altKey) return;

    const activeMatch = isMatchActive ? isMatchActive() : true;
    if (activeMatch && PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }

    const wasAlreadyPressed = heldCodes.has(event.code) || event.repeat;
    heldCodes.add(event.code);

    if (!wasAlreadyPressed) {
      const mode = getMode();

      if (event.code === 'KeyQ' || event.code === 'KeyE') {
        p1SwitchPlayer = true;
      }
      if (event.code === 'KeyX' || event.code === 'KeyC') {
        p1PassJustPressed = true;
      }
      if (event.code === 'ShiftRight' && mode === 'pve') {
        p1PassJustPressed = true;
      }
      if (event.code === 'ControlLeft' || event.code === 'ControlRight') {
        if (mode === 'pve' || event.code === 'ControlLeft') {
          p1SwitchPlayer = true;
        } else {
          p2SwitchPlayer = true;
        }
      }
      if (event.code === 'Slash') {
        p2SwitchPlayer = true;
      }
      if (event.code === 'Period' || event.code === 'KeyM') {
        p2PassJustPressed = true;
      }
    }

    emitNow();
  }

  function handleKeyUp(event: KeyboardEvent): void {
    if (isEditableTarget(event.target)) return;

    if (isInputBlocked?.()) {
      if (PREVENT_DEFAULT_CODES.has(event.code)) {
        event.preventDefault();
      }
      return;
    }

    const activeMatch = isMatchActive ? isMatchActive() : true;
    if (activeMatch && PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }

    const wasPressed = heldCodes.delete(event.code);

    if (event.code === 'Space' && wasPressed) {
      p1KickJustReleased = true;
    }
    if (event.code === 'Enter' && wasPressed) {
      p2KickJustReleased = true;
    }

    emitNow();
  }

  function handleVisibilityChange(): void {
    if (document.hidden) {
      resetAllInputs();
    }
  }

  function setTouchDirection(x: number, y: number): void {
    if (isInputBlocked?.()) return;
    touchMoveX = Math.max(-1, Math.min(1, x));
    touchMoveY = Math.max(-1, Math.min(1, y));
    emitNow();
  }

  function setTouchSprint(active: boolean): void {
    if (isInputBlocked?.()) return;
    touchSprint = active;
    emitNow();
  }

  function setTouchKickHeld(held: boolean): void {
    if (isInputBlocked?.()) return;
    const wasHeld = touchKickHeld;
    touchKickHeld = held;
    if (wasHeld && !held) {
      p1KickJustReleased = true;
    }
    emitNow();
  }

  function triggerTouchPass(): void {
    if (isInputBlocked?.()) return;
    touchPassJustPressed = true;
    emitNow();
  }

  function triggerTouchSwitch(): void {
    if (isInputBlocked?.()) return;
    p1SwitchPlayer = true;
    emitNow();
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp, { passive: false });
    window.addEventListener('blur', resetAllInputs);
    document.addEventListener('visibilitychange', handleVisibilityChange);
  });

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', resetAllInputs);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    heldCodes.clear();
  });

  return {
    emitNow,
    resetAllInputs,
    setTouchDirection,
    setTouchSprint,
    setTouchKickHeld,
    triggerTouchPass,
    triggerTouchSwitch,
  };
}
