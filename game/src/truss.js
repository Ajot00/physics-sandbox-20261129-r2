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
    peakStress: 0,
    time: 0,
    snapped: [],
    debris: [],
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
  if (endpoints.a && endpoints.b) spawnMemberDebris(truss, member, endpoints.a, endpoints.b);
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
  stepDebris(truss, frameStep, floorY);
  truss.maxStress = truss.members.reduce((maximum, member) => Math.max(maximum, member.ratio), 0);
  truss.peakStress = Math.max(truss.peakStress ?? 0, truss.maxStress);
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
  truss.debris = [];
  truss.maxStress = 0;
  truss.peakStress = 0;
  truss.time = 0;
  return truss;
}

// Removes a member without disturbing joint identifiers.
export function removeMember(truss, memberId) {
  const index = truss.members.findIndex((member) => member.id === memberId);
  if (index < 0) return null;
  return truss.members.splice(index, 1)[0];
}

// Applies a world-space impulse to a free joint through its Verlet history.
export function applyJointImpulse(truss, jointId, impulseX, impulseY, scale = 1) {
  const joint = jointById(truss, jointId);
  if (!joint || joint.pinned) return false;
  joint.px -= impulseX * scale;
  joint.py -= impulseY * scale;
  joint.vx += impulseX * scale / FIXED_STEP;
  joint.vy += impulseY * scale / FIXED_STEP;
  return true;
}

// Applies a soft radial impulse to every free joint inside a blast radius.
export function applyRadialImpulse(truss, x, y, strength, radius) {
  const affected = [];
  for (const joint of truss.joints) {
    if (joint.pinned) continue;
    const dx = joint.x - x;
    const dy = joint.y - y;
    const distance = Math.hypot(dx, dy);
    if (distance >= radius) continue;
    const falloff = 1 - distance / radius;
    const directionX = distance > 0.0001 ? dx / distance : 0;
    const directionY = distance > 0.0001 ? dy / distance : -1;
    const impulse = strength * falloff * falloff;
    applyJointImpulse(truss, joint.id, directionX * impulse, directionY * impulse);
    affected.push({ jointId: joint.id, impulse });
  }
  return affected;
}

// Returns every active member touching one joint identifier.
export function membersAtJoint(truss, jointId) {
  return truss.members.filter((member) => !member.broken && (member.a === jointId || member.b === jointId));
}

// Locates the closest joint within a radius for precise pointer interaction.
export function closestJoint(truss, x, y, radius = Infinity) {
  let closest = null;
  let shortest = radius;
  for (const joint of truss.joints) {
    const distance = Math.hypot(joint.x - x, joint.y - y);
    if (distance > shortest) continue;
    closest = joint;
    shortest = distance;
  }
  return closest ? { joint: closest, distance: shortest } : null;
}

// Returns the current world bounds and dimensions of all joints.
export function trussBounds(truss) {
  if (truss.joints.length === 0) return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  const bounds = truss.joints.reduce((result, joint) => ({
    left: Math.min(result.left, joint.x),
    right: Math.max(result.right, joint.x),
    top: Math.min(result.top, joint.y),
    bottom: Math.max(result.bottom, joint.y),
  }), {
    left: Infinity,
    right: -Infinity,
    top: Infinity,
    bottom: -Infinity,
  });
  return { ...bounds, width: bounds.right - bounds.left, height: bounds.bottom - bounds.top };
}

// Calculates the center of mass for all movable joints in a bridge.
export function trussCenterOfMass(truss) {
  const free = truss.joints.filter((joint) => !joint.pinned);
  if (free.length === 0) return { x: 0, y: 0, mass: 0 };
  const totalMass = free.reduce((total, joint) => total + joint.mass, 0);
  return free.reduce((center, joint) => ({
    x: center.x + joint.x * joint.mass / totalMass,
    y: center.y + joint.y * joint.mass / totalMass,
    mass: totalMass,
  }), { x: 0, y: 0, mass: totalMass });
}

// Summarizes intact members by tension, compression and material family.
export function memberLoadSummary(truss) {
  const summary = {
    intact: 0,
    broken: 0,
    tension: 0,
    compression: 0,
    peakRatio: 0,
    cableLoad: 0,
    roadLoad: 0,
    byMaterial: {},
  };
  for (const member of truss.members) {
    if (member.broken) {
      summary.broken += 1;
      continue;
    }
    summary.intact += 1;
    if (member.compression) summary.compression += 1;
    else summary.tension += 1;
    summary.peakRatio = Math.max(summary.peakRatio, member.ratio);
    if (member.material === 'cable') summary.cableLoad += member.force;
    if (member.material === 'road') summary.roadLoad += Math.abs(member.force);
    summary.byMaterial[member.material] = (summary.byMaterial[member.material] ?? 0) + 1;
  }
  return summary;
}

// Finds unconnected components after members snap, including free debris.
export function structuralComponents(truss) {
  const graph = new Map(truss.joints.map((joint) => [joint.id, []]));
  for (const member of truss.members) {
    if (member.broken) continue;
    graph.get(member.a)?.push(member.b);
    graph.get(member.b)?.push(member.a);
  }
  const visited = new Set();
  const components = [];
  for (const joint of truss.joints) {
    if (visited.has(joint.id)) continue;
    const stack = [joint.id];
    const component = [];
    visited.add(joint.id);
    while (stack.length > 0) {
      const current = stack.pop();
      component.push(current);
      for (const neighbor of graph.get(current) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        stack.push(neighbor);
      }
    }
    components.push(component);
  }
  return components.sort((a, b) => b.length - a.length);
}

// Repairs a broken member while retaining its endpoints and material identity.
export function repairMember(truss, memberId) {
  const member = truss.members.find((item) => item.id === memberId);
  if (!member) return false;
  member.broken = false;
  member.breakReason = '';
  member.damage = 0;
  member.ratio = 0;
  member.force = 0;
  member.lambda = 0;
  return true;
}

// Removes a joint only when it has no remaining member connections.
export function removeLooseJoint(truss, jointId) {
  const joint = jointById(truss, jointId);
  if (!joint || joint.pinned || membersAtJoint(truss, jointId).length > 0) return false;
  const index = truss.joints.findIndex((item) => item.id === jointId);
  if (index < 0) return false;
  truss.joints.splice(index, 1);
  return true;
}

// Measures the largest downward deflection from each pinned support line.
export function maximumSag(truss) {
  const anchors = truss.joints.filter((joint) => joint.pinned);
  if (anchors.length < 2) return 0;
  const supportY = anchors.reduce((total, joint) => total + joint.y, 0) / anchors.length;
  const deck = truss.members.filter((member) => member.road && !member.broken);
  let deepest = 0;
  for (const member of deck) {
    const { a, b } = memberJoints(truss, member);
    if (!a || !b) continue;
    deepest = Math.max(deepest, a.y - supportY, b.y - supportY);
  }
  return Math.max(0, deepest);
}

// Applies a smooth lateral gust that varies across the span.
export function applyWindField(truss, magnitude, phase = 0) {
  for (const joint of truss.joints) {
    if (joint.pinned) continue;
    const force = Math.sin(joint.x * 0.37 + phase) * magnitude;
    joint.px -= force * FIXED_STEP * FIXED_STEP;
  }
  truss.wind = magnitude;
}

// Returns a stability summary suitable for objective and repair feedback.
export function trussCondition(truss) {
  const loads = memberLoadSummary(truss);
  const components = structuralComponents(truss);
  const disconnected = components.filter((component) => !component.some((id) => jointById(truss, id)?.pinned)).length;
  const sag = maximumSag(truss);
  return {
    stable: loads.broken === 0 && disconnected === 0 && loads.peakRatio < 1,
    intact: loads.intact,
    broken: loads.broken,
    disconnected,
    sag,
    peakRatio: loads.peakRatio,
    center: trussCenterOfMass(truss),
  };
}

// Creates a free rigid beam fragment with the endpoint velocity it inherited.
function spawnMemberDebris(truss, member, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.1) return null;
  const chunk = {
    id: `fragment-${member.id}`,
    material: member.material,
    kind: member.kind,
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
    px: (a.px + b.px) * 0.5,
    py: (a.py + b.py) * 0.5,
    vx: (a.vx + b.vx) * 0.5,
    vy: (a.vy + b.vy) * 0.5,
    angle: Math.atan2(dy, dx),
    angularVelocity: (b.vy - a.vy - b.vx + a.vx) / Math.max(0.5, length) * 0.16,
    length,
    width: member.material === 'road' ? 0.34 : member.material === 'cable' ? 0.07 : 0.2,
    life: 12,
    bounce: 0,
    restAngle: Math.atan2(dy, dx),
  };
  truss.debris.push(chunk);
  if (truss.debris.length > 180) truss.debris.shift();
  return chunk;
}

// Integrates snapped member fragments with gravity, damped rotation and bounce.
export function stepDebris(truss, delta = FIXED_STEP, floorY = Infinity) {
  const dt = Math.min(delta, 0.05);
  for (const chunk of truss.debris) {
    chunk.life -= dt;
    chunk.vy += truss.gravity * dt;
    chunk.vx += truss.wind * dt * 0.12;
    chunk.x += chunk.vx * dt;
    chunk.y += chunk.vy * dt;
    chunk.angle += chunk.angularVelocity * dt;
    chunk.angularVelocity *= 0.998;
    if (chunk.y + chunk.width >= floorY) {
      chunk.y = floorY - chunk.width;
      chunk.vy = -Math.abs(chunk.vy) * 0.22;
      chunk.vx *= 0.72;
      chunk.angularVelocity += (chunk.restAngle - chunk.angle) * 0.06;
      chunk.bounce += 1;
    }
  }
  truss.debris = truss.debris.filter((chunk) => chunk.life > 0.15 || chunk.y < floorY - 0.5);
  return truss.debris;
}

// Returns moving fragment mass and impact energy for demolition scoring.
export function debrisStatistics(truss) {
  return truss.debris.reduce((summary, chunk) => {
    const mass = chunk.material === 'steel' ? 3 : chunk.material === 'wood' ? 1.2 : chunk.material === 'road' ? 2 : 0.2;
    const speedSquared = chunk.vx * chunk.vx + chunk.vy * chunk.vy;
    summary.count += 1;
    summary.mass += mass * chunk.length;
    summary.energy += 0.5 * mass * speedSquared;
    summary.centerX += chunk.x;
    summary.centerY += chunk.y;
    return summary;
  }, { count: 0, mass: 0, energy: 0, centerX: 0, centerY: 0 });
}

// Clears old debris after a fresh build is loaded into an existing truss.
export function clearDebris(truss) {
  const removed = truss.debris.length;
  truss.debris.length = 0;
  truss.snapped.length = 0;
  return removed;
}
