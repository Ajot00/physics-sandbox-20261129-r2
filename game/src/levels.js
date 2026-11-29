// Authored scene geometry and reference trusses for every game mode.
import { seededRandom, randomBetween } from './random.js';
import { CHALLENGES, challengeById } from './challenges.js';
import { addMember, createJoint, createTruss } from './truss.js';
import { createVehicle } from './vehicle.js';

const SCENES = {
  creek: { sky: '#f2aa69', water: '#4c91a0', rock: '#885b4f', label: 'WILLOW CREEK', season: 'amber' },
  river: { sky: '#e3a66c', water: '#397f94', rock: '#887463', label: 'SILVER RIVER', season: 'gold' },
  harbour: { sky: '#eca16c', water: '#326d86', rock: '#816e61', label: 'OLD HARBOUR', season: 'coral' },
  garden: { sky: '#f0b17a', water: '#478d91', rock: '#777762', label: 'HANGING GARDEN', season: 'green' },
  channel: { sky: '#dcaa78', water: '#347993', rock: '#8a6b59', label: 'BOAT CHANNEL', season: 'blue' },
  quake: { sky: '#da9a67', water: '#4d8283', rock: '#896458', label: 'FAULT LINE', season: 'red' },
  meadow: { sky: '#e8ba7d', water: '#4d9589', rock: '#777b61', label: 'MEADOW BROOK', season: 'green' },
  canyon: { sky: '#ef9460', water: '#386e7e', rock: '#a84f38', label: 'GRAND CANYON', season: 'copper' },
  free: { sky: '#e7a271', water: '#3d8491', rock: '#8b705d', label: 'SPANWRIGHT VALLEY', season: 'amber' },
  demolition: { sky: '#e59a63', water: '#3d7783', rock: '#98553f', label: 'BREAKWATER YARD', season: 'copper' },
};

// Creates the shared scene container used by all modes.
function createScene(sceneId, seed) {
  const random = seededRandom(seed);
  const palette = SCENES[sceneId] ?? SCENES.creek;
  return {
    seed,
    random,
    sceneId,
    palette,
    title: palette.label,
    truss: createTruss(),
    vehicles: [],
    debris: [],
    scenery: [],
    budget: 0,
    spent: 0,
    gapStart: 5,
    gapEnd: 11,
    deckY: 9,
    floorY: 15,
    startX: 3,
    endX: 13,
    objective: '',
    tutorial: 'DRAG JOINT TO JOINT  •  SPACE TESTS YOUR SPAN',
    mode: 'challenge',
    challengeId: 1,
    boatChannel: false,
    shake: 0,
    testTime: 0,
  };
}

// Adds two fixed cliff anchors and a subtle river floor.
function buildBanks(scene, gap, deckY) {
  const truss = scene.truss;
  scene.gapStart = 5;
  scene.gapEnd = 5 + gap;
  scene.deckY = deckY;
  scene.floorY = deckY + 6.2;
  scene.startX = scene.gapStart - 1.7;
  scene.endX = scene.gapEnd + 1.35;
  createJoint(truss, scene.gapStart, deckY, true, 'west bank');
  createJoint(truss, scene.gapEnd, deckY, true, 'east bank');
  createJoint(truss, scene.gapStart, deckY + 2.5, true, 'west shelf');
  createJoint(truss, scene.gapEnd, deckY + 2.5, true, 'east shelf');
  scene.scenery.push({ type: 'bank', x: scene.gapStart, y: deckY, side: 'west' });
  scene.scenery.push({ type: 'bank', x: scene.gapEnd, y: deckY, side: 'east' });
  scene.scenery.push({ type: 'ridge', x: scene.gapStart - 1.4, y: deckY + 1.7, side: 'west' });
  scene.scenery.push({ type: 'ridge', x: scene.gapEnd + 1.4, y: deckY + 1.7, side: 'east' });
}

// Adds deterministic fixed road joints across a deck.
function buildRoadDeck(scene, spacing = 2) {
  const { truss, gapStart, gapEnd, deckY } = scene;
  const approachWest = createJoint(truss, gapStart - 2, deckY, true, 'west approach');
  const joints = [approachWest, truss.joints[0]];
  const segments = Math.ceil((gapEnd - gapStart) / spacing);
  for (let index = 1; index < segments; index += 1) {
    const x = gapStart + (gapEnd - gapStart) * index / segments;
    joints.push(createJoint(truss, x, deckY, false, 'deck'));
  }
  joints.push(truss.joints[1]);
  const approachEast = createJoint(truss, gapEnd + 2, deckY, true, 'east approach');
  joints.push(approachEast);
  for (let index = 0; index < joints.length - 1; index += 1) {
    addMember(truss, joints[index], joints[index + 1], 'road', { kind: 'deck' });
  }
  scene.deckJoints = joints;
  return joints;
}

// Triangulates the bridge with efficient alternating diagonals.
function buildTrussBracing(scene, material = 'wood') {
  const joints = scene.deckJoints ?? [];
  if (joints.length < 3) return;
  const bottom = joints.slice(1, -1);
  const upper = bottom.map((joint, index) => createJoint(
    scene.truss,
    joint.x,
    joint.y - 1.7,
    false,
    `truss ${index + 1}`,
  ));
  for (let index = 0; index < bottom.length; index += 1) {
    addMember(scene.truss, bottom[index], upper[index], material);
    if (index > 0) addMember(scene.truss, upper[index - 1], upper[index], material);
    const left = index === 0 ? joints[0] : bottom[index - 1];
    addMember(scene.truss, left, upper[index], material);
    if (index < bottom.length - 1) addMember(scene.truss, upper[index], bottom[index + 1], material);
  }
  addMember(scene.truss, joints[joints.length - 1], upper[upper.length - 1], material);
  scene.upperJoints = upper;
}

// Adds two suspension towers and tension-only cables over the span.
function buildCableStays(scene, material = 'steel') {
  const { truss, gapStart, gapEnd, deckY } = scene;
  const center = (gapStart + gapEnd) * 0.5;
  const towerHeight = Math.min(4.8, (gapEnd - gapStart) * 0.28);
  const towers = [
    createJoint(truss, center - 2.2, deckY - towerHeight, false, 'tower'),
    createJoint(truss, center + 2.2, deckY - towerHeight, false, 'tower'),
  ];
  for (const tower of towers) {
    const foot = scene.deckJoints.reduce((near, joint) => Math.abs(joint.x - tower.x) < Math.abs(near.x - tower.x) ? joint : near);
    addMember(truss, foot, tower, material);
    const neighbors = scene.deckJoints.filter((joint) => Math.abs(joint.x - tower.x) < 6);
    for (const joint of neighbors) addMember(truss, tower, joint, 'cable', { kind: 'stay' });
  }
  scene.towers = towers;
}

// Builds a known-good reference solution for the selected challenge.
export function buildReferenceBridge(scene, challenge) {
  const spacing = challenge.gap > 20 ? 2.5 : 2;
  buildRoadDeck(scene, spacing);
  const primary = challenge.id === 1 ? 'wood' : 'steel';
  buildTrussBracing(scene, primary);
  if (challenge.id >= 4) buildCableStays(scene, challenge.id === 4 ? 'wood' : 'steel');
  if (challenge.id === 5) {
    scene.boatChannel = true;
    scene.scenery.push({ type: 'boat', x: (scene.gapStart + scene.gapEnd) * 0.5, y: scene.floorY - 1.2 });
  }
  scene.spent = scene.truss.members.reduce((total, member) => {
    const a = scene.truss.joints.find((joint) => joint.id === member.a);
    const b = scene.truss.joints.find((joint) => joint.id === member.b);
    const cost = member.material === 'road' ? 7 : member.material === 'wood' ? 3 : member.material === 'steel' ? 8 : 4;
    return total + Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * cost);
  }, 0);
  return scene;
}

// Adds named atmospheric scenery using only the seeded generator.
function scatterScenery(scene, count = 28) {
  for (let index = 0; index < count; index += 1) {
    scene.scenery.push({
      type: index % 3 === 0 ? 'pine' : index % 3 === 1 ? 'scrub' : 'strata',
      x: randomBetween(scene.random, 0, scene.gapEnd + 8),
      y: randomBetween(scene.random, 1, scene.deckY + 0.6),
      scale: randomBetween(scene.random, 0.45, 1.5),
      layer: index % 3,
    });
  }
}

// Loads a numbered challenge, free build, or demolition yard.
export function loadLevel(options = {}) {
  const mode = options.mode ?? 'challenge';
  const seed = options.seed ?? 7;
  if (mode === 'freebuild') return buildFreeBuildScene(seed);
  if (mode === 'demolition') return buildDemolitionScene(seed);
  const challenge = challengeById(Number(options.level ?? 1));
  const scene = createScene(challenge.scene, seed);
  scene.mode = 'challenge';
  scene.challengeId = challenge.id;
  scene.budget = challenge.budget;
  scene.objective = challenge.objective;
  const deckY = challenge.id === 8 ? 9 : 8.6;
  buildBanks(scene, challenge.gap, deckY);
  scatterScenery(scene, challenge.id === 8 ? 48 : 28);
  if (options.solution !== false) buildReferenceBridge(scene, challenge);
  const vehicle = createVehicle(challenge.vehicle, scene.startX, 1, { trailer: challenge.id === 8, y: deckY - 0.3 });
  scene.vehicles.push(vehicle);
  if (challenge.id === 7) scene.vehicles.push(createVehicle('truck', scene.endX - 0.5, -1, { y: deckY - 0.3 }));
  scene.tutorial = challenge.id === 1
    ? 'WOOD TRIANGLES SHARE THE LOAD  •  SPACE TO TEST'
    : 'WATCH THE STRESS LINES  •  RED MEMBERS ARE NEAR THEIR LIMIT';
  return scene;
}

// Creates the unrestricted valley with cable towers and five saved slots.
export function buildFreeBuildScene(seed = 7) {
  const scene = createScene('free', seed);
  scene.mode = 'freebuild';
  scene.budget = Infinity;
  scene.objective = 'FREE BUILD  •  DESIGN A SPAN, THEN SEND A VEHICLE';
  scene.gapStart = 5;
  scene.gapEnd = 25;
  scene.deckY = 9;
  scene.floorY = 15.4;
  scene.startX = 3.2;
  scene.endX = 26.5;
  createJoint(scene.truss, scene.gapStart, scene.deckY, true, 'rock pier');
  createJoint(scene.truss, scene.gapEnd, scene.deckY, true, 'rock pier');
  createJoint(scene.truss, scene.gapStart, scene.deckY + 2.5, true, 'ledge');
  createJoint(scene.truss, scene.gapEnd, scene.deckY + 2.5, true, 'ledge');
  scene.truss.joints[0].label = 'west pier';
  scene.truss.joints[1].label = 'east pier';
  const towerLeft = createJoint(scene.truss, 11, 3.8, true, 'cable tower');
  const towerRight = createJoint(scene.truss, 19, 3.8, true, 'cable tower');
  scene.scenery.push({ type: 'bank', x: scene.gapStart, y: scene.deckY, side: 'west' });
  scene.scenery.push({ type: 'bank', x: scene.gapEnd, y: scene.deckY, side: 'east' });
  scene.scenery.push({ type: 'tower', x: towerLeft.x, y: towerLeft.y });
  scene.scenery.push({ type: 'tower', x: towerRight.x, y: towerRight.y });
  scatterScenery(scene, 40);
  buildRoadDeck(scene, 2);
  buildTrussBracing(scene, 'steel');
  for (const tower of [towerLeft, towerRight]) {
    const near = scene.deckJoints.filter((joint) => Math.abs(joint.x - tower.x) <= 7);
    for (const joint of near) addMember(scene.truss, tower, joint, 'cable', { kind: 'stay' });
  }
  scene.spent = scene.truss.members.length * 6;
  scene.vehicles.push(createVehicle('bus', scene.startX, 1, { y: scene.deckY - 0.3 }));
  scene.tutorial = '5 SAVE SLOTS  •  1–4 MATERIALS  •  DRAG TO BUILD';
  return scene;
}

// Builds a timber breakwater and hanging wrecking ball arena.
export function buildDemolitionScene(seed = 7) {
  const scene = createScene('demolition', seed);
  scene.mode = 'demolition';
  scene.budget = Infinity;
  scene.objective = 'DEMOLITION YARD  •  SWING THE BALL, CLEAR THE TOWER';
  scene.gapStart = 5;
  scene.gapEnd = 21;
  scene.deckY = 10;
  scene.floorY = 15.5;
  scene.startX = 2;
  scene.endX = 24;
  const towerBaseLeft = createJoint(scene.truss, 10, scene.deckY, true, 'tower footing');
  const towerBaseRight = createJoint(scene.truss, 15, scene.deckY, true, 'tower footing');
  const levels = 5;
  let previousLeft = towerBaseLeft;
  let previousRight = towerBaseRight;
  for (let level = 1; level <= levels; level += 1) {
    const y = scene.deckY - level * 1.35;
    const left = createJoint(scene.truss, 10.4, y, false, 'timber tower');
    const right = createJoint(scene.truss, 14.6, y, false, 'timber tower');
    addMember(scene.truss, previousLeft, left, 'wood');
    addMember(scene.truss, previousRight, right, 'wood');
    addMember(scene.truss, left, right, 'wood');
    addMember(scene.truss, previousLeft, right, 'wood');
    addMember(scene.truss, previousRight, left, 'wood');
    previousLeft = left;
    previousRight = right;
  }
  scene.scenery.push({ type: 'bank', x: 5, y: scene.deckY, side: 'west' });
  scene.scenery.push({ type: 'bank', x: 21, y: scene.deckY, side: 'east' });
  scene.scenery.push({ type: 'yardCrane', x: 8, y: 2.2 });
  scatterScenery(scene, 28);
  scene.ball = { x: 8.6, y: 3, px: 8.6, py: 3, anchorX: 6.2, anchorY: 2, length: 5.8, angle: -0.55, angularVelocity: 0, radius: 0.68, released: false, hits: 0 };
  scene.bombs = [];
  scene.rubble = 0;
  scene.spent = 0;
  scene.tutorial = 'DRAG THE BALL BACK, RELEASE TO SWING  •  B TO DROP A BOMB';
  return scene;
}

// Returns the challenge title and description for scene loaders.
export function levelDescription(id) {
  const challenge = challengeById(id);
  return `${String(challenge.id).padStart(2, '0')}  ${challenge.name}  —  ${challenge.objective}`;
}

// Produces a stable, compact course definition for the challenge panel.
export function challengeCourse(id) {
  const challenge = CHALLENGES.find((item) => item.id === id) ?? CHALLENGES[0];
  return {
    id: challenge.id,
    name: challenge.name,
    length: challenge.gap,
    budget: challenge.budget,
    vehicle: challenge.vehicle,
    scene: challenge.scene,
    materials: challenge.materials.slice(),
  };
}
