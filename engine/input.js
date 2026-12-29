// Unified keyboard, mouse, and thumb-friendly mobile touch input for AMBAR.
// Supports 200ms pointerlock jump guard, action buffering (default 250ms),
// right-thumb arc buttons (112px, 24px labels, safe-area insets), and zero sticky keys.
//
// Usage:
//   const input = makeInput({ area: gl.domElement, onLook: eye.turn });
//   // each fixed step:
//   const dir = input.move();          // { x: right, y: forward }, length <= 1
//   if (input.take('strike')) { ... }  // buffered tap (250ms default)
//   if (input.held.jump) { ... }       // live hold state

const DEFAULT_KEYS = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'jump',
  KeyJ: 'strike',
  KeyK: 'deflect',
  KeyE: 'action',
  ShiftLeft: 'action',
  ShiftRight: 'action',
  KeyR: 'reset',
};

const DEFAULT_BUTTONS = [
  { id: 'strike', label: 'HIT' },
  { id: 'jump', label: 'JUMP' },
  { id: 'deflect', label: 'PARRY' },
  { id: 'action', label: 'ACT' },
];

// Non-overlapping 112px thumb-arc positions for landscape (>520px) and portrait (<=520px).
const TOUCH_CSS = `
.ambar-stick {
  box-sizing: border-box;
  position: fixed;
  left: calc(16px + env(safe-area-inset-left));
  bottom: calc(20px + env(safe-area-inset-bottom));
  width: 144px;
  height: 144px;
  border-radius: 50%;
  border: 3px solid rgba(255, 244, 214, 0.58);
  background: rgba(20, 22, 34, 0.28);
  pointer-events: none;
  z-index: 20;
}
.ambar-stick i {
  position: absolute;
  inset: 42px;
  border-radius: 50%;
  background: rgba(255, 244, 214, 0.82);
  will-change: transform;
}
.ambar-btn {
  box-sizing: border-box;
  position: fixed;
  width: 112px;
  height: 112px;
  border-radius: 50%;
  border: 3px solid rgba(255, 244, 214, 0.68);
  background: rgba(20, 22, 34, 0.56);
  color: #fff6df;
  font: 700 24px/1 system-ui, -apple-system, sans-serif;
  letter-spacing: 0.02em;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  z-index: 20;
}
.ambar-btn.on {
  background: #f3b54a;
  color: #171522;
  border-color: #fff6df;
}
.ambar-btn[data-slot="0"] {
  right: calc(16px + env(safe-area-inset-right));
  bottom: calc(18px + env(safe-area-inset-bottom));
}
.ambar-btn[data-slot="1"] {
  right: calc(16px + env(safe-area-inset-right));
  bottom: calc(142px + env(safe-area-inset-bottom));
}
.ambar-btn[data-slot="2"] {
  right: calc(138px + env(safe-area-inset-right));
  bottom: calc(26px + env(safe-area-inset-bottom));
}
.ambar-btn[data-slot="3"] {
  right: calc(134px + env(safe-area-inset-right));
  bottom: calc(150px + env(safe-area-inset-bottom));
}
@media (max-width: 520px) {
  .ambar-stick {
    left: calc(12px + env(safe-area-inset-left));
    bottom: calc(20px + env(safe-area-inset-bottom));
    width: 132px;
    height: 132px;
  }
  .ambar-stick i {
    inset: 38px;
  }
  .ambar-btn {
    width: 100px;
    height: 100px;
    font-size: 22px;
    background: rgba(20, 22, 34, 0.44);
  }
  .ambar-btn[data-slot="0"] {
    right: calc(12px + env(safe-area-inset-right));
    bottom: calc(20px + env(safe-area-inset-bottom));
  }
  .ambar-btn[data-slot="1"] {
    right: calc(12px + env(safe-area-inset-right));
    bottom: calc(130px + env(safe-area-inset-bottom));
  }
  .ambar-btn[data-slot="2"] {
    right: calc(122px + env(safe-area-inset-right));
    bottom: calc(20px + env(safe-area-inset-bottom));
  }
  .ambar-btn[data-slot="3"] {
    right: calc(122px + env(safe-area-inset-right));
    bottom: calc(130px + env(safe-area-inset-bottom));
  }
}
.ambar-pad-hidden {
  display: none !important;
}
`;

const DESKTOP_LABELS = Object.freeze({
  move: 'WASD',
  jump: 'Space',
  strike: 'Left Click / J',
  deflect: 'Right Click / K',
  action: 'E',
  skip: 'Space',
  pause: 'Esc',
});

const TOUCH_LABELS = Object.freeze({
  move: 'Left Stick',
  jump: 'JUMP',
  strike: 'HIT',
  deflect: 'PARRY',
  action: 'ACT',
  skip: 'Tap',
  pause: 'Menu',
});

function detectInitialTouch() {
  return Boolean(
    globalThis.matchMedia?.('(pointer: coarse)')?.matches ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0),
  );
}

export function makeInput({
  area,
  keys = {},
  buttons = DEFAULT_BUTTONS,
  onLook = () => {},
  capture = true,
  bufferMs = 250,
  speed = { mouse: 0.0026, touch: 0.0062 },
  touch = detectInitialTouch(),
}) {
  const keyMap = { ...DEFAULT_KEYS, ...keys };
  const touchLabelMap = { ...TOUCH_LABELS };
  for (const btn of buttons) {
    if (btn?.id && btn?.label) touchLabelMap[btn.id] = btn.label;
  }

  const held = Object.create(null);
  const hit = Object.create(null);
  const stick = { x: 0, y: 0 };
  const moveOut = { x: 0, y: 0 };

  let on = true;
  let isTouch = Boolean(touch);
  let lastTouchMs = 0;
  let drag = false;
  let lockStamp = 0;
  let leftTouch = null;
  let rightTouch = null;

  let stickEl = null;
  let knobEl = null;
  let styleEl = null;
  const buttonEls = new Map();

  function markTouch() {
    isTouch = true;
    lastTouchMs = performance.now();
  }

  function markDesktop() {
    if (performance.now() - lastTouchMs > 500) {
      isTouch = false;
    }
  }

  function updateKnob() {
    if (knobEl) {
      knobEl.style.transform = `translate(${(stick.x * 40).toFixed(1)}px,${(stick.y * 40).toFixed(1)}px)`;
    }
  }

  function press(action) {
    if (!held[action]) {
      hit[action] = performance.now();
    }
    held[action] = true;
  }

  function lift(action) {
    held[action] = false;
  }

  function clear() {
    for (const k in held) held[k] = false;
    for (const k in hit) hit[k] = 0;
    drag = false;
    leftTouch = null;
    rightTouch = null;
    stick.x = 0;
    stick.y = 0;
    updateKnob();
    for (const el of buttonEls.values()) {
      el.classList.remove('on');
    }
  }

  function look(dx, dy, scale) {
    if (on && (dx || dy)) {
      onLook(dx * scale, dy * scale);
    }
  }

  const onKeyDown = (e) => {
    markDesktop();
    const action = keyMap[e.code];
    if (!on || !action || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) press(action);
  };

  const onKeyUp = (e) => {
    const action = keyMap[e.code];
    if (action) lift(action);
  };

  const onGlobalPointerDown = (e) => {
    if (e.pointerType === 'touch') markTouch();
    else if (e.pointerType === 'mouse' || e.pointerType === 'pen') markDesktop();
  };

  const onGlobalTouchStart = () => {
    markTouch();
  };

  const onVisibility = () => {
    if (document.hidden) clear();
  };

  const onContextMenu = (e) => {
    e.preventDefault();
  };

  const onMouseDown = (e) => {
    markDesktop();
    if (!on || isTouch) return;
    if (capture && document.pointerLockElement !== area) {
      try {
        area.requestPointerLock?.()?.catch?.(() => {});
      } catch {
        // Pointer lock may be blocked in headless or iframe contexts.
      }
    }
    if (e.button === 0) {
      drag = true;
      press('strike');
    } else if (e.button === 2) {
      press('deflect');
    }
  };

  const onMouseUp = (e) => {
    if (e.button === 0) {
      drag = false;
      lift('strike');
    } else if (e.button === 2) {
      lift('deflect');
    }
  };

  const onPointerLockChange = () => {
    // Guard against the single false mouse-delta jump browsers emit on lock/unlock.
    lockStamp = performance.now();
  };

  const onMouseMove = (e) => {
    if (performance.now() - lockStamp < 200) return;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 320) return;
    if (drag || document.pointerLockElement === area) {
      look(e.movementX, e.movementY, speed.mouse);
    }
  };

  const onTouchStart = (e) => {
    markTouch();
    e.preventDefault();
    if (!on) return;
    const splitX = (globalThis.innerWidth || 1) * 0.45;
    for (const t of e.changedTouches) {
      const finger = { id: t.identifier, x: t.clientX, y: t.clientY };
      if (t.clientX < splitX && !leftTouch) {
        leftTouch = finger;
      } else if (!rightTouch) {
        rightTouch = finger;
      }
    }
  };

  const onTouchMove = (e) => {
    markTouch();
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (leftTouch && leftTouch.id === t.identifier) {
        const dx = (t.clientX - leftTouch.x) / 46;
        const dy = (t.clientY - leftTouch.y) / 46;
        const len = Math.max(1, Math.hypot(dx, dy));
        stick.x = dx / len;
        stick.y = dy / len;
        updateKnob();
      }
      if (rightTouch && rightTouch.id === t.identifier) {
        look(t.clientX - rightTouch.x, t.clientY - rightTouch.y, speed.touch);
        rightTouch.x = t.clientX;
        rightTouch.y = t.clientY;
      }
    }
  };

  const onTouchEnd = (e) => {
    for (const t of e.changedTouches) {
      if (leftTouch && leftTouch.id === t.identifier) {
        leftTouch = null;
        stick.x = 0;
        stick.y = 0;
        updateKnob();
      }
      if (rightTouch && rightTouch.id === t.identifier) {
        rightTouch = null;
      }
    }
  };

  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);
  addEventListener('pointerdown', onGlobalPointerDown, { passive: true });
  addEventListener('touchstart', onGlobalTouchStart, { passive: true });
  addEventListener('blur', clear);
  addEventListener('mouseup', onMouseUp);
  addEventListener('mousemove', onMouseMove);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  area.addEventListener('mousedown', onMouseDown);
  area.addEventListener('contextmenu', onContextMenu);
  area.addEventListener('touchstart', onTouchStart, { passive: false });
  area.addEventListener('touchmove', onTouchMove, { passive: false });
  area.addEventListener('touchend', onTouchEnd);
  area.addEventListener('touchcancel', onTouchEnd);

  if (touch) {
    styleEl = document.createElement('style');
    styleEl.textContent = TOUCH_CSS;
    document.head.prepend(styleEl);

    stickEl = document.createElement('div');
    stickEl.className = 'ambar-stick';
    stickEl.setAttribute('aria-hidden', 'true');
    knobEl = document.createElement('i');
    stickEl.append(knobEl);
    document.body.append(stickEl);

    buttons.forEach((btn, idx) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'ambar-btn';
      el.id = 'pad-' + btn.id;
      el.dataset.slot = String(idx);
      el.textContent = btn.label;
      document.body.append(el);
      buttonEls.set(btn.id, el);

      el.addEventListener('pointerdown', (e) => {
        markTouch();
        e.preventDefault();
        if (!on) return;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic touch tests may not support pointer capture.
        }
        el.classList.add('on');
        press(btn.id);
      });

      const release = () => {
        el.classList.remove('on');
        lift(btn.id);
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
    });
  }

  return {
    held,
    touch,

    // Live device mode (updates dynamically between touch and keyboard/mouse).
    get isTouch() {
      return isTouch;
    },

    // Device-aware control label ('WASD'/'Left Stick', 'E'/'ACT', 'Right Click / K'/'PARRY', etc.).
    label(action) {
      const table = isTouch ? touchLabelMap : DESKTOP_LABELS;
      return table[action] || String(action || '');
    },

    get on() {
      return on;
    },
    set on(value) {
      on = Boolean(value);
      clear();
    },

    // Consume a buffered button press if it happened within freshMs (default 250ms).
    take(action, freshMs = bufferMs) {
      const stamp = hit[action];
      if (!stamp) return false;
      hit[action] = 0;
      return performance.now() - stamp <= freshMs;
    },

    // Check buffered press without consuming it.
    peek(action, freshMs = bufferMs) {
      const stamp = hit[action];
      return Boolean(stamp && performance.now() - stamp <= freshMs);
    },

    // Normalized ground movement vector: x = right [-1..1], y = forward [-1..1].
    move() {
      const x = stick.x + (held.right ? 1 : 0) - (held.left ? 1 : 0);
      const y = -stick.y + (held.up ? 1 : 0) - (held.down ? 1 : 0);
      const len = Math.max(1, Math.hypot(x, y));
      moveOut.x = x / len;
      moveOut.y = y / len;
      return moveOut;
    },

    // Show/hide mobile touch overlay (or pass an array of button ids to keep visible).
    setTouchVisible(visible, onlyButtons = null) {
      if (!touch) return;
      if (stickEl) {
        stickEl.classList.toggle('ambar-pad-hidden', !visible);
      }
      const allowSet = Array.isArray(onlyButtons) ? new Set(onlyButtons) : null;
      for (const [id, el] of buttonEls) {
        const show = visible && (!allowSet || allowSet.has(id));
        el.classList.toggle('ambar-pad-hidden', !show);
      }
    },

    clear,

    dispose() {
      clear();
      removeEventListener('keydown', onKeyDown);
      removeEventListener('keyup', onKeyUp);
      removeEventListener('pointerdown', onGlobalPointerDown);
      removeEventListener('touchstart', onGlobalTouchStart);
      removeEventListener('blur', clear);
      removeEventListener('mouseup', onMouseUp);
      removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      area.removeEventListener('mousedown', onMouseDown);
      area.removeEventListener('contextmenu', onContextMenu);
      area.removeEventListener('touchstart', onTouchStart);
      area.removeEventListener('touchmove', onTouchMove);
      area.removeEventListener('touchend', onTouchEnd);
      area.removeEventListener('touchcancel', onTouchEnd);
      stickEl?.remove();
      styleEl?.remove();
      for (const el of buttonEls.values()) el.remove();
      buttonEls.clear();
    },
  };
}
