// Placement, snapping, removal and undo history for bridge construction.
import { MATERIALS, memberCost } from './materials.js';
import { addMember, createJoint, jointById, removeMember, snapshotTruss } from './truss.js';

const GRID = 0.5;
const HISTORY_LIMIT = 50;

// Creates tool and history state for the current structure.
export function createToolState(material = 'wood') {
  return {
    selected: material,
    mode: 'beam',
    dragStart: null,
    ghost: null,
    undo: [],
    redo: [],
    limit: HISTORY_LIMIT,
  };
}

// Snaps a world point to the nearest build grid coordinate.
export function snapPoint(point, grid = GRID) {
  return {
    x: Math.round(point.x / grid) * grid,
    y: Math.round(point.y / grid) * grid,
  };
}

// Finds an existing joint near a snapped point or creates one.
export function findOrCreateJoint(truss, point, tolerance = 0.35) {
  const snapped = snapPoint(point);
  const existing = truss.joints.find((joint) => Math.hypot(joint.x - snapped.x, joint.y - snapped.y) <= tolerance);
  return existing ?? createJoint(truss, snapped.x, snapped.y, false);
}

// Calculates a beam preview with exact length and material cost.
export function ghostPreview(start, end, materialId = 'wood') {
  const first = snapPoint(start);
  const second = snapPoint(end);
  const length = Math.hypot(second.x - first.x, second.y - first.y);
  const material = MATERIALS[materialId] ?? MATERIALS.wood;
  return {
    start: first,
    end: second,
    length,
    cost: length < 0.01 ? 0 : memberCost(materialId, length),
    material: materialId,
    color: material.color,
    valid: length >= 0.8 && length <= 7.5,
  };
}

// Saves an operation snapshot before a user edit.
function pushHistory(state, truss, spent) {
  state.undo.push({ truss: snapshotTruss(truss), spent });
  if (state.undo.length > state.limit) state.undo.shift();
  state.redo.length = 0;
}

// Applies a beam, road, cable or eraser action at the pointer location.
export function applyTool(scene, state, action) {
  const kind = action.kind ?? state.mode;
  if (kind === 'erase') return eraseAt(scene, state, action.point);
  if (!action.start || !action.end) return { ok: false, reason: 'Choose two joints.' };
  const material = kind === 'road' ? 'road' : kind === 'cable' ? 'cable' : state.selected;
  if (scene.allowedMaterials && !scene.allowedMaterials.includes(material)) {
    return { ok: false, reason: `${material} is locked in this challenge.` };
  }
  const preview = ghostPreview(action.start, action.end, kind === 'road' ? 'road' : kind === 'cable' ? 'cable' : state.selected);
  if (!preview.valid) return { ok: false, reason: 'Members must span 1–7 grid squares.' };
  if (Number.isFinite(scene.budget) && scene.spent + preview.cost > scene.budget) {
    return { ok: false, reason: `Over budget by ${scene.spent + preview.cost - scene.budget}.` };
  }
  pushHistory(state, scene.truss, scene.spent);
  const a = findOrCreateJoint(scene.truss, preview.start);
  const b = findOrCreateJoint(scene.truss, preview.end);
  const member = addMember(scene.truss, a, b, material, { kind });
  if (!member) return { ok: false, reason: 'Those joints overlap.' };
  scene.spent += preview.cost;
  return { ok: true, member, preview, spent: scene.spent };
}

// Removes the closest member and refunds its original material cost.
export function eraseAt(scene, state, point, radius = 0.6) {
  let best = null;
  let bestDistance = Infinity;
  for (const member of scene.truss.members) {
    if (member.broken) continue;
    const a = jointById(scene.truss, member.a);
    const b = jointById(scene.truss, member.b);
    if (!a || !b) continue;
    const distance = pointSegmentDistance(point, a, b);
    if (distance < bestDistance) {
      best = member;
      bestDistance = distance;
    }
  }
  if (!best || bestDistance > radius) return { ok: false, reason: 'No member near the cursor.' };
  pushHistory(state, scene.truss, scene.spent);
  const a = jointById(scene.truss, best.a);
  const b = jointById(scene.truss, best.b);
  const cost = a && b ? memberCost(best.material, Math.hypot(b.x - a.x, b.y - a.y)) : 0;
  removeMember(scene.truss, best.id);
  scene.spent = Math.max(0, scene.spent - cost);
  return { ok: true, removed: best, refund: cost, spent: scene.spent };
}

// Returns the distance from a point to one member segment.
function pointSegmentDistance(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const denominator = dx * dx + dy * dy;
  const amount = denominator === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / denominator));
  return Math.hypot(point.x - a.x - dx * amount, point.y - a.y - dy * amount);
}

// Restores the previous structure and places the current state in redo history.
export function undoStep(scene, state) {
  const previous = state.undo.pop();
  if (!previous) return false;
  state.redo.push({ truss: snapshotTruss(scene.truss), spent: scene.spent });
  restoreSnapshot(scene, previous);
  return true;
}

// Reapplies the most recently undone edit.
export function redoStep(scene, state) {
  const next = state.redo.pop();
  if (!next) return false;
  state.undo.push({ truss: snapshotTruss(scene.truss), spent: scene.spent });
  restoreSnapshot(scene, next);
  return true;
}

// Restores the truss and budget values from one history entry.
function restoreSnapshot(scene, entry) {
  scene.truss.joints = entry.truss.joints.map((joint) => ({ ...joint }));
  scene.truss.members = entry.truss.members.map((member) => ({ ...member }));
  scene.truss.nextJointId = entry.truss.nextJointId;
  scene.truss.nextMemberId = entry.truss.nextMemberId;
  scene.truss.snapped = [];
  scene.spent = entry.spent;
}

// Starts or updates a ghost preview while a member drag is active.
export function updateGhost(state, start, end) {
  state.dragStart = start ? snapPoint(start) : null;
  state.ghost = start && end ? ghostPreview(start, end, state.selected) : null;
  return state.ghost;
}

// Returns whether either side of the history stack can be used.
export function historyStatus(state) {
  return { canUndo: state.undo.length > 0, canRedo: state.redo.length > 0 };
}
