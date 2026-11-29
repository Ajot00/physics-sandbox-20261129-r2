// XPBD truss joints and members solved with a fixed Verlet timestep.
import { capacityFor, materialById } from './materials.js';

export const FIXED_STEP = 1 / 60;
export const SUBSTEPS = 12;

// Creates a truss with deterministic identifiers and solver state.
export function createTruss() {
  return {
    joints: [],
    members: [],
    nextJointId: 1,
    nextMemberId: 1,
    gravity: 9.8,
    wind: 0,
    maxStress: 0,
    time: 0,
    snapped: [],
  };
}

// Adds a pinned or free joint to the structure.
export function createJoint(truss, x, y, pinned = false, label = '') {
  const joint = {
    id: truss.nextJointId,
    x,
    y,
    px: x,
    py: y,
    vx: 0,
    vy: 0,
    pinned,
    label,
    mass: pinned ? Infinity : 1,
    contacts: 0,
  };
  truss.nextJointId += 1;
  truss.joints.push(joint);
  return joint;
}

// Finds a joint by its stable identifier.
export function jointById(truss, id) {
  return truss.joints.find((joint) => joint.id === id) ?? null;
}

// Adds a distance constraint between two joints.
export function addMember(truss, a, b, materialId = 'wood', options = {}) {
  if (!a || !b || a === b) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return null;
  const member = {
    id: truss.nextMemberId,
    a: a.id,
    b: b.id,
    material: materialId,
    rest: options.rest ?? length,
    length,
    lambda: 0,
    force: 0,
    ratio: 0,
    compression: false,
    broken: false,
    road: materialId === 'road',
    kind: options.kind ?? 'beam',
    color: options.color ?? null,
    damage: 0,
  };
  truss.nextMemberId += 1;
  truss.members.push(member);
  return member;
}

// Resolves a member's endpoint objects from the joint list.
export function memberJoints(truss, member) {
  return {
    a: jointById(truss, member.a),
    b: jointById(truss, member.b),
  };
}

// Measures the current distance and axial stress for a member.
export function memberStress(truss, member) {
  const endpoints = memberJoints(truss, member);
  if (!endpoints.a || !endpoints.b || member.broken) return 0;
  const dx = endpoints.b.x - endpoints.a.x;
  const dy = endpoints.b.y - endpoints.a.y;
  const current = Math.hypot(dx, dy);
  const strain = (current - member.rest) / Math.max(0.001, member.rest);
  const capacity = materialById(member.material);
  const compression = strain < 0;
  const limit = capacityFor(capacity, member.rest, compression);
  const ratio = member.material === 'cable' && compression
    ? 0
    : limit === 0 ? 0 : Math.abs(strain) * capacity.stiffness * 24 / limit;
  member.length = current;
  member.compression = compression;
  member.ratio = ratio;
  return ratio;
}

// Applies Verlet integration and pins fixed anchor joints.
function integrateJoints(truss, dt) {
  for (const joint of truss.joints) {
    if (joint.pinned) {
      joint.vx = 0;
      joint.vy = 0;
      joint.px = joint.x;
      joint.py = joint.y;
      continue;
    }
    const vx = (joint.x - joint.px) * 0.992;
    const vy = (joint.y - joint.py) * 0.992;
    joint.px = joint.x;
    joint.py = joint.y;
    joint.x += vx + truss.wind * dt * dt;
    joint.y += vy + truss.gravity * dt * dt;
    joint.vx = vx / dt;
    joint.vy = vy / dt;
    joint.contacts = 0;
  }
}

// Performs one XPBD distance projection and stores the multiplier.
function solveMember(truss, member, dt) {
  if (member.broken) return;
  const { a, b } = memberJoints(truss, member);
  if (!a || !b) return;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.0001) return;
  if (member.material === 'cable' && distance <= member.rest) {
    member.lambda = 0;
    member.force = 0;
    return;
  }
  const alpha = 1 / Math.max(0.03, materialById(member.material).stiffness * 24000000);
  const compliance = alpha / (dt * dt);
  const inverseA = a.pinned ? 0 : 1 / a.mass;
  const inverseB = b.pinned ? 0 : 1 / b.mass;
  const denominator = inverseA + inverseB + compliance;
  if (denominator <= 0) return;
  const constraint = distance - member.rest;
  const deltaLambda = (-constraint - compliance * member.lambda) / denominator;
  member.lambda += deltaLambda;
  const nx = dx / distance;
  const ny = dy / distance;
  if (!a.pinned) {
    a.x -= inverseA * nx * deltaLambda;
    a.y -= inverseA * ny * deltaLambda;
  }
  if (!b.pinned) {
    b.x += inverseB * nx * deltaLambda;
    b.y += inverseB * ny * deltaLambda;
  }
  member.force = deltaLambda / (dt * dt);
}

// Constrains free joints above the river floor.
function solveFloor(truss, floorY) {
  for (const joint of truss.joints) {
    if (joint.pinned || joint.y < floorY) continue;
    joint.y = floorY;
    joint.py = Math.min(joint.py, floorY - 0.8);
    joint.contacts += 1;
  }
}

// Snaps a member when strain, buckling or repeated damage exceeds capacity.
export function snapMember(truss, member, reason = 'overload') {
  if (member.broken) return false;
  const endpoints = memberJoints(truss, member);
  if (endpoints.a && endpoints.b) {
    member._ax = endpoints.a.x;
    member._ay = endpoints.a.y;
    member._bx = endpoints.b.x;
    member._by = endpoints.b.y;
  }
  member.broken = true;
  member.breakReason = reason;
  truss.snapped.push({
    memberId: member.id,
    x: (member._ax + member._bx) * 0.5,
    y: (member._ay + member._by) * 0.5,
    material: member.material,
  });
  return true;
}

// Checks solver forces against the tension and buckling limits.
function checkMemberFailure(truss, member) {
  if (member.broken) return;
  const { a, b } = memberJoints(truss, member);
  if (!a || !b) return;
  member._ax = a.x;
  member._ay = a.y;
  member._bx = b.x;
  member._by = b.y;
  const ratio = memberStress(truss, member);
  const threshold = member.material === 'cable' && member.compression ? 0.2 : 1.28;
  if (ratio > threshold) {
    member.damage += 0.045;
  } else {
    member.damage = Math.max(0, member.damage - 0.012);
  }
  if (member.damage >= 1) snapMember(truss, member);
}

// Advances the structure at a fixed step using twelve relaxation passes.
export function stepTruss(truss, delta = FIXED_STEP, floorY = Infinity) {
  const frameStep = Math.min(delta, 0.05);
  const dt = frameStep / SUBSTEPS;
  truss.time += frameStep;
  for (let substep = 0; substep < SUBSTEPS; substep += 1) {
    integrateJoints(truss, dt);
    for (let iteration = 0; iteration < 5; iteration += 1) {
      for (const member of truss.members) solveMember(truss, member, dt);
      solveFloor(truss, floorY);
    }
    for (const member of truss.members) checkMemberFailure(truss, member);
  }
  truss.maxStress = truss.members.reduce((maximum, member) => Math.max(maximum, member.ratio), 0);
  return truss;
}

// Finds the deck segments near a wheel for vehicle support.
export function roadSegmentsNear(truss, x, radius = 0.7) {
  return truss.members.filter((member) => {
    if (member.broken || !member.road) return false;
    const { a, b } = memberJoints(truss, member);
    if (!a || !b) return false;
    const left = Math.min(a.x, b.x) - radius;
    const right = Math.max(a.x, b.x) + radius;
    return x >= left && x <= right;
  });
}

// Applies wheel load through the nearby road's two joints.
export function applyWheelLoad(truss, x, weight = 1) {
  const segments = roadSegmentsNear(truss, x);
  if (segments.length === 0) return null;
  const member = segments[0];
  const { a, b } = memberJoints(truss, member);
  if (!a || !b) return null;
  const t = Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x || 1)));
  const load = weight * 0.00125;
  if (!a.pinned) a.y += load * (1 - t);
  if (!b.pinned) b.y += load * t;
  return { member, y: a.y + (b.y - a.y) * t };
}

// Creates a serializable snapshot of the structural layout.
export function snapshotTruss(truss) {
  return {
    joints: truss.joints.map((joint) => ({ ...joint })),
    members: truss.members.map((member) => ({ ...member })),
    nextJointId: truss.nextJointId,
    nextMemberId: truss.nextMemberId,
  };
}

// Restores a structural layout while retaining new solver state.
export function restoreTruss(truss, snapshot) {
  truss.joints = snapshot.joints.map((joint) => ({ ...joint }));
  truss.members = snapshot.members.map((member) => ({ ...member }));
  truss.nextJointId = snapshot.nextJointId;
  truss.nextMemberId = snapshot.nextMemberId;
  truss.snapped = [];
  truss.maxStress = 0;
  truss.time = 0;
  return truss;
}

// Removes a member without disturbing joint identifiers.
export function removeMember(truss, memberId) {
  const index = truss.members.findIndex((member) => member.id === memberId);
  if (index < 0) return null;
  return truss.members.splice(index, 1)[0];
}
