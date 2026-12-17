export type GameAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'shot'
  | 'bomb'
  | 'focus'
  | 'pause'
  | 'skip';

const DEFAULT_BINDINGS: Record<GameAction, string[]> = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  shot: ['KeyZ', 'Enter', 'Space'],
  bomb: ['KeyX', 'Backspace'],
  focus: ['ShiftLeft', 'ShiftRight'],
  pause: ['Escape', 'KeyP'],
  skip: ['ControlLeft', 'ControlRight'],
};

export class InputManager {
  private keysDown = new Set<string>();
  private pendingPresses = new Set<string>();
  private virtualHeld = new Set<GameAction>();
  private virtualPulse = new Set<GameAction>();
  private prevState: Record<GameAction, boolean> = this.emptyState();
  private currState: Record<GameAction, boolean> = this.emptyState();
  private holdFrames: Record<GameAction, number> = this.emptyHold();
  private onFirstGesture?: () => void;

  // Mobile relative drag delta (in logical playfield pixels)
  private touchDx = 0;
  private touchDy = 0;
  autoShotEnabled = false;

  constructor(onFirstGesture?: () => void) {
    this.onFirstGesture = onFirstGesture;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pointerdown', this.handlePointer);
    window.addEventListener('touchstart', this.handlePointer, { passive: true });
  }

  private emptyState(): Record<GameAction, boolean> {
    return {
      up: false,
      down: false,
      left: false,
      right: false,
      shot: false,
      bomb: false,
      focus: false,
      pause: false,
      skip: false,
    };
  }

  private emptyHold(): Record<GameAction, number> {
    return {
      up: 0,
      down: 0,
      left: 0,
      right: 0,
      shot: 0,
      bomb: 0,
      focus: 0,
      pause: 0,
      skip: 0,
    };
  }

  private handlePointer = (): void => {
    this.onFirstGesture?.();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.onFirstGesture?.();
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    this.keysDown.add(e.code);
    this.pendingPresses.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keysDown.clear();
    this.virtualHeld.clear();
  };

  setVirtualAction(act: GameAction, active: boolean): void {
    this.onFirstGesture?.();
    if (active) {
      this.virtualHeld.add(act);
      this.virtualPulse.add(act);
    } else {
      this.virtualHeld.delete(act);
    }
  }

  pulseVirtualAction(act: GameAction): void {
    this.onFirstGesture?.();
    this.virtualPulse.add(act);
  }

  addTouchDelta(dx: number, dy: number): void {
    this.touchDx += dx;
    this.touchDy += dy;
  }

  consumeTouchDelta(): { dx: number; dy: number } {
    const dx = this.touchDx;
    const dy = this.touchDy;
    this.touchDx = 0;
    this.touchDy = 0;
    return { dx, dy };
  }

  poll(): void {
    const actions: GameAction[] = [
      'up',
      'down',
      'left',
      'right',
      'shot',
      'bomb',
      'focus',
      'pause',
      'skip',
    ];
    for (const act of actions) {
      this.prevState[act] = this.currState[act];
      let pressed =
        DEFAULT_BINDINGS[act].some((code) => this.keysDown.has(code) || this.pendingPresses.has(code)) ||
        this.virtualHeld.has(act) ||
        this.virtualPulse.has(act);

      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads[0];
      if (pad && !pressed) {
        if (act === 'up') pressed = pad.axes[1] < -0.45 || !!pad.buttons[12]?.pressed;
        if (act === 'down') pressed = pad.axes[1] > 0.45 || !!pad.buttons[13]?.pressed;
        if (act === 'left') pressed = pad.axes[0] < -0.45 || !!pad.buttons[14]?.pressed;
        if (act === 'right') pressed = pad.axes[0] > 0.45 || !!pad.buttons[15]?.pressed;
        if (act === 'shot') pressed = !!pad.buttons[0]?.pressed;
        if (act === 'bomb') pressed = !!pad.buttons[1]?.pressed || !!pad.buttons[2]?.pressed;
        if (act === 'focus') pressed = !!pad.buttons[4]?.pressed || !!pad.buttons[5]?.pressed;
        if (act === 'pause') pressed = !!pad.buttons[9]?.pressed;
      }

      this.currState[act] = pressed;
      this.holdFrames[act] = pressed ? this.holdFrames[act] + 1 : 0;
    }
    this.pendingPresses.clear();
    this.virtualPulse.clear();
  }

  isDown(act: GameAction): boolean {
    return this.currState[act];
  }

  justPressed(act: GameAction): boolean {
    return this.currState[act] && !this.prevState[act];
  }

  menuRepeat(act: GameAction): boolean {
    const h = this.holdFrames[act];
    return h === 1 || (h > 18 && (h - 18) % 5 === 0);
  }
}
