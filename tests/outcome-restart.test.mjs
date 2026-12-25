import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { test } from "node:test";

// Node needs the extension on the TypeScript imports that Vite resolves.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && !extname(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { ESCAPE_GATE } = await import("../src/game/content/campaign.ts");
const { MISSION_POINTS } = await import("../src/game/content/mission.ts");
const { createMissionConfig } = await import("../src/game/content/progression.ts");
const { GameSimulation } = await import("../src/game/simulation/GameSimulation.ts");

const IDLE = {
  moveX: 0,
  moveY: 0,
  sprint: false,
  interactHeld: false,
  interactPressed: false,
  scanPressed: false,
  firePressed: false,
  pausePressed: false,
  intelPressed: false,
};

const START_PHASE = {
  "ghost-signal": "insertion",
  "storm-window": "mission",
  "cinder-vector": "mission",
};

const START_ALARMS = {
  "ghost-signal": 0,
  "storm-window": 1,
  "cinder-vector": 0,
};

const config = (op) => createMissionConfig(op, "breach-rig");

function begin(sim, op) {
  sim.configure(config(op));
  sim.startMission();
  return sim.getSnapshot();
}

function assertCleanStart(fresh, op) {
  assert.equal(fresh.phase, START_PHASE[op]);
  assert.equal(fresh.elapsed, 0);
  assert.equal(fresh.player.health, fresh.player.maxHealth);
  assert.equal(fresh.projectiles.length, 0);
  assert.deepEqual(fresh.stats, {
    scansUsed: 0,
    shotsFired: 0,
    enemiesNeutralized: 0,
    damageTaken: 0,
    alarmsTriggered: START_ALARMS[op],
  });
}

function stepToward(sim, target, dt, extra = {}) {
  const pos = sim.getSnapshot().player.position;
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const moveX = Math.abs(dx) > 0.25 ? Math.sign(dx) : 0;
  const moveY = Math.abs(dz) > 0.25 ? -Math.sign(dz) : 0;
  sim.update(dt, { ...IDLE, moveX, moveY, sprint: true, ...extra });
}

for (const op of ["ghost-signal", "storm-window", "cinder-vector"]) {
  for (const outcome of ["failed", "complete"]) {
    test(`${op}: restart after a ${outcome} run starts clean`, () => {
      const sim = new GameSimulation(config(op));
      sim.seedReviewOutcome(outcome);
      assert.equal(sim.getSnapshot().phase, outcome);
      const fresh = begin(sim, op);
      assert.notEqual(fresh.phase, outcome);
      assertCleanStart(fresh, op);
    });
  }
}

test("a finished run ignores pause input and does not advance time", () => {
  for (const outcome of ["failed", "complete"]) {
    const sim = new GameSimulation(config("ghost-signal"));
    sim.seedReviewOutcome(outcome);
    const before = sim.getSnapshot().elapsed;
    sim.togglePause();
    sim.update(0.05, { ...IDLE, pausePressed: true });
    assert.equal(sim.getSnapshot().phase, outcome);
    assert.equal(sim.getSnapshot().elapsed, before);
  }
});

test("a pause does not survive a restart", () => {
  const sim = new GameSimulation(config("storm-window"));
  assert.equal(begin(sim, "storm-window").phase, "mission");
  sim.togglePause();
  assert.equal(sim.getSnapshot().phase, "paused");
  assert.equal(begin(sim, "storm-window").phase, "mission");
});

test("ghost-signal: played loss reaches failed and restarts with combat cleared", () => {
  const sim = new GameSimulation(config("ghost-signal"));
  sim.startMission();
  let frames = 0;
  while (sim.getSnapshot().phase !== "failed" && frames < 4000) {
    const state = sim.getSnapshot();
    if (!state.insertionComplete) {
      const dist = Math.hypot(
        state.player.position.x - MISSION_POINTS.deployPad.x,
        state.player.position.z - MISSION_POINTS.deployPad.z,
      );
      if (dist > 1.2) {
        stepToward(sim, MISSION_POINTS.deployPad, 1 / 30);
      } else {
        sim.update(1 / 30, { ...IDLE, interactHeld: true });
      }
    } else {
      const guard = state.guards[0];
      if (!state.alert) {
        stepToward(sim, guard.position, 1 / 30, { firePressed: true });
      } else {
        const dist = Math.hypot(
          state.player.position.x - guard.position.x,
          state.player.position.z - guard.position.z,
        );
        if (dist > 5) {
          stepToward(sim, guard.position, 1 / 30);
        } else {
          sim.update(1 / 30, IDLE);
        }
      }
    }
    frames += 1;
  }

  assert.equal(sim.getSnapshot().phase, "failed");
  assert.equal(sim.getSnapshot().player.health, 0);
  assert.equal(sim.getSnapshot().alert, true);
  assert.ok(sim.getSnapshot().stats.damageTaken >= sim.getSnapshot().player.maxHealth);

  const fresh = begin(sim, "ghost-signal");
  assertCleanStart(fresh, "ghost-signal");
  assert.equal(fresh.alert, false);
  assert.equal(fresh.ui.alarm, false);
});

test("ghost-signal: played win through extraction reaches complete and restarts clean", () => {
  const sim = new GameSimulation(config("ghost-signal"));
  sim.startMission();
  let frames = 0;

  const walkTo = (points) => {
    let idx = 0;
    while (idx < points.length && sim.getSnapshot().phase !== "failed" && frames < 6000) {
      const pos = sim.getSnapshot().player.position;
      if (Math.hypot(pos.x - points[idx].x, pos.z - points[idx].z) < 0.7) {
        idx += 1;
      } else {
        stepToward(sim, points[idx], 1 / 60);
      }
      frames += 1;
    }
  };

  walkTo([{ x: -15.2, z: 10.4 }, MISSION_POINTS.deployPad]);
  while (!sim.getSnapshot().insertionComplete && frames < 6000) {
    sim.update(1 / 60, { ...IDLE, interactHeld: true });
    frames += 1;
  }

  walkTo([
    { x: -15.2, z: -2.5 },
    { x: 14.8, z: -2.5 },
    { x: 14.8, z: 4.8 },
    MISSION_POINTS.surveyPoint,
  ]);
  sim.update(1 / 60, { ...IDLE, scanPressed: true });
  frames += 1;

  walkTo([
    { x: 14.8, z: -2.2 },
    { x: 6.2, z: -2.2 },
    MISSION_POINTS.terminal,
  ]);
  while (!sim.getSnapshot().hackComplete && sim.getSnapshot().phase !== "failed" && frames < 6000) {
    sim.update(1 / 60, { ...IDLE, interactHeld: true });
    frames += 1;
  }

  walkTo([MISSION_POINTS.core]);
  while (!sim.getSnapshot().coreCollected && sim.getSnapshot().phase !== "failed" && frames < 6000) {
    sim.update(1 / 60, { ...IDLE, interactHeld: true });
    frames += 1;
  }

  walkTo([{ x: 9.5, z: -13.5 }]);
  while (!sim.getSnapshot().combatComplete && sim.getSnapshot().phase !== "failed" && frames < 6000) {
    const state = sim.getSnapshot();
    const drone = state.guards.find((guard) => guard.id === "relay-drone");
    const target = !state.turret.destroyed ? state.turret.position : drone.position;
    if (state.player.fireCooldown <= 0.06) {
      stepToward(sim, target, 1 / 60, { firePressed: state.player.fireCooldown <= 0 });
    } else {
      const dir = Math.floor(frames / 25) % 2 === 0 ? 1 : -1;
      sim.update(1 / 60, { ...IDLE, moveX: dir, moveY: 0, sprint: true });
    }
    frames += 1;
  }

  walkTo([
    { x: 7.5, z: -2.5 },
    { x: -16.1, z: -2.5 },
    MISSION_POINTS.extraction,
  ]);
  while (sim.getSnapshot().phase === "mission" && frames < 6000) {
    sim.update(1 / 60, { ...IDLE, interactHeld: true });
    frames += 1;
  }

  assert.equal(sim.getSnapshot().phase, "complete");
  assert.equal(sim.getSnapshot().coreCollected, true);
  assert.equal(sim.getSnapshot().combatComplete, true);
  assert.ok(sim.getSnapshot().stats.enemiesNeutralized >= 2);

  const fresh = begin(sim, "ghost-signal");
  assertCleanStart(fresh, "ghost-signal");
  assert.equal(fresh.insertionComplete, false);
  assert.equal(fresh.coreCollected, false);
  assert.equal(fresh.doorOpen, false);
  assert.equal(fresh.turret.active, false);
});

test("cinder-vector: played storm-gate escape reaches complete and restarts clean", () => {
  const sim = new GameSimulation(config("cinder-vector"));
  sim.startMission();
  const route = [
    { x: -14.2, z: -13.5 },
    { x: 14.2, z: -13.5 },
    ESCAPE_GATE,
  ];
  let idx = 0;
  let frames = 0;
  while (sim.getSnapshot().phase === "mission" && frames < 2000) {
    const pos = sim.getSnapshot().player.position;
    if (idx < route.length - 1 && Math.hypot(pos.x - route[idx].x, pos.z - route[idx].z) < 0.8) {
      idx += 1;
    }
    stepToward(sim, route[idx], 1 / 60);
    frames += 1;
  }

  assert.equal(sim.getSnapshot().phase, "complete");
  const fresh = begin(sim, "cinder-vector");
  assertCleanStart(fresh, "cinder-vector");
});
