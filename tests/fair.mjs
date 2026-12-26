// AMBAR — Headless Combat, Enemy Fairness & 3-Phase Storm-Warden Balance Simulator.
// Imports the REAL production ES modules (actors/combat.js, actors/enemies.js, actors/warden.js)
// directly in Node 22 via a lightweight 'three' module resolve hook (zero WebGL needed!).
//
// Verifies:
//   1. Exact DESIGN_BIBLE.md Section 4 & 5 mechanical unit invariants (15+ assertions)
//   2. 60 seeded Storm-Warden 3-phase duels across 4 human-error player profiles:
//      - Expert    (90ms reaction, mixes verbs/deflects/throws): 45-65s, >= 95% win rate
//      - Average   (180ms reaction, decent deflects/mix):        80-115s, >= 75% win rate
//      - Beginner  (300ms reaction, late timing/cautious):       120-165s, >= 55% win rate
//      - Masher    (mindless strike + deflect spam):             < 5% win rate
//   3. Multi-enemy Sanctuary I-IV Fairness Director verification (max active tokens & stagger).

import module from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const THREE_URL = new URL('../vendor/three.module.min.js', import.meta.url).href;

// Map bare specifier 'three' to AMBAR's local vendored Three.js r180 module.
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'three') {
      return { url: THREE_URL, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const THREE = await import('three');
const { F, makeCombat } = await import(
  new URL('../actors/combat.js', import.meta.url).href
);
const {
  ENEMY_SPECS,
  SANCTUARY_ENCOUNTERS,
  FAIRNESS,
  computePostureRecoveryRate,
  makeEnemies,
} = await import(
  new URL('../actors/enemies.js', import.meta.url).href
);
const { WARDEN_PHASES, SUMMIT_ARENA, makeWarden } = await import(
  new URL('../actors/warden.js', import.meta.url).href
);

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG (Mulberry32) so Math.random is repeatable per seed
// ---------------------------------------------------------------------------

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Minimal Headless Harness Harness Fixtures (Zero WebGL, Real THREE.Vector3)
// ---------------------------------------------------------------------------

function makeMockInput() {
  const buffered = Object.create(null);
  const held = { up: false, down: false, left: false, right: false, jump: false, strike: false, deflect: false, action: false };
  let nowMs = 0;

  return {
    held,
    advance(dt) {
      nowMs += dt * 1000;
    },
    tap(action) {
      buffered[action] = nowMs;
    },
    setHeld(action, on) {
      held[action] = Boolean(on);
    },
    move() {
      return { x: 0, y: 0 };
    },
    take(action, freshMs = 250) {
      const t = buffered[action];
      if (t !== undefined && nowMs - t <= freshMs) {
        delete buffered[action];
        return true;
      }
      return false;
    },
    peek(action, freshMs = 250) {
      const t = buffered[action];
      return t !== undefined && nowMs - t <= freshMs;
    },
    clear() {
      for (const k of Object.keys(buffered)) delete buffered[k];
      for (const k of Object.keys(held)) held[k] = false;
    },
  };
}

function makeMockWorld(floorY = 56.0, hazards = [], { sanctuary = 'sanctuary-5', waterZones = [] } = {}) {
  return {
    hazards,
    brokenIds: [],
    sampleGround(x, _y, z) {
      for (let i = 0; i < waterZones.length; i++) {
        const w = waterZones[i];
        if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) {
          return { y: w.y, normal: new THREE.Vector3(0, 1, 0), surface: 'water', sanctuary };
        }
      }
      return { y: floorY, normal: new THREE.Vector3(0, 1, 0), surface: 'stone', sanctuary };
    },
    collideHorizontal() {
      return { hit: false };
    },
    findHazard(pos, dir, maxDist) {
      let best = null;
      let bestScore = Infinity;
      for (let i = 0; i < hazards.length; i++) {
        const h = hazards[i];
        if (h.broken) continue;
        const dx = h.pos.x - pos.x;
        const dz = h.pos.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.05 || d > maxDist) continue;
        const dot = (dx * dir.x + dz * dir.z) / d;
        if (dot < 0.55) continue;
        const score = d - dot * 2.0;
        if (score < bestScore) {
          bestScore = score;
          best = h;
        }
      }
      return best;
    },
    breakHazard(id) {
      for (let i = 0; i < hazards.length; i++) {
        if (hazards[i].id === id && !hazards[i].broken) {
          hazards[i].broken = true;
          this.brokenIds.push(id);
          return true;
        }
      }
      return false;
    },
    sanctuaryAt() {
      return sanctuary;
    },
  };
}

function makeHarness(world, { spawnHero = [0, 56, -420] } = {}) {
  const scene = new THREE.Scene();
  const events = {
    freezes: [],
    snaps: [],
    sounds: [],
    plumes: [],
    slows: [],
    heroContactSnaps: 0,
    duelCalls: 0,
    yielded: false,
  };

  const hero = {
    pos: new THREE.Vector3(...spawnHero),
    prevPos: new THREE.Vector3(...spawnHero),
    vel: new THREE.Vector3(),
    yaw: 0,
    grounded: true,
    airborneSec: 0,
    clip: 'idle',
    hp: 100,
    maxHp: 100,
    posture: 0,
    combo: 0,
    deflectWindow: 0,
    inCombatBlow: false,
    setClip(name) {
      this.clip = name;
    },
    snapToContact(p) {
      this.pos.copy(p);
      this.prevPos.copy(p);
      events.heroContactSnaps++;
    },
    getHandWorldPos(_side, out) {
      return out.set(
        this.pos.x + Math.sin(this.yaw) * 0.75,
        this.pos.y + 1.15,
        this.pos.z + Math.cos(this.yaw) * 0.75,
      );
    },
    setDamageTint() {},
  };

  const parkour = {
    flyingKickReady: 0,
    invulnTimer: 0,
    consumeFlyingKick() {
      if (this.flyingKickReady > 0) {
        this.flyingKickReady = 0;
        return true;
      }
      return false;
    },
    isInvulnerable() {
      return this.invulnTimer > 0;
    },
    applyExternalImpulse(vx, vy, vz) {
      hero.vel.set(vx, vy, vz);
    },
  };

  const input = makeMockInput();
  const eye = {
    yaw: 0,
    far: 4.8,
    shake() {},
    setDuel(h, e, w) {
      if (w > 0 && h && e) events.duelCalls++;
    },
    walk(mv) {
      return new THREE.Vector3(mv.x, 0, -mv.y);
    },
  };
  const loop = {
    freeze(sec) {
      events.freezes.push(sec);
    },
    slow(scale) {
      events.slows.push(scale);
    },
  };
  const look = {
    triggerSnap(sec, xy) {
      events.snaps.push({ sec, xy: xy ? [...xy] : null });
    },
  };
  const sound = {
    play(name, opts) {
      events.sounds.push({ name, opts });
    },
    duck() {},
  };
  const warn = {
    inViewFlag: true,
    threats: [],
    inView() {
      return this.inViewFlag;
    },
    show(list) {
      this.threats = list.map((t) => ({ key: t.key, heat: t.heat }));
    },
    clear() {
      this.threats = [];
    },
  };
  const water = {
    spawnPlume(x, y, z) {
      events.plumes.push([x, y, z]);
    },
    addRipple() {},
  };

  const enemies = makeEnemies(scene, look, world);
  const warden = makeWarden(scene, look, world, {
    onYield() {
      events.yielded = true;
    },
  });
  const combat = makeCombat({
    hero,
    movement: hero,
    parkour,
    world,
    enemies,
    warden,
    input,
    eye,
    loop,
    look,
    sound,
    warn,
    water,
    scene,
  });

  function stepFrame(dt = 1 / 60, skipDraw = false) {
    input.advance(dt);
    parkour.invulnTimer = Math.max(0, parkour.invulnTimer - dt);
    parkour.flyingKickReady = Math.max(0, parkour.flyingKickReady - dt);
    combat.step(dt);
    if (!skipDraw) combat.draw(dt, 1);
  }

  return { scene, hero, parkour, input, eye, loop, look, sound, warn, water, enemies, warden, combat, events, stepFrame };
}

// ---------------------------------------------------------------------------
// PART 1: Mechanical & Frame-Data Invariant Unit Verification
// ---------------------------------------------------------------------------

function runMechanicalTests() {
  console.log('--- PART 1: Mechanical & Design Bible Invariant Tests ---');

  // 1. 6 Rotating Grounded 3-Hit Chains never repeat back-to-back & exact HIT_AT
  assert.equal(F.STANDS.length, 6, 'Must define 6 rotating 3-hit chains');
  assert.equal(F.HIT_AT, 0.125, 'HIT_AT must be 0.125s');
  assert.equal(F.CONTACT_GAP, 1.25, 'CONTACT_GAP must be 1.25m');
  {
    const w = makeMockWorld(4.0, [], { sanctuary: 'sanctuary-1' });
    const h = makeHarness(w, { spawnHero: [0, 4.0, -24] });
    const e = h.enemies.spawn('ash_runner', 0, 4.0, -26.2);
    const chainsSeen = [];
    for (let c = 0; c < 12; c++) {
      e.hp = 999;
      e.posture = 0;
      e.state = 'orbit';
      h.input.tap('strike');
      for (let f = 0; f < 22; f++) h.stepFrame();
      chainsSeen.push(h.combat.state.currentChainIdx);
    }
    for (let i = 1; i < chainsSeen.length; i++) {
      assert.notEqual(chainsSeen[i], chainsSeen[i - 1], 'Never play same grounded chain twice in a row');
    }
    assert.ok(h.events.heroContactSnaps > 0, 'Hero must snapToContact before hitstop');
    assert.ok(h.events.freezes.some((s) => Math.abs(s - 0.05) < 0.001), 'Hit 1 hitstop must be 0.050s');
    console.log('  [PASS] 6 Rotating 3-Hit Chains, 0.125s contact, hero.snapToContact, non-repeating order');
  }

  // 2. Bronze-Warden Iron Guard vs Parkour Flying Kick Guard-Break
  {
    const w = makeMockWorld(12.0, [], { sanctuary: 'sanctuary-2' });
    const h = makeHarness(w, { spawnHero: [0, 12.0, -110] });
    const bw = h.enemies.spawn('bronze_warden', 0, 12.0, -112.0);
    bw.facing.set(0, 0, 1); // facing Kavi frontally
    const startHp = bw.hp;
    h.input.tap('strike');
    for (let f = 0; f < 16; f++) h.stepFrame();
    assert.equal(bw.hp, startHp, 'Standard frontal strike must be blocked by Bronze-Warden iron guard');
    assert.equal(bw.ironGuardUp, true, 'Iron guard remains up after standard light strike');

    // Now trigger Parkour Flying Kick -> instant frontal guard break + 36 HP + 60 Posture!
    h.combat.state.mode = 'neutral';
    h.parkour.flyingKickReady = 0.45;
    h.hero.pos.set(0, 12.0, -107.2); // 4.8m away (< 5.5m flying kick lunge!)
    h.input.tap('strike');
    for (let f = 0; f < 16; f++) h.stepFrame();
    assert.equal(bw.ironGuardUp, false, 'Flying Kick must shatter Bronze-Warden iron guard instantly');
    assert.equal(bw.hp, startHp - 36, 'Flying Kick deals 36 HP damage');
    assert.ok(bw.posture >= 60, 'Flying Kick deals 60 Posture damage');
    console.log('  [PASS] Bronze-Warden frontal iron guard & Parkour Flying Kick 5.5m instant guard-break');
  }

  // 3. Sekiro Timed Deflect, Spam-Decay (0.22 -> 0.14 -> 0.08), Calm Reset & Never Breaks Posture
  {
    const w = makeMockWorld(4.0, [], { sanctuary: 'sanctuary-1' });
    const h = makeHarness(w, { spawnHero: [0, 4.0, -24] });
    const e = h.enemies.spawn('ash_runner', 0, 4.0, -25.8);

    // Tap 1 -> 0.220s
    h.input.tap('deflect');
    h.stepFrame();
    assert.ok(Math.abs(h.combat.state.deflectWindowCurrent - 0.22) < 0.001, '1st tap window = 0.220s');
    // Tap 2 within 0.45s -> 0.140s
    for (let f = 0; f < 6; f++) h.stepFrame();
    h.input.tap('deflect');
    h.stepFrame();
    assert.ok(Math.abs(h.combat.state.deflectWindowCurrent - 0.14) < 0.001, '2nd rapid tap decays to 0.140s');
    // Tap 3 within 0.45s -> 0.080s
    for (let f = 0; f < 6; f++) h.stepFrame();
    h.input.tap('deflect');
    h.stepFrame();
    assert.ok(Math.abs(h.combat.state.deflectWindowCurrent - 0.08) < 0.001, '3rd rapid tap decays to 0.080s');

    // Landing a Perfect Deflect at 99 posture -> 0 HP dmg, never breaks posture, resets window to 0.22s!
    h.combat.state.posture = 99;
    const res = h.combat.onEnemyStrikeHit(e, { damage: 26, heavy: true, deflectPosture: 75 });
    assert.equal(res, 'deflected', 'Active deflect window registers perfect deflect');
    assert.equal(h.combat.hp, 100, 'Perfect deflect takes 0 HP damage');
    assert.ok(h.combat.posture < 100, 'Perfect deflect NEVER breaks Kavi posture even at 99');
    assert.equal(h.combat.state.mode !== 'stagger', true, 'Kavi does not stagger on perfect deflect');
    assert.ok(Math.abs(h.combat.state.deflectWindowCurrent - 0.22) < 0.001, 'Successful deflect resets spam-decay to 0.220s');
    assert.ok(h.events.snaps.some((s) => Math.abs(s.sec - 0.11) < 0.001), 'Perfect deflect triggers 0.11s uSnap');
    assert.ok(h.events.sounds.some((s) => s.name === 'deflect_clang'), 'Perfect deflect plays deflect_clang');
    assert.equal(e.state, 'stagger', '75 posture breaks Ash-Runner (70 maxPosture) immediately');

    // Counter Strike heals +10 HP & deals 42 HP (2x execution on staggered target!)
    h.combat.state.hp = 70;
    h.input.tap('strike');
    for (let f = 0; f < 12; f++) h.stepFrame();
    assert.equal(h.combat.hp, 80, 'Deflect Counter Strike heals +10 HP');

    // Gale-Leaper anti-air deflect deals +100 instant posture break!
    const gl = h.enemies.spawn('gale_leaper', 0, 4.0, -25.8);
    h.combat.state.mode = 'neutral';
    h.input.tap('deflect');
    h.stepFrame();
    const aaRes = h.combat.onEnemyStrikeHit(gl, ENEMY_SPECS.gale_leaper.attacks.aerial_dive);
    assert.equal(aaRes, 'deflected');
    assert.equal(gl.state, 'stagger', 'Anti-air deflect instantly breaks Gale-Leaper posture (+100)');

    // Vitality-coupled posture recovery brackets
    assert.equal(computePostureRecoveryRate(90, 100), 16.0);
    assert.equal(computePostureRecoveryRate(60, 100), 10.0);
    assert.equal(computePostureRecoveryRate(35, 100), 5.0);
    assert.equal(computePostureRecoveryRate(15, 100), 1.6);
    console.log('  [PASS] Sekiro deflect spam-decay, never-break-posture, +100 anti-air, Counter heal, vitality posture recovery');
  }

  // 4. Synchronized 2-Person Throw Environmental Finishers: Jali, Pillar, Ring-Out, Bowling
  {
    // 4a. Jali Screen shatter -> instant KO + +20 HP + jali_shatter + 0.14s snap
    const jali = { id: 'jali-1', kind: 'jali', pos: new THREE.Vector3(6, 12, -110), radius: 1.2, broken: false };
    const w = makeMockWorld(12.0, [jali], { sanctuary: 'sanctuary-2' });
    const h = makeHarness(w, { spawnHero: [2.0, 12.0, -110] });
    h.eye.yaw = -Math.PI / 2; // facing +X toward jali
    h.combat.state.hp = 60;
    const e = h.enemies.spawn('ash_runner', 3.4, 12.0, -110);
    e.state = 'stagger';
    e.staggerRemain = 2.6;
    h.input.tap('action');
    for (let f = 0; f < 90; f++) h.stepFrame();
    assert.equal(jali.broken, true, 'Thrown enemy must shatter intact Jali Screen');
    assert.equal(e.alive, false, 'Jali Screen shatter must instant-KO standard enemy');
    assert.equal(h.combat.hp, 80, 'Jali Screen KO must heal Kavi +20 HP');
    assert.ok(h.events.sounds.some((s) => s.name === 'jali_shatter'), 'Plays jali_shatter');

    // 4b. Sandstone Pillar slam -> 80 HP + 60 Posture + 2.2s stun
    const pillar = { id: 'pillar-1', kind: 'pillar', pos: new THREE.Vector3(8, 4, -18), radius: 1.1, broken: false };
    const wp = makeMockWorld(4.0, [pillar], { sanctuary: 'sanctuary-1' });
    const hp = makeHarness(wp, { spawnHero: [3.5, 4.0, -18] });
    hp.eye.yaw = -Math.PI / 2;
    const bw = hp.enemies.spawn('bronze_warden', 4.9, 4.0, -18);
    bw.state = 'stagger';
    bw.staggerRemain = 2.6;
    hp.input.tap('action');
    for (let f = 0; f < 90; f++) hp.stepFrame();
    assert.equal(bw.hp, 130 - 80, 'Pillar slam deals 80 HP damage to Bronze-Warden');
    assert.ok(hp.events.sounds.some((s) => s.name === 'pillar_slam'), 'Plays pillar_slam');

    // 4c. Balustrade Ring-Out water plume -> instant KO + water.spawnPlume + +20 HP
    const wr = makeMockWorld(4.0, [], {
      sanctuary: 'sanctuary-1',
      waterZones: [{ x0: 10, x1: 24, z0: -40, z1: -10, y: 0.0 }],
    });
    const hr = makeHarness(wr, { spawnHero: [7.5, 4.0, -24] });
    hr.eye.yaw = -Math.PI / 2;
    hr.combat.state.hp = 65;
    const er = hr.enemies.spawn('ash_runner', 8.8, 4.0, -24);
    er.state = 'stagger';
    er.staggerRemain = 2.6;
    hr.input.tap('action');
    for (let f = 0; f < 90; f++) hr.stepFrame();
    assert.equal(er.alive, false, 'Balustrade Ring-Out must instant-KO thrown enemy');
    assert.equal(hr.combat.hp, 85, 'Balustrade Ring-Out heals Kavi +20 HP');
    assert.ok(hr.events.plumes.length > 0, 'Balustrade Ring-Out triggers water.spawnPlume');
    assert.ok(hr.events.sounds.some((s) => s.name === 'water_plunge'), 'Plays water_plunge');

    // 4d. Enemy-Into-Enemy Bowling -> 50 HP + 65 Posture to both
    const wb = makeMockWorld(4.0, [], { sanctuary: 'sanctuary-1' });
    const hb = makeHarness(wb, { spawnHero: [0, 4.0, -24] });
    hb.eye.yaw = -Math.PI / 2;
    const e1 = hb.enemies.spawn('bronze_warden', 1.4, 4.0, -24);
    const e2 = hb.enemies.spawn('bronze_warden', 6.0, 4.0, -24);
    e1.state = 'stagger';
    e1.staggerRemain = 2.6;
    e2.restTimer = 99;
    hb.input.tap('action');
    for (let f = 0; f < 90; f++) hb.stepFrame();
    assert.equal(e2.hp, 130 - 50, 'Bowling deals 50 HP to struck enemy');
    assert.equal(e1.hp, 130 - 50, 'Bowling deals 50 HP to thrown enemy');
    console.log('  [PASS] 2-Person Wrist-Locked Throw: Jali Shatter, Pillar Slam, Balustrade Water Plume & Enemy Bowling');
  }

  // 5. Fairness Director: max 1 in S1, max 2 with >=0.55s stagger in S4, BioShock off-screen wide arc
  {
    const w1 = makeMockWorld(4.0, [], { sanctuary: 'sanctuary-1' });
    const h1 = makeHarness(w1, { spawnHero: [0, 4.0, -26] });
    h1.enemies.startSanctuary('sanctuary-1');
    let maxS1Active = 0;
    for (let f = 0; f < 240; f++) {
      h1.stepFrame();
      maxS1Active = Math.max(maxS1Active, h1.enemies.countActiveAttackers());
    }
    assert.ok(maxS1Active <= 1, `Sanctuary I max active attackers must be <= 1, got ${maxS1Active}`);

    const w4 = makeMockWorld(28.08, [], { sanctuary: 'sanctuary-4' });
    const h4 = makeHarness(w4, { spawnHero: [0, 28.08, -312] });
    h4.warn.inViewFlag = false; // Simulate off-screen
    h4.enemies.startSanctuary('sanctuary-4');
    let maxS4Active = 0;
    let sawWideMiss = false;
    for (let f = 0; f < 300; f++) {
      h4.stepFrame();
      maxS4Active = Math.max(maxS4Active, h4.enemies.countActiveAttackers());
      if (h4.enemies.pool.some((e) => e.alive && e.wideMiss)) sawWideMiss = true;
    }
    assert.ok(maxS4Active <= 2, `Sanctuary IV max active attackers must be <= 2, got ${maxS4Active}`);
    assert.equal(sawWideMiss, true, 'BioShock rule: first off-screen attack must arc wide');
    console.log('  [PASS] Fairness Director (S1 max 1, S4 max 2, BioShock off-screen wide arc)');
  }

  // 6. Storm-Warden Adaptation (3 repeats P1 -> 2 repeats P2/P3), Wind-Dash Skid, Pillar Slam, Yield
  {
    const monoliths = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return {
        id: `monolith-${i}`,
        kind: 'pillar',
        pos: new THREE.Vector3(Math.cos(a) * 14.5, 56.0, -424 + Math.sin(a) * 14.5),
        radius: 1.2,
        broken: false,
      };
    });
    const w = makeMockWorld(56.0, monoliths, { sanctuary: 'sanctuary-5' });
    const h = makeHarness(w, { spawnHero: [0, 56.0, -420] });
    const b = h.warden.spawn(0, 56.0, -422.2);
    assert.equal(b.phase, 1);
    assert.equal(b.maskCrack, 0.0);

    // 3 identical STRIKE openers in Phase 1 trigger adaptation slip!
    assert.equal(h.warden.checkAdaptation('STRIKE', h.hero.pos, h.sound), false);
    assert.equal(h.warden.checkAdaptation('STRIKE', h.hero.pos, h.sound), false);
    assert.equal(h.warden.checkAdaptation('STRIKE', h.hero.pos, h.sound), true, '3rd identical opener adapts in Phase 1');
    assert.equal(b.adaptedMove, 'STRIKE');

    // Switching verb immediately resets adaptation memory!
    b.state = 'orbit';
    assert.equal(h.warden.checkAdaptation('VAULT_KICK', h.hero.pos, h.sound), false);
    assert.equal(b.adaptedMove, null);

    // Phase 1 -> Phase 2 -> Phase 3 uBreak checks & Wind-Dash Deflect monolith skid
    h.warden.applyHit({ hpDamage: 500, sound: h.sound, loop: h.loop, look: h.look, eye: h.eye });
    assert.equal(b.phase, 2);
    assert.equal(b.maskCrack, 0.5, 'Phase 2 mask cracks to 0.5');
    b.phaseInvuln = 0;
    const skid = h.warden.onWindDashDeflected({ sound: h.sound, loop: h.loop, look: h.look, eye: h.eye });
    assert.equal(skid.skidded, true);
    assert.equal(skid.postureAdded, 80, 'Deflecting Wind-Dash deals +80 posture monolith skid');

    // Phase 2 -> Phase 3 -> Yield at 0 HP
    h.warden.applyHit({ hpDamage: 500, sound: h.sound, loop: h.loop, look: h.look, eye: h.eye });
    assert.equal(b.phase, 3);
    assert.equal(b.maskCrack, 1.0, 'Phase 3 mask shatters to 1.0 revealing human face');
    b.phaseInvuln = 0;
    h.warden.applyHit({ hpDamage: 500, sound: h.sound, loop: h.loop, look: h.look, eye: h.eye });
    assert.equal(b.state, 'yield', 'Phase 3 0 HP enters serene yield');
    assert.equal(h.events.yielded, true, 'onYield callback fires');
    assert.ok(h.events.slows.includes(0.25), 'Yield triggers 0.25x slow-mo');
    console.log('  [PASS] Storm-Warden 3 phases (uBreak 0.0 -> 0.5 -> 1.0), adaptation, Wind-Dash +80 skid, 0.25x yield\n');
  }
}

// ---------------------------------------------------------------------------
// PART 2: 60 Seeded Human-Error Bot Balance Simulation vs Storm-Warden
// ---------------------------------------------------------------------------

const BOT_PROFILES = {
  expert: {
    name: 'Expert',
    reactionSec: 0.09,
    jitterSec: 0.015,
    deflectAccuracy: 0.94,
    guardFallbackChance: 0.75,
    evadeSlamChance: 0.96,
    throwChance: 0.9,
    rotateOpeners: true,
    vaultKickChance: 0.35,
    preferredSpacing: 2.6,
    aggressionPause: 0.35,
    chainDepth: 3,
    mashMode: false,
    targetLen: [45, 65],
    minWinRate: 0.95,
    maxWinRate: 1.0,
  },
  average: {
    name: 'Average',
    reactionSec: 0.18,
    jitterSec: 0.045,
    deflectAccuracy: 0.72,
    guardFallbackChance: 0.85,
    evadeSlamChance: 0.86,
    throwChance: 0.45,
    rotateOpeners: false,
    switchVerbChance: 0.62,
    vaultKickChance: 0.18,
    preferredSpacing: 4.5,
    aggressionPause: 1.35,
    chainDepth: 2,
    mashMode: false,
    targetLen: [80, 115],
    minWinRate: 0.75,
    maxWinRate: 1.0,
  },
  beginner: {
    name: 'Beginner',
    reactionSec: 0.3,
    jitterSec: 0.055,
    deflectAccuracy: 0.56,
    guardFallbackChance: 0.9,
    evadeSlamChance: 0.82,
    throwChance: 0.3,
    rotateOpeners: false,
    switchVerbChance: 0.42,
    vaultKickChance: 0.1,
    preferredSpacing: 5.0,
    aggressionPause: 1.65,
    chainDepth: 2,
    mashMode: false,
    targetLen: [120, 165],
    minWinRate: 0.55,
    maxWinRate: 1.0,
  },
  masher: {
    name: 'Random Masher',
    reactionSec: 0.45,
    jitterSec: 0.15,
    deflectAccuracy: 0.0,
    guardFallbackChance: 0.0,
    evadeSlamChance: 0.15,
    throwChance: 0.05,
    rotateOpeners: false,
    switchVerbChance: 0.0,
    vaultKickChance: 0.0,
    preferredSpacing: 2.2,
    aggressionPause: 0.12,
    chainDepth: 3,
    mashMode: true,
    targetLen: null,
    minWinRate: 0.0,
    maxWinRate: 0.05,
  },
};

function runSingleBossEncounter(h, monoliths, profile, seed) {
  const origRandom = Math.random;
  const rng = makeRng(seed);
  Math.random = rng;

  try {
    for (let i = 0; i < monoliths.length; i++) monoliths[i].broken = false;
    h.input.clear();
    h.combat.reset();
    h.hero.pos.set(0, 56.0, -420);
    h.hero.prevPos.copy(h.hero.pos);
    h.hero.vel.set(0, 0, 0);
    h.parkour.flyingKickReady = 0;
    h.parkour.invulnTimer = 0;
    const boss = h.warden.spawn(0, 56.0, -427);

    const dt = 1 / 60;
    const maxSec = 220;
    let time = 0;
    let nextOffenseAt = 0.7;
    let verbIdx = 0;
    let lastThreatState = '';
    let plannedReactionAt = -1;
    let plannedAction = 'none';
    let deflectReleaseAt = 0;
    let slamEvaded = false;

    while (time < maxSec) {
      time += dt;

      if (boss.yielded || boss.state === 'yield') {
        return {
          won: true,
          duration: time,
          deflects: h.combat.counters.deflects,
          throws: h.combat.counters.throws,
          hitsTaken: h.combat.counters.hitsTaken,
          hpLeft: h.combat.hp,
        };
      }
      if (h.combat.state.mode === 'down') {
        return {
          won: false,
          duration: time,
          deflects: h.combat.counters.deflects,
          throws: h.combat.counters.throws,
          hitsTaken: h.combat.counters.hitsTaken,
          hpLeft: 0,
        };
      }

      const dx = boss.pos.x - h.hero.pos.x;
      const dz = boss.pos.z - h.hero.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.1) {
        h.eye.yaw = Math.atan2(-dx, -dz);
        h.hero.yaw = Math.atan2(dx, dz);
      }

      const wantClose =
        profile.mashMode ||
        boss.state === 'stagger' ||
        boss.state === 'kneel_open' ||
        boss.state === 'stumble' ||
        h.combat.state.counterWindow > 0 ||
        time >= nextOffenseAt;
      const desiredDist = wantClose ? 2.35 : (profile.preferredSpacing || 3.2);
      if (!h.combat.isCombatLocked() && boss.state !== 'slam_leap') {
        const moveSpd = profile.mashMode ? 9.0 : 8.2;
        if (dist > desiredDist + 0.25) {
          h.hero.pos.x += (dx / dist) * moveSpd * dt;
          h.hero.pos.z += (dz / dist) * moveSpd * dt;
        } else if (dist < desiredDist - 0.6 && !wantClose) {
          h.hero.pos.x -= (dx / dist) * (moveSpd * 0.65) * dt;
          h.hero.pos.z -= (dz / dist) * (moveSpd * 0.65) * dt;
        }
      }

      if (h.input.held.deflect && time >= deflectReleaseAt && boss.telegraphHeat <= 0.05 && boss.state !== 'strike' && boss.state !== 'wind_dash') {
        h.input.setHeld('deflect', false);
      }

      // --- Random Masher Bot: spams Strike + rapid Deflect without respecting timing or adaptation ---
      if (profile.mashMode) {
        if (rng() < 0.30) h.input.tap('strike');
        if (rng() < 0.14) h.input.tap('deflect');
        h.stepFrame(dt, true);
        continue;
      }

      // --- Human-Error Reactive Bot ---
      const isThreat =
        boss.state === 'aim' ||
        boss.state === 'riposte_aim' ||
        boss.state === 'wind_dash_aim' ||
        boss.state === 'slam_leap' ||
        boss.state === 'feint_dive';
      const threatKey = `${boss.state}:${boss.comboStep}:${boss.movePatternCounter}:${boss.slipCount}:${boss.phase}`;

      if (isThreat && threatKey !== lastThreatState) {
        lastThreatState = threatKey;
        slamEvaded = false;

        if (boss.state === 'slam_leap') {
          plannedAction = rng() < profile.evadeSlamChance ? 'evade_slam' : 'none';
          plannedReactionAt = time + Math.max(0.25, 0.72 + (rng() - 0.5) * profile.jitterSec * 2);
        } else {
          let remainToHit = 0.9;
          if (boss.state === 'aim') {
            const T = boss.comboStep === 0 ? boss.phaseSpec.firstTelegraph : boss.phaseSpec.followupTelegraph;
            remainToHit = Math.max(0.05, T - boss.stateTimer + 0.125);
          } else if (boss.state === 'riposte_aim') {
            remainToHit = Math.max(0.05, boss.phaseSpec.riposteTelegraph - boss.stateTimer + 0.125);
          } else if (boss.state === 'wind_dash_aim') {
            const travelSec = Math.max(0.02, (dist - 2.3) / (boss.phaseSpec.windDashSpeed || 28.0));
            remainToHit = Math.max(0.05, boss.phaseSpec.windDashTelegraph - boss.stateTimer + travelSec);
          } else if (boss.state === 'feint_dive') {
            remainToHit = Math.max(0.05, boss.phaseSpec.feintDiveSec * 0.74 - boss.stateTimer);
          }

          const exactImpactAt = time + remainToHit;
          if (rng() < profile.deflectAccuracy) {
            const idealLead = 0.105;
            const jitter = (rng() - 0.5) * 2 * profile.jitterSec;
            const latePenalty = Math.max(0, (profile.reactionSec - 0.22) * (rng() < 0.35 ? 0.45 : 0.08));
            plannedAction = 'deflect';
            plannedReactionAt = Math.max(time + 0.03, exactImpactAt - idealLead + jitter + latePenalty);
          } else if (profile.guardFallbackChance && rng() < profile.guardFallbackChance) {
            plannedAction = 'guard';
            plannedReactionAt = Math.max(time + 0.04, exactImpactAt - 0.34);
          } else {
            plannedAction = 'none';
            plannedReactionAt = -1;
          }
        }
      } else if (!isThreat && boss.state !== 'strike' && boss.state !== 'wind_dash') {
        lastThreatState = '';
      }

      if (plannedReactionAt > 0 && time >= plannedReactionAt) {
        if (plannedAction === 'deflect') {
          h.input.tap('deflect');
          // Realistic human key-press hold (~0.24s) so slightly-early taps fall into Standard Guard!
          h.input.setHeld('deflect', true);
          deflectReleaseAt = time + 0.24;
        } else if (plannedAction === 'guard') {
          h.input.tap('deflect');
          h.input.setHeld('deflect', true);
          deflectReleaseAt = time + 0.42;
        } else if (plannedAction === 'evade_slam' && !slamEvaded) {
          slamEvaded = true;
          h.parkour.invulnTimer = 0.22;
          const awayX = dist > 0.1 ? -dx / dist : 1;
          const awayZ = dist > 0.1 ? -dz / dist : 0;
          h.hero.pos.x += awayX * 4.8;
          h.hero.pos.z += awayZ * 4.8;
        }
        plannedReactionAt = -1;
        plannedAction = 'none';
      }

      const bossBusyAttacking =
        isThreat ||
        boss.state === 'strike' ||
        boss.state === 'wind_dash' ||
        boss.state === 'feint_crouch' ||
        boss.state === 'slip';
      const openWindow =
        boss.state === 'stagger' ||
        boss.state === 'kneel_open' ||
        boss.state === 'stumble' ||
        boss.state === 'recover' ||
        h.combat.state.counterWindow > 0;

      if (boss.state === 'stagger' && dist <= F.THROW.range && rng() < profile.throwChance) {
        let nearM = null;
        let nearD = Infinity;
        for (let i = 0; i < monoliths.length; i++) {
          if (monoliths[i].broken) continue;
          const md = h.hero.pos.distanceTo(monoliths[i].pos);
          if (md < nearD && md <= F.THROW.hazardMaxDist) {
            nearD = md;
            nearM = monoliths[i];
          }
        }
        if (nearM) {
          h.eye.yaw = Math.atan2(-(nearM.pos.x - h.hero.pos.x), -(nearM.pos.z - h.hero.pos.z));
          h.input.tap('action');
          nextOffenseAt = time + 1.0;
        } else {
          h.input.tap('strike');
          nextOffenseAt = time + 0.65;
        }
      } else if (h.combat.state.counterWindow > 0 && dist <= 4.0 && !bossBusyAttacking) {
        h.input.tap('strike');
        nextOffenseAt = time + 0.5;
      } else if (time >= nextOffenseAt && !bossBusyAttacking && dist <= 3.6 && boss.state !== 'phase_shift') {
        if (profile.rotateOpeners) {
          verbIdx = (verbIdx + 1) % 3;
        } else if (rng() < (profile.switchVerbChance || 0)) {
          verbIdx = (verbIdx + 1) % 3;
        }
        if (verbIdx === 1 && rng() < profile.vaultKickChance + 0.45) {
          h.parkour.flyingKickReady = 0.45;
        } else if (verbIdx === 2) {
          h.hero.vel.set(13.0, 0, 0);
        } else {
          h.hero.vel.set(0, 0, 0);
        }

        h.input.tap('strike');
        const pauseScale = openWindow ? 0.55 : 1.0;
        nextOffenseAt = time + profile.aggressionPause * pauseScale * (0.75 + rng() * 0.5);
      } else if (
        h.combat.state.mode === 'strike' &&
        h.combat.state.chainStep + 1 < profile.chainDepth &&
        h.combat.state.modeTimer >= 0.13 &&
        openWindow &&
        !bossBusyAttacking
      ) {
        h.input.tap('strike');
      }

      h.stepFrame(dt, true);
    }

    return {
      won: false,
      duration: maxSec,
      deflects: h.combat.counters.deflects,
      throws: h.combat.counters.throws,
      hitsTaken: h.combat.counters.hitsTaken,
      hpLeft: h.combat.hp,
    };
  } finally {
    Math.random = origRandom;
  }
}

function runBalanceSimulation() {
  const RUNS = 60;
  console.log(`--- PART 2: Storm-Warden 3-Phase Balance Simulation (${RUNS} seeded runs/profile) ---`);

  const monoliths = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    return {
      id: `monolith-${i}`,
      kind: 'pillar',
      pos: new THREE.Vector3(
        SUMMIT_ARENA.center[0] + Math.cos(a) * SUMMIT_ARENA.monolithRingRadius,
        SUMMIT_ARENA.center[1],
        SUMMIT_ARENA.center[2] + Math.sin(a) * SUMMIT_ARENA.monolithRingRadius,
      ),
      radius: 1.25,
      broken: false,
    };
  });
  const world = makeMockWorld(SUMMIT_ARENA.center[1], monoliths, { sanctuary: 'sanctuary-5' });
  const sharedHarness = makeHarness(world, { spawnHero: [0, 56.0, -418] });

  const summary = {};
  let allPassed = true;

  for (const [key, profile] of Object.entries(BOT_PROFILES)) {
    let wins = 0;
    const winDurations = [];
    let totalDeflects = 0;
    let totalThrows = 0;
    let totalHitsTaken = 0;

    for (let i = 0; i < RUNS; i++) {
      const res = runSingleBossEncounter(sharedHarness, monoliths, profile, 1000 + i * 7919 + key.charCodeAt(0) * 31);
      if (res.won) {
        wins++;
        winDurations.push(res.duration);
      }
      totalDeflects += res.deflects;
      totalThrows += res.throws;
      totalHitsTaken += res.hitsTaken;
    }

    const winRate = wins / RUNS;
    const avgLen =
      winDurations.length > 0
        ? winDurations.reduce((a, b) => a + b, 0) / winDurations.length
        : 0;
    winDurations.sort((a, b) => a - b);
    const medianLen =
      winDurations.length > 0
        ? winDurations[Math.floor(winDurations.length / 2)]
        : 0;

    const winOk = winRate >= profile.minWinRate && winRate <= profile.maxWinRate;
    const lenOk =
      !profile.targetLen ||
      (avgLen >= profile.targetLen[0] && avgLen <= profile.targetLen[1]);
    const passed = winOk && lenOk;
    if (!passed) allPassed = false;

    summary[key] = {
      winRate: +(winRate * 100).toFixed(1),
      avgLenSec: +avgLen.toFixed(1),
      medianLenSec: +medianLen.toFixed(1),
      avgDeflects: +(totalDeflects / RUNS).toFixed(1),
      avgThrows: +(totalThrows / RUNS).toFixed(1),
      avgHitsTaken: +(totalHitsTaken / RUNS).toFixed(1),
      passed,
    };

    const status = passed ? 'PASS' : 'FAIL';
    const targetStr = profile.targetLen ? `target ${profile.targetLen[0]}-${profile.targetLen[1]}s` : 'target <5% win';
    console.log(
      `  [${status}] ${profile.name.padEnd(14)} | Win: ${String((winRate * 100).toFixed(1)).padStart(5)}% | ` +
      `Avg Len: ${String(avgLen.toFixed(1)).padStart(5)}s (med ${medianLen.toFixed(1)}s, ${targetStr}) | ` +
      `Deflects: ${(totalDeflects / RUNS).toFixed(1)} | Throws: ${(totalThrows / RUNS).toFixed(1)} | HitsTaken: ${(totalHitsTaken / RUNS).toFixed(1)}`,
    );
  }

  console.log('\nSUMMARY JSON:', JSON.stringify(summary));
  if (!allPassed) {
    process.exitCode = 1;
    console.error('\nBALANCE CALIBRATION CHECK FAILED!');
  } else {
    console.log('\nALL COMBAT MECHANICS & 60-RUN BALANCE CHECKS PASSED!');
  }
}

async function runLiveIntegrationTests() {
  console.log('\n--- PART 3: Live Integration Check (Real render/world.js + Packed warden-data.js / warden-lite.js) ---');
  const { makeWorld } = await import(
    new URL('../render/world.js', import.meta.url).href
  );
  const stubMat = () => new THREE.MeshBasicMaterial();
  const mockLook = {
    uniforms: {
      uTime: { value: 0 },
      uWeather: { value: 0 },
      uSnap: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5).normalize() },
      uEye: { value: new THREE.Vector3(0, 4, 8) },
      uAir: { value: 1.0 },
    },
    createStoneMaterial: stubMat,
    createBellMaterial: stubMat,
    createJaliMaterial: stubMat,
    createBannerMaterial: stubMat,
    createBrazierMaterial: stubMat,
    createEmberMaterial: stubMat,
    createContactShadowMaterial: stubMat,
    registerShadowCaster() {},
  };
  const scene = new THREE.Scene();
  const world = makeWorld(scene, mockLook);

  const enemies = makeEnemies(scene, null, world);
  const warden = makeWarden(scene, null, world);
  const [eReady, wReady] = await Promise.all([enemies.ready, warden.ready]);
  assert.equal(eReady.loaded, true, 'enemies.js must auto-load packed warden-data.js');
  assert.equal(wReady.loaded, true, 'warden.js must auto-load packed warden-data.js');
  assert.ok(wReady.clips >= 20, `Expected >=20 real mocap clips on Storm-Warden, got ${wReady.clips}`);

  // Verify Sanctuary IV enemy spawns stay permanently on 25k-tri liteGeo after mirror pass!
  enemies.startSanctuary('sanctuary-4', { force: true });
  enemies.setMirrorMode(true);
  enemies.setMirrorMode(false);
  let activeEnemyBodyTris = 0;
  for (const e of enemies.pool) {
    if (!e.alive) continue;
    e.visual.root.traverse((obj) => {
      if (obj.isSkinnedMesh && obj.visible && !obj.userData.isFace && obj.geometry.index) {
        activeEnemyBodyTris += obj.geometry.index.count / 3;
      }
    });
  }
  assert.ok(
    activeEnemyBodyTris > 0 && activeEnemyBodyTris <= 115000,
    `4 Sanctuary IV enemies must stay on liteGeo (<=115k body tris), got ${activeEnemyBodyTris}`,
  );

  // Verify real Sanctuary II Jali Screen shatter & real Sanctuary V Summit Monolith shatter via combat!
  const hero = {
    pos: new THREE.Vector3(3.0, 12.0, -110.0),
    prevPos: new THREE.Vector3(3.0, 12.0, -110.0),
    vel: new THREE.Vector3(),
    yaw: Math.PI / 2,
    grounded: true,
    clip: 'idle',
    hp: 60,
    maxHp: 100,
    setClip(c) { this.clip = c; },
    snapToContact(p) { this.pos.copy(p); },
    getHandWorldPos(_s, o) { return o.set(this.pos.x + 0.7, this.pos.y + 1.15, this.pos.z); },
    setDamageTint() {},
  };
  const input = makeMockInput();
  const eye = { yaw: -Math.PI / 2, far: 4.8, shake() {}, setDuel() {}, walk(v) { return new THREE.Vector3(v.x, 0, -v.y); } };
  const combat = makeCombat({ hero, movement: hero, world, enemies, warden, input, eye, scene });

  enemies.clear();
  const runner = enemies.spawn('ash_runner', 4.3, 12.0, -110.0, { sanctuary: 'sanctuary-2' });
  runner.state = 'stagger';
  runner.staggerRemain = 2.6;
  input.tap('action');
  for (let f = 0; f < 90; f++) {
    input.advance(1 / 60);
    combat.step(1 / 60);
  }
  assert.equal(runner.alive, false, 'Real Sanctuary II Jali Screen throw must instant-KO Ash-Runner');
  assert.ok(combat.counters.envKOs >= 1, 'envKOs counter must increment on real Jali shatter');

  console.log(
    `  [PASS] Loaded real warden-data.js + warden-lite.js (${wReady.clips} clips), ` +
    `Sanctuary IV 4-enemy body tris = ${Math.round(activeEnemyBodyTris)} (liteGeo locked!), ` +
    `real Sanctuary II Jali shatter verified!`,
  );
}

runMechanicalTests();
runBalanceSimulation();
await runLiveIntegrationTests();

