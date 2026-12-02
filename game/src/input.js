// Input: keyboard (arrows / WASD, Space to brake, P pause, M mute, R restart)
// and mouse (click to start / restart). One object, edge-triggered actions so
// the loop can act on a press exactly once.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let confirmQueued = false;

  function key(e) {
    return e.key.length === 1 ? e.key.toLowerCase() : e.key;
  }
  function onDown(e) {
    const k = key(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(k);
    if (k === ' ' || k === 'Enter') confirmQueued = true;
    if (k === 'p' || k === 'P') actions |= ACTION_PAUSE;
    if (k === 'm' || k === 'M') actions |= ACTION_MUTE;
    if (k === 'r' || k === 'R') actions |= ACTION_RESTART;
  }
  function onUp(e) {
    keys.delete(key(e));
  }
  function onClick() {
    confirmQueued = true;
  }
  function onBlur() {
    keys.clear();
  }

  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onClick);

  return {
    // Held driving state, read every fixed step.
    direction() {
      return {
        accelerate:
          keys.has('ArrowUp') || keys.has('w') || keys.has('W'),
        brake:
          keys.has('ArrowDown') || keys.has('s') || keys.has('S') || keys.has(' '),
        left: keys.has('ArrowLeft') || keys.has('a') || keys.has('A'),
        right: keys.has('ArrowRight') || keys.has('d') || keys.has('D'),
      };
    },
    // Edge-triggered actions, consumed once per call.
    takeActions() {
      let out = actions;
      actions = 0;
      if (confirmQueued) {
        out |= ACTION_CONFIRM;
        confirmQueued = false;
      }
      return out;
    },
    // For tests / screenshots: pretend a key is held.
    press(k) {
      keys.add(k);
    },
    release(k) {
      keys.delete(k);
    },
  };
}

// A synthetic input that never steers: used by the Node playability test so the
// race can be driven by autopilot alone.
export function createNullInput() {
  return {
    direction() {
      return { accelerate: false, brake: false, left: false, right: false };
    },
    takeActions() {
      return 0;
    },
  };
}
