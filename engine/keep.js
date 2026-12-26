// Versioned localStorage persistence for AMBAR.
// Stores grounded sanctuary milestones and rung bells only — never resumes mid-blow
// or mid-air, and degrades cleanly when storage is blocked or JSON is corrupted.
//
// Usage:
//   const save = makeAmbarKeep();
//   const resume = save.get(); // null if empty, old version, or invalid
//   save.saveSafe({ sanctuary: 'sanctuary-1', bells: ['bell-1'], weather: 0.25,
//                   spawn: [0, 2, -12], yaw: 0, grounded: true, inCombatBlow: false });

export const SAVE_VERSION = 1;
export const DEFAULT_KEY = 'ambar-save';

const VALID_SANCTUARIES = new Set([
  'opening',
  'sanctuary-1',
  'sanctuary-2',
  'sanctuary-3',
  'sanctuary-4',
  'sanctuary-5',
]);

const SANCTUARY_NAMES = {
  opening: 'the Collapsing Aqueduct',
  'sanctuary-1': 'the Flooded Steps',
  'sanctuary-2': 'the Hall of Screens',
  'sanctuary-3': 'the Wind Viaduct',
  'sanctuary-4': 'the Mirror Court',
  'sanctuary-5': 'the Great Bell Spire',
};

const COUNT_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five'];

function isFinitePoint(arr) {
  return (
    Array.isArray(arr) &&
    arr.length === 3 &&
    Number.isFinite(arr[0]) &&
    Number.isFinite(arr[1]) &&
    Number.isFinite(arr[2])
  );
}

// Generic low-level versioned store.
export function makeKeep(name, version = 1, validate = () => true, storage = null) {
  const store = () => storage || globalThis.localStorage;

  return {
    get() {
      try {
        const raw = store()?.getItem(name);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== version || !validate(parsed.data)) {
          return null;
        }
        return parsed.data;
      } catch {
        return null;
      }
    },

    put(data) {
      try {
        if (!validate(data)) return false;
        store()?.setItem(name, JSON.stringify({ v: version, data }));
        return true;
      } catch {
        return false;
      }
    },

    clear() {
      try {
        store()?.removeItem(name);
      } catch {
        // Ignore storage restrictions in private browsing.
      }
    },
  };
}

export function isValidAmbarSave(data) {
  if (!data || typeof data !== 'object') return false;
  if (!VALID_SANCTUARIES.has(data.sanctuary)) return false;
  if (!Array.isArray(data.bells)) return false;
  if (!data.bells.every((id) => typeof id === 'string' && id.length > 0)) return false;
  if (typeof data.weather !== 'number' || !Number.isFinite(data.weather)) return false;
  if (data.weather < 0 || data.weather > 1) return false;
  if (!isFinitePoint(data.spawn)) return false;
  if (typeof data.yaw !== 'number' || !Number.isFinite(data.yaw)) return false;
  if (typeof data.wardenDefeated !== 'boolean') return false;
  return true;
}

// AMBAR-specific grounded sanctuary checkpoint persistence.
export function makeAmbarKeep({
  key = DEFAULT_KEY,
  version = SAVE_VERSION,
  storage = null,
} = {}) {
  const base = makeKeep(key, version, isValidAmbarSave, storage);
  let lastSafeSpawn = null;
  let lastSafeYaw = 0;
  let lastSaveMs = 0;

  function sanitize(state) {
    const bells = [...new Set(state.bells || [])].filter(
      (id) => typeof id === 'string' && id.length > 0,
    );
    bells.sort();

    const unsafe =
      state.grounded === false ||
      state.inCombatBlow === true ||
      state.inCutscene === true;

    let spawn = null;
    let yaw = Number.isFinite(state.yaw) ? state.yaw : lastSafeYaw;

    if (!unsafe && isFinitePoint(state.spawn)) {
      spawn = [
        Math.round(state.spawn[0] * 100) / 100,
        Math.round(state.spawn[1] * 100) / 100,
        Math.round(state.spawn[2] * 100) / 100,
      ];
      lastSafeSpawn = spawn;
      lastSafeYaw = yaw;
    } else if (lastSafeSpawn) {
      spawn = lastSafeSpawn;
      yaw = lastSafeYaw;
    } else {
      const existing = base.get();
      if (existing) {
        spawn = existing.spawn;
        yaw = existing.yaw;
      }
    }

    if (!spawn) return null;

    const weatherSteps = [0, 0.25, 0.5, 0.75, 0.88, 1];
    const defaultWeather = weatherSteps[Math.min(5, bells.length)];

    return {
      sanctuary: state.sanctuary,
      bells,
      weather: Math.max(0, Math.min(1, state.weather ?? defaultWeather)),
      spawn,
      yaw: Math.round(yaw * 1000) / 1000,
      wardenDefeated: Boolean(state.wardenDefeated),
      updatedAt: Date.now(),
    };
  }

  return {
    get() {
      const data = base.get();
      if (data) {
        lastSafeSpawn = data.spawn;
        lastSafeYaw = data.yaw;
      }
      return data;
    },

    // Persists only grounded, non-blow checkpoint coordinates; falls back to the
    // most recent safe grounded position if called mid-air or mid-strike.
    saveSafe(state, { force = false, throttleMs = 2000 } = {}) {
      const now = Date.now();
      if (!force && now - lastSaveMs < throttleMs) return false;
      const clean = sanitize(state);
      if (!clean) return false;
      const ok = base.put(clean);
      if (ok) lastSaveMs = now;
      return ok;
    },

    clear() {
      lastSafeSpawn = null;
      lastSafeYaw = 0;
      lastSaveMs = 0;
      base.clear();
    },

    // Attach automatic flush hooks for mobile/desktop tab closes. Returns unbind().
    bindLifecycle(getState) {
      const flush = () => {
        const state = getState?.();
        if (state) this.saveSafe(state, { force: true });
      };
      const onVisibility = () => {
        if (globalThis.document?.hidden) flush();
      };
      globalThis.addEventListener?.('pagehide', flush);
      globalThis.document?.addEventListener?.('visibilitychange', onVisibility);
      return () => {
        globalThis.removeEventListener?.('pagehide', flush);
        globalThis.document?.removeEventListener?.('visibilitychange', onVisibility);
      };
    },

    // Plain-English one-line resume label for the title screen.
    describe(saved) {
      if (!saved) return '';
      const count = Math.min(5, saved.bells.length);
      if (saved.wardenDefeated && count >= 5) {
        return 'All five bells have sounded. Dawn waits above the spire.';
      }
      if (saved.wardenDefeated) {
        return 'The Storm-Warden has yielded at the Great Bell Spire.';
      }
      const place = SANCTUARY_NAMES[saved.sanctuary] || 'the stepwell';
      if (count === 0) {
        return `Resting at ${place}.`;
      }
      if (count === 1) {
        return `One of five bells rung — at ${place}.`;
      }
      return `${COUNT_WORDS[count]} of five bells rung — at ${place}.`;
    },
  };
}
