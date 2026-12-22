import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { test } from "node:test";
import { Group, Scene } from "three";

// Node needs the extension on the TypeScript imports that Vite resolves.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && !extname(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { MISSION_POINTS } = await import("../src/game/content/mission.ts");
const { createMissionConfig } = await import("../src/game/content/progression.ts");
const { GameSimulation } = await import("../src/game/simulation/GameSimulation.ts");
const { GameRuntime } = await import("../src/render/app/GameRuntime.ts");

function startMission(simulation, operation) {
  simulation.configure(createMissionConfig(operation, "breach-rig"));
  simulation.startMission();
  return simulation.getSnapshot();
}

function createSimulation() {
  return new GameSimulation(createMissionConfig("ghost-signal", "breach-rig"));
}

test("Storm Window starts with every living guard on alert", () => {
  const state = startMission(createSimulation(), "storm-window");
  assert.equal(state.alert, true);
  assert.equal(state.guards.length, 3);
  for (const guard of state.guards) {
    assert.equal(guard.alert, true, guard.id);
  }
});

test("escape hides deactivated guards and guards left in the renderer cache", () => {
  const simulation = createSimulation();
  // These renderer methods only need scene objects, so no WebGL context is required.
  const runtime = Object.assign(Object.create(GameRuntime.prototype), {
    scene: new Scene(),
    guardMeshes: new Map(),
  });

  runtime.updateGuards(startMission(simulation, "storm-window"));
  assert.equal(runtime.guardMeshes.size, 3);
  for (const [id, visual] of runtime.guardMeshes) {
    assert.equal(visual.root.visible, true, id);
    assert.equal(visual.vision.visible, true, id);
  }

  runtime.updateGuards(startMission(simulation, "cinder-vector"));
  for (const [id, visual] of runtime.guardMeshes) {
    assert.equal(visual.root.visible, false, id);
    assert.equal(visual.vision.visible, false, id);
  }

  const replay = startMission(simulation, "ghost-signal");
  runtime.updateGuards(replay);
  for (const guard of replay.guards) {
    assert.equal(runtime.guardMeshes.get(guard.id).root.visible, true, guard.id);
  }
  assert.equal(runtime.guardMeshes.get("sentinel-beta").root.visible, false);
});

test("the same extraction marker moves from the storm gate back to the berth", () => {
  const simulation = createSimulation();
  const extraction = new Group();
  const runtime = Object.assign(Object.create(GameRuntime.prototype), {
    objectiveMarkers: { extraction, deploy: new Group() },
    relayMarker: new Group(),
  });

  const escape = startMission(simulation, "cinder-vector");
  runtime.updateObjectiveMarkers(escape);
  assert.deepEqual(extraction.position.toArray(), [escape.gate.x, 0, escape.gate.z]);
  assert.equal(extraction.visible, true);

  runtime.updateObjectiveMarkers(startMission(simulation, "ghost-signal"));
  assert.deepEqual(extraction.position.toArray(), [MISSION_POINTS.extraction.x, 0, MISSION_POINTS.extraction.z]);
  assert.equal(extraction.visible, false);
});
