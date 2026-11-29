// Boots SPANBREAK, wires gameplay modules and runs the fixed-step simulation.
import { loadLevel } from './levels.js';
import { createRenderer, renderWorld } from './render.js';
import { buildToolbar, showObjective } from './ui.js';
import { bindInput } from './input.js';
import { createToolState, undoStep, redoStep } from './tools.js';
import { FIXED_STEP, stepTruss, snapshotTruss, restoreTruss, applyWindField } from './truss.js';
import { createVehicle, stepVehicle, throttleVehicle, resetVehicle, resolveVehicleCollision } from './vehicle.js';
import { stepDemolition, swingBall, explodeAt } from './demolition.js';
import { stepParticles, memberBreakEffect, splashRings, burstParticles } from './particles.js';
import { CHALLENGES, createProgress, awardStars, totalStars } from './challenges.js';
import { saveBuild, loadBuild, listSlots, captureThumbnail } from './save.js';
import { playSnap, playCrash, playSplash, playChime, playCreak, playClick, startAudio } from './audio.js';

const MAX_FRAME = 0.12;
const FIXED_INTERVAL = FIXED_STEP;

// Creates game state from a direct challenge, mode or normal title-page visit.
function bootGame() {
  const canvas = document.querySelector('#game-canvas');
  const parameters = new URLSearchParams(location.search);
  const queryMode = parameters.get('mode');
  const levelParameter = parameters.get('level');
  const initialMode = queryMode === 'freebuild' || queryMode === 'demolition' ? queryMode : 'challenge';
  const level = Math.max(1, Math.min(8, Number(levelParameter) || 1));
  const seed = parameters.get('seed') ?? '7';
  const scene = loadLevel({ mode: initialMode, level, seed });
  const progress = readProgress();
  const state = {
    scene,
    progress,
    unlocked: Math.max(1, level, ...progress.filter((entry) => entry.completed).map((entry) => entry.id + 1)),
    tools: createToolState('wood'),
    running: false,
    paused: false,
    slow: false,
    accumulator: 0,
    lastFrame: performance.now(),
    bridgeSnapshot: null,
    vehicleStarts: [],
    processedSnaps: 0,
    shake: 0,
    simulationSteps: 0,
    testResult: null,
    aimingBall: false,
    autoShot: Boolean(levelParameter || queryMode),
    shotReadyAt: initialMode === 'demolition' ? 3 : level === 8 ? 8.3 : level === 3 ? 3.6 : 5.8,
  };
  const renderer = createRenderer(canvas);
  const ui = buildToolbar();
  const actions = createActions(state, renderer, ui, canvas);
  bindInput(canvas, renderer, state, ui, actions);
  window.__shotReady = false;
  window.__shotError = '';
  window.addEventListener('error', (event) => {
    window.__shotError = event.message || 'Unknown game error';
  });
  if (state.autoShot) actions.test();
  return { canvas, renderer, state, ui };
}

// Creates operations passed into the input module for user actions.
function createActions(state, renderer, ui, canvas) {
  return {
    perform: (target) => performTarget(target, state, renderer, ui, canvas),
    test: () => startTest(state, ui),
    back: () => restoreBuild(state, ui),
    togglePause: () => togglePause(state, ui),
    step: () => stepOnce(state, ui),
    undo: () => historyAction(state, ui, undoStep, 'UNDO'),
    redo: () => historyAction(state, ui, redoStep, 'REDO'),
    bomb: () => dropBomb(state, renderer, ui),
    photo: () => savePhoto(canvas, ui),
    clearSelection: () => { state.tools.ghost = null; },
    selectJoint: (point) => selectBuildPoint(point, state, ui),
    selectMaterial: (material) => selectMaterial(material, state, ui),
    spawnVehicle: (type) => spawnVehicle(type, state, ui),
    onEdit: () => showObjective(ui, 'MEMBER ADDED  •  TRIANGLES SHARE THE LOAD'),
    message: (text) => showObjective(ui, text),
  };
}

// Starts the fixed-step browser loop and paints each animation frame.
function startLoop(game) {
  const { renderer, state, ui } = game;
  function frame(now) {
    const elapsed = Math.min(MAX_FRAME, (now - state.lastFrame) / 1000);
    state.lastFrame = now;
    const timeScale = state.slow ? 0.5 : 1;
    if (state.running && !state.paused) {
      state.accumulator += elapsed * timeScale;
      while (state.accumulator >= FIXED_INTERVAL) {
        updateGame(state, ui, FIXED_INTERVAL);
        state.accumulator -= FIXED_INTERVAL;
      }
    }
    state.shake = Math.max(0, state.shake - elapsed * 1.5);
    renderer.camera.x = Math.sin(now * 0.04) * state.shake * 0.025;
    renderWorld(renderer, state.scene, state, ui, elapsed);
    updateShotReadiness(state);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Advances truss, vehicle, demolition effects and challenge completion.
function updateGame(state, ui, delta) {
  const scene = state.scene;
  scene.testTime += delta;
  if (scene.mode === 'demolition') stepDemolition(scene, delta);
  if (scene.mode === 'challenge' && scene.challengeId === 6) applyQuake(scene, state, ui);
  if (scene.mode === 'challenge' && scene.challengeId === 8 && scene.testTime > 2.5) {
    const gust = Math.sin(scene.testTime * 1.9) * 0.38;
    applyWindField(scene.truss, gust, scene.testTime * 1.7);
  }
  stepTruss(scene.truss, delta, scene.floorY);
  if (scene.mode !== 'demolition') {
    for (const vehicle of scene.vehicles) {
      if (vehicle.fallen && !vehicle._splashPlayed) {
        vehicle._splashPlayed = true;
        splashRings(scene, vehicle.x, scene.floorY - 0.2);
        playSplash();
        state.shake = Math.max(state.shake, 0.75);
      }
      stepVehicle(vehicle, scene.truss, delta, { startX: scene.startX, endX: scene.endX }, scene.floorY);
    }
    for (let firstIndex = 0; firstIndex < scene.vehicles.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < scene.vehicles.length; secondIndex += 1) {
        const first = scene.vehicles[firstIndex];
        const second = scene.vehicles[secondIndex];
        if (resolveVehicleCollision(first, second) && !first._collisionSound) {
          first._collisionSound = true;
          second._collisionSound = true;
          state.shake = Math.max(state.shake, 0.18);
        }
        if (Math.abs(first.x - second.x) > first.width + second.width) {
          first._collisionSound = false;
          second._collisionSound = false;
        }
      }
    }
  }
  collectSnaps(state);
  stepParticles(scene, delta);
  state.simulationSteps += 1;
  if (scene.truss.maxStress > 0.8 && state.simulationSteps % 75 === 0) playCreak(scene.truss.maxStress);
  checkTestOutcome(state, ui);
}

// Adds a short directional shake to the quake mission.
function applyQuake(scene, state, ui) {
  const vehiclesCrossed = scene.vehicles.length > 0 && scene.vehicles.every((vehicle) => vehicle.crossed);
  if (!vehiclesCrossed) {
    scene.truss.wind = 0;
    return;
  }
  if (scene.quakeStartedAt === undefined) {
    scene.quakeStartedAt = scene.testTime;
    scene.quakeInitialSnaps = scene.truss.snapped.length;
    showObjective(ui, 'QUAKE!  •  KEEP EVERY MEMBER CONNECTED FOR TWO SECONDS');
  }
  const elapsed = scene.testTime - scene.quakeStartedAt;
  if (elapsed >= 2.2) {
    scene.truss.wind = 0;
    scene.quakeComplete = true;
    scene.quakeSurvived = scene.truss.snapped.length === scene.quakeInitialSnaps;
    return;
  }
  const phase = Math.floor(elapsed * 3.2);
  const gust = phase % 2 === 0 ? 0.8 : -0.8;
  applyWindField(scene.truss, gust, elapsed * 4);
  if (state.simulationSteps % 15 === 0) state.shake = Math.max(state.shake, 0.24);
}

// Emits splinters and sound once for each newly snapped member.
function collectSnaps(state) {
  const snapped = state.scene.truss.snapped;
  while (state.processedSnaps < snapped.length) {
    const snap = snapped[state.processedSnaps];
    const member = state.scene.truss.members.find((item) => item.id === snap.memberId);
    if (member) memberBreakEffect(state.scene, member);
    else burstParticles(state.scene, snap.x, snap.y, snap.material === 'steel' ? 'spark' : 'splinter', 16);
    playSnap();
    state.shake = Math.max(state.shake, 0.23);
    state.processedSnaps += 1;
  }
}

// Stops simulation after a clear or a full vehicle fall and awards stars.
function checkTestOutcome(state, ui) {
  const scene = state.scene;
  if (scene.mode === 'demolition') return;
  const crossed = scene.vehicles.length > 0 && scene.vehicles.every((vehicle) => vehicle.crossed);
  const fallen = scene.vehicles.some((vehicle) => vehicle.fallen);
  if (crossed && scene.challengeId === 6 && !scene.quakeComplete) return;
  if (crossed) {
    state.running = false;
    state.testResult = {
      crossed: true,
      spent: scene.spent,
      maxStress: scene.truss.peakStress ?? scene.truss.maxStress,
      quakeSurvived: scene.challengeId !== 6 || Boolean(scene.quakeSurvived),
      twoPassed: true,
    };
    if (scene.mode === 'challenge') {
      const awarded = awardStars(state.progress, scene.challengeId, state.testResult);
      state.unlocked = awarded.unlocked;
      saveProgress(state.progress);
      showObjective(ui, `SPAN CLEARED  •  ${awarded.score.stars} STARS  •  ${totalStars(state.progress)} TOTAL`, 5);
      playChime();
    } else {
      showObjective(ui, 'VEHICLE CROSSED  •  YOUR BUILD IS SAVED LOCALLY', 4);
      playChime();
    }
    return;
  }
  if (fallen) {
    state.running = false;
    state.testResult = { fallen: true, spent: scene.spent, maxStress: scene.truss.peakStress ?? scene.truss.maxStress };
    showObjective(ui, 'SPLASH!  •  PRESS BACK, REINFORCE, AND TRY AGAIN', 5);
    playCrash(1.1);
  }
}

// Starts a fair vehicle test and remembers the exact bridge for Back.
function startTest(state, ui) {
  const scene = state.scene;
  if (scene.mode === 'demolition') {
    if (!scene.ball.released) swingBall(scene, scene.ball.anchorX - 4.8, scene.ball.anchorY + scene.ball.length);
    state.running = true;
    state.paused = false;
    showObjective(ui, 'BALL RELEASED  •  WATCH THE TOWER LOAD SHIFT');
    return;
  }
  if (state.running) return;
  state.bridgeSnapshot = snapshotTruss(scene.truss);
  state.vehicleStarts = scene.vehicles.map((vehicle) => ({ x: vehicle.x, y: vehicle.y }));
  scene.vehicles.forEach((vehicle, index) => {
    resetVehicle(vehicle, index === 1 ? scene.endX - 0.2 : scene.startX, scene.deckY - 0.4);
    throttleVehicle(vehicle, index === 1 ? -1 : 1);
  });
  scene.testTime = 0;
  scene.truss.time = 0;
  scene.truss.maxStress = 0;
  scene.truss.peakStress = 0;
  scene.truss.wind = 0;
  state.testResult = null;
  state.processedSnaps = scene.truss.snapped.length;
  state.simulationSteps = 0;
  state.running = true;
  state.paused = false;
  state.accumulator = 0;
  startAudio();
  showObjective(ui, scene.mode === 'challenge' ? `TEST RUN  •  ${scene.vehicles[0].name} LEAVING THE BANK` : 'TEST RUN  •  BRIDGE LOAD IS LIVE');
}

// Restores the pre-test bridge and every vehicle to its saved start point.
function restoreBuild(state, ui) {
  const scene = state.scene;
  state.running = false;
  state.paused = false;
  if (state.bridgeSnapshot) restoreTruss(scene.truss, state.bridgeSnapshot);
  scene.vehicles.forEach((vehicle, index) => {
    const start = state.vehicleStarts[index] ?? { x: scene.startX, y: scene.deckY - 0.3 };
    resetVehicle(vehicle, start.x, start.y);
    vehicle._splashPlayed = false;
  });
  scene.testTime = 0;
  scene.truss.wind = 0;
  scene.particles = [];
  state.processedSnaps = 0;
  state.testResult = null;
  state.bridgeSnapshot = null;
  showObjective(ui, 'BRIDGE RESTORED  •  REINFORCE AND TEST AGAIN');
}

// Pauses or resumes without advancing accumulated simulation time.
function togglePause(state, ui) {
  if (!state.running) return;
  state.paused = !state.paused;
  showObjective(ui, state.paused ? 'SIMULATION PAUSED  •  N ADVANCES ONE FRAME' : 'SIMULATION RESUMED');
}

// Advances one fixed simulation tick while paused.
function stepOnce(state, ui) {
  if (!state.running) return;
  if (!state.paused) state.paused = true;
  updateGame(state, ui, FIXED_INTERVAL);
}

// Routes the HUD's clicked action to game state and scene operations.
function performTarget(target, state, renderer, ui, canvas) {
  if (target.action === 'mode') changeMode(target.value, state, renderer, ui);
  if (target.action === 'level') chooseLevel(target.value, state, renderer, ui);
  if (target.action === 'test') startTest(state, ui);
  if (target.action === 'back') restoreBuild(state, ui);
  if (target.action === 'pause') togglePause(state, ui);
  if (target.action === 'step') stepOnce(state, ui);
  if (target.action === 'slow') state.slow = !state.slow;
  if (target.action === 'zoom') renderer.camera.zoom = Math.max(0.68, Math.min(1.55, renderer.camera.zoom + target.value * 0.08));
  if (target.action === 'material') selectMaterial(target.value, state, ui);
  if (target.action === 'vehicle') spawnVehicle(target.value, state, ui);
  if (target.action === 'undo') historyAction(state, ui, undoStep, 'UNDO');
  if (target.action === 'redo') historyAction(state, ui, redoStep, 'REDO');
  if (target.action === 'save') saveSlot(target.value, state, canvas, ui);
  if (target.action === 'photo') savePhoto(canvas, ui);
  if (target.action === 'bomb') dropBomb(state, renderer, ui);
  if (target.action === 'swing') startTest(state, ui);
}

// Replaces the current scene with a clean scene in the selected mode.
function changeMode(mode, state, renderer, ui) {
  if (mode === 'challenge') chooseLevel(Math.min(8, state.scene.challengeId || 1), state, renderer, ui);
  else installScene(loadLevel({ mode, seed: state.scene.seed }), mode, state, renderer, ui);
}

// Loads a numbered challenge after checking the progression lock.
function chooseLevel(level, state, renderer, ui) {
  if (level > state.unlocked) {
    showObjective(ui, `CHALLENGE ${level} LOCKED  •  CLEAR THE PREVIOUS SPAN FIRST`);
    return;
  }
  installScene(loadLevel({ level, seed: state.scene.seed }), 'challenge', state, renderer, ui);
  showObjective(ui, `${String(level).padStart(2, '0')}  ${CHALLENGES[level - 1].name}  •  REFERENCE SPAN READY`);
}

// Replaces current scene and clears transient physics and edit history.
function installScene(scene, mode, state, renderer, ui) {
  state.scene = scene;
  state.scene.mode = mode;
  state.tools = createToolState('wood');
  state.running = false;
  state.paused = false;
  state.bridgeSnapshot = null;
  state.processedSnaps = 0;
  state.testResult = null;
  state.autoShot = false;
  renderer.camera.x = 0;
  renderer.camera.y = 0;
  renderer.camera.zoom = 1;
  ui.selectedTab = mode;
}

// Changes the active construction material and highlights its price.
function selectMaterial(material, state, ui) {
  if (state.scene.allowedMaterials && !state.scene.allowedMaterials.includes(material)) {
    showObjective(ui, `${material.toUpperCase()} UNLOCKS IN A LATER CHALLENGE`);
    return;
  }
  state.tools.selected = material;
  state.tools.mode = 'beam';
  const prices = { road: 4, wood: 2, steel: 6, cable: 3 };
  showObjective(ui, `${material.toUpperCase()} SELECTED  •  ${prices[material]} CREDITS PER METRE`);
  playClick();
}

// Spawns one vehicle type or an opposing pair in the free-build valley.
function spawnVehicle(type, state, ui) {
  if (state.scene.mode !== 'freebuild') {
    showObjective(ui, 'CHALLENGE VEHICLES ARE FIXED FOR A FAIR TEST');
    return;
  }
  if (state.running) {
    showObjective(ui, 'BACK TO THE BUILD BEFORE CHANGING VEHICLES');
    return;
  }
  const scene = state.scene;
  if (type === 'convoy') {
    scene.vehicles = [
      createVehicle('truck', scene.startX, 1, { y: scene.deckY - 0.3 }),
      createVehicle('truck', scene.endX - 0.2, -1, { y: scene.deckY - 0.3 }),
    ];
  } else {
    const trailer = type === 'tractor';
    scene.vehicles = [createVehicle(type, scene.startX, 1, { y: scene.deckY - 0.3, trailer })];
  }
  state.vehicleStarts = [];
  showObjective(ui, `${type === 'convoy' ? 'TWO TRUCKS' : type.toUpperCase()} READY  •  PRESS SPACE TO TEST`);
}

// Applies one undo or redo operation and gives concise feedback.
function historyAction(state, ui, operation, label) {
  if (state.running) return;
  const changed = operation(state.scene, state.tools);
  showObjective(ui, changed ? `${label}  •  STRUCTURE RESTORED` : `NOTHING TO ${label}`);
}

// Places a bomb near the center of the demolition tower.
function dropBomb(state, renderer, ui) {
  if (state.scene.mode !== 'demolition') return;
  const scene = state.scene;
  explodeAt(scene, 12.5, scene.deckY - 2.7, 3.8);
  state.running = true;
  state.paused = false;
  burstParticles(scene, 12.5, scene.deckY - 2.7, 'spark', 18);
  playCrash(0.8);
  showObjective(ui, 'CHARGE DETONATED  •  RUBBLE SCORE UPDATED');
}

// Saves a numbered free-build slot with a compact canvas thumbnail.
function saveSlot(slot, state, canvas, ui) {
  if (state.scene.mode !== 'freebuild') return;
  if (listSlots()[slot - 1]?.occupied) {
    loadSlot(slot, state, null, ui);
    return;
  }
  const result = saveBuild(state.scene, slot, captureThumbnail(canvas));
  showObjective(ui, result.message);
}

// Captures a local PNG photo through the browser's native download action.
function savePhoto(canvas, ui) {
  try {
    const link = document.createElement('a');
    link.download = `spanbreak-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showObjective(ui, 'PHOTO SAVED  •  YOUR BUILD, YOUR FRAME');
  } catch {
    showObjective(ui, 'PHOTO CAPTURE IS UNAVAILABLE IN THIS BROWSER');
  }
}

// Adds a new save slot's layout to a fresh free-build scene.
function loadSlot(slot, state, renderer, ui) {
  const result = loadBuild(state.scene, slot);
  showObjective(ui, result.message);
  state.tools.undo.length = 0;
  state.tools.redo.length = 0;
}

// Finds or creates a snapped free joint when the player taps empty canvas.
function selectBuildPoint(point, state, ui) {
  if (state.tools.mode === 'erase') {
    const result = applyTool(state.scene, state.tools, { kind: 'erase', point });
    if (result.ok) showObjective(ui, `MEMBER REMOVED  •  ${result.refund} CREDIT REFUND`);
  }
}

// Keeps a compact local progress record across browser sessions.
function saveProgress(progress) {
  try {
    localStorage.setItem('spanbreak.progress.v2', JSON.stringify(progress));
  } catch {
    return false;
  }
  return true;
}

// Reads saved stars and unlocks, or starts all eight challenges fresh.
function readProgress() {
  try {
    const stored = JSON.parse(localStorage.getItem('spanbreak.progress.v2') ?? 'null');
    if (Array.isArray(stored) && stored.length === 8) return stored;
  } catch {
    return createProgress();
  }
  return createProgress();
}

// Reveals screenshot readiness only after a real simulation has run.
function updateShotReadiness(state) {
  if (!state.autoShot || window.__shotReady || window.__shotError) return;
  const scene = state.scene;
  const vehicleIsMoving = scene.vehicles.some((vehicle) => Math.abs(vehicle.x - (state.vehicleStarts[0]?.x ?? scene.startX)) > 0.9);
  const ballIsMoving = scene.mode === 'demolition' && scene.ball.released && Math.abs(scene.ball.angularVelocity) > 0.03;
  const targetReached = scene.testTime >= state.shotReadyAt;
  const completeScene = scene.truss.members.length > 0
    && (scene.vehicles.length > 0 || scene.mode === 'demolition');
  if (targetReached && completeScene && (vehicleIsMoving || ballIsMoving || scene.mode === 'demolition')) {
    window.__shotReady = true;
  }
}

// Builds the game once, then starts its fixed-step animation loop.
const game = bootGame();
startLoop(game);
