// Mouse and keyboard controls for building, testing and navigating SPANBREAK.
import { screenToWorld } from './render.js';
import { applyTool, updateGhost } from './tools.js';
import { startAudio, playClick } from './audio.js';

// Binds canvas pointer gestures, keyboard shortcuts and zoom behavior.
export function bindInput(canvas, renderer, state, ui, actions) {
  const pointer = { down: false, button: 0, start: null, current: null, target: null, panning: false };
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', (event) => beginPointer(event, canvas, renderer, state, ui, actions, pointer));
  canvas.addEventListener('pointermove', (event) => movePointer(event, canvas, renderer, state, pointer));
  canvas.addEventListener('pointerup', (event) => endPointer(event, canvas, renderer, state, ui, actions, pointer));
  canvas.addEventListener('pointercancel', () => cancelPointer(state, pointer));
  canvas.addEventListener('wheel', (event) => zoomCamera(event, renderer), { passive: false });
  window.addEventListener('keydown', (event) => handleKeyDown(event, state, actions));
  window.addEventListener('keyup', (event) => handleKeyUp(event, state));
  return pointer;
}

// Starts a build drag, button press, camera pan or demolition-ball pull.
function beginPointer(event, canvas, renderer, state, ui, actions, pointer) {
  const point = canvasPoint(event, canvas);
  pointer.down = true;
  pointer.button = event.button;
  pointer.start = point;
  pointer.current = point;
  pointer.panning = event.button === 2 || event.shiftKey;
  canvas.setPointerCapture(event.pointerId);
  if (pointer.panning) return;
  const target = hitTarget(ui.hitTargets, point);
  if (target) {
    pointer.target = target;
    if (target.action === 'swing' && state.scene.ball) state.scene.ball.released = false;
    return;
  }
  startAudio();
  if (state.scene.mode === 'demolition') {
    pointer.target = { action: 'ball' };
    return;
  }
  if (state.running) return;
  const world = screenToWorld(renderer, point.x, point.y);
  pointer.start = world;
  pointer.current = world;
  state.tools.dragStart = world;
}

// Updates beam ghost, pointer target and camera pan while dragging.
function movePointer(event, canvas, renderer, state, pointer) {
  if (!pointer.down) return;
  const point = canvasPoint(event, canvas);
  if (pointer.panning) {
    const dx = point.x - pointer.current.x;
    const dy = point.y - pointer.current.y;
    renderer.camera.x += dx / renderer.scale;
    renderer.camera.y += dy;
    pointer.current = point;
    return;
  }
  if (pointer.target?.action === 'ball') {
    const world = screenToWorld(renderer, point.x, point.y);
    const ball = state.scene.ball;
    const dx = world.x - ball.anchorX;
    const dy = world.y - ball.anchorY;
    ball.angle = Math.max(-1.25, Math.min(1.25, Math.atan2(dx, dy)));
    state.aimingBall = true;
    pointer.current = point;
    return;
  }
  if (pointer.target) {
    pointer.current = point;
    return;
  }
  if (state.running || !pointer.start) return;
  const world = screenToWorld(renderer, point.x, point.y);
  pointer.current = world;
  updateGhost(state.tools, pointer.start, world);
}

// Finishes a UI action, member drag or wrecking-ball release.
function endPointer(event, canvas, renderer, state, ui, actions, pointer) {
  if (!pointer.down) return;
  const point = canvasPoint(event, canvas);
  if (pointer.panning) {
    cancelPointer(state, pointer);
    return;
  }
  if (pointer.target?.action === 'ball') {
    state.aimingBall = false;
    state.scene.ball.released = true;
    state.scene.ball.angularVelocity = (state.scene.ball.angle - (state.scene.ball.previousAngle ?? 0)) * 2.5;
    state.scene.ball.previousAngle = state.scene.ball.angle;
    state.running = true;
    state.paused = false;
    playClick();
    cancelPointer(state, pointer);
    return;
  }
  if (pointer.target) {
    const releaseTarget = hitTarget(ui.hitTargets, point);
    if (releaseTarget && releaseTarget.action === pointer.target.action) actions.perform(releaseTarget);
    cancelPointer(state, pointer);
    return;
  }
  if (state.running || !pointer.start) {
    cancelPointer(state, pointer);
    return;
  }
  const end = screenToWorld(renderer, point.x, point.y);
  const start = pointer.start;
  if (Math.hypot(end.x - start.x, end.y - start.y) < 0.25) {
    actions.selectJoint(start);
  } else {
    const result = applyTool(state.scene, state.tools, { start, end, kind: state.tools.mode });
    if (result.ok) actions.onEdit(result);
    else if (result.reason) actions.message(result.reason.toUpperCase());
  }
  cancelPointer(state, pointer);
}

// Clears transient pointer state and removes any incomplete ghost beam.
function cancelPointer(state, pointer) {
  pointer.down = false;
  pointer.start = null;
  pointer.current = null;
  pointer.target = null;
  pointer.panning = false;
  state.tools.dragStart = null;
  state.tools.ghost = null;
}

// Converts browser pointer coordinates into fixed-resolution canvas pixels.
function canvasPoint(event, canvas) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) * canvas.width / bounds.width,
    y: (event.clientY - bounds.top) * canvas.height / bounds.height,
  };
}

// Finds the topmost active HUD control under the pointer.
function hitTarget(targets, point) {
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    const target = targets[index];
    if (point.x >= target.x && point.x <= target.x + target.width && point.y >= target.y && point.y <= target.y + target.height) return target;
  }
  return null;
}

// Applies exponential zoom around the current camera center.
function zoomCamera(event, renderer) {
  event.preventDefault();
  const amount = event.deltaY < 0 ? 1.08 : 0.92;
  renderer.camera.zoom = Math.max(0.68, Math.min(1.55, renderer.camera.zoom * amount));
}

// Maps keyboard shortcuts to material selection and simulation controls.
function handleKeyDown(event, state, actions) {
  if (event.repeat) return;
  const key = event.key.toLowerCase();
  if (['1', '2', '3', '4'].includes(key)) {
    const material = ['road', 'wood', 'steel', 'cable'][Number(key) - 1];
    if (actions.selectMaterial) actions.selectMaterial(material);
    else state.tools.selected = material;
    playClick();
    return;
  }
  if (key === ' ') {
    event.preventDefault();
    state.running ? actions.back() : actions.test();
    return;
  }
  if (key === 'escape') {
    if (state.running) actions.back();
    else actions.clearSelection();
    return;
  }
  if (key === 'e') {
    state.tools.mode = state.tools.mode === 'erase' ? 'beam' : 'erase';
    actions.message(state.tools.mode === 'erase' ? 'ERASER READY  •  CLICK A MEMBER' : 'BUILD TOOL READY');
    return;
  }
  if (key === 'z' && (event.ctrlKey || event.metaKey || !event.shiftKey)) {
    actions.undo();
    return;
  }
  if ((key === 'y' && (event.ctrlKey || event.metaKey)) || (key === 'z' && event.shiftKey)) {
    actions.redo();
    return;
  }
  if (key === 'p') actions.togglePause();
  if (key === 'n') actions.step();
  if (key === 'b' && state.scene.mode === 'demolition') actions.bomb();
  if (key === 'f') actions.photo();
  if (state.scene.mode === 'freebuild' && key === 't') actions.spawnVehicle('truck');
  if (state.scene.mode === 'freebuild' && key === 'b') actions.spawnVehicle('bus');
  if (state.scene.mode === 'freebuild' && key === 'r') actions.spawnVehicle('tractor');
}

// Clears held keys without changing persistent user preferences.
function handleKeyUp(event, state) {
  if (event.key === 'Shift') state.shiftDown = false;
}
