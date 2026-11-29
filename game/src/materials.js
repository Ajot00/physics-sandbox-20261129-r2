// Material definitions used by the builder and the structural solver.

// Shared properties are deliberately visible to players in cost and stress.
export const MATERIALS = {
  road: {
    id: 'road',
    name: 'Road',
    short: 'R',
    cost: 4,
    stiffness: 0.92,
    tension: 2.1,
    compression: 2.8,
    color: '#d2b889',
    dark: '#786958',
    texture: 'asphalt',
  },
  wood: {
    id: 'wood',
    name: 'Wood',
    short: 'W',
    cost: 2,
    stiffness: 0.58,
    tension: 1.25,
    compression: 1.5,
    color: '#bb7941',
    dark: '#70452d',
    texture: 'grain',
  },
  steel: {
    id: 'steel',
    name: 'Steel',
    short: 'S',
    cost: 6,
    stiffness: 1.12,
    tension: 3.2,
    compression: 3.8,
    color: '#98b9c5',
    dark: '#435e6b',
    texture: 'ibeam',
  },
  cable: {
    id: 'cable',
    name: 'Cable',
    short: 'C',
    cost: 3,
    stiffness: 0.46,
    tension: 1.7,
    compression: 0,
    color: '#e6c66f',
    dark: '#7b642f',
    texture: 'strands',
  },
};

// Returns a material by key, falling back to wood for safe construction.
export function materialById(id) {
  return MATERIALS[id] ?? MATERIALS.wood;
}

// Computes the displayed price for a member of a given span.
export function memberCost(id, length) {
  return Math.max(1, Math.ceil(materialById(id).cost * length));
}

// Provides a stress palette colour with tension and compression families.
export function stressColor(ratio, compression = false) {
  const amount = Math.max(0, Math.min(1, ratio));
  if (amount < 0.5) return compression ? '#55c5a2' : '#64c98c';
  if (amount < 0.8) return compression ? '#e3c84f' : '#f4c84b';
  if (amount < 1) return compression ? '#ed8847' : '#f08a43';
  return compression ? '#f25258' : '#ff4d68';
}

// Returns the correct axial capacity, including long-member buckling.
export function capacityFor(material, length, compression) {
  if (compression && material.compression === 0) return 0;
  if (!compression) return material.tension;
  const buckling = 1 / Math.max(1, length * length * 0.075);
  return material.compression * Math.max(0.22, Math.min(1, buckling));
}

// Returns a short plain-language role for each construction material.
export function materialDesignTip(id) {
  const tips = {
    road: 'Continuous road carries wheel loads; add it only along the route.',
    wood: 'Cheap timber braces triangles well, but long compression struts buckle.',
    steel: 'Strong, stiff steel holds long chords and heavy vehicle axles.',
    cable: 'Cable carries tension only; hang a deck from a high anchored joint.',
  };
  return tips[id] ?? tips.wood;
}

// Estimates one beam's mass from its material and current member length.
export function memberMass(id, length) {
  const density = { road: 1.3, wood: 0.8, steel: 2.4, cable: 0.32 };
  return Math.max(0, length) * (density[id] ?? density.wood);
}

// Describes current stress as a compact label and readable traffic-light color.
export function stressState(ratio, compression = false) {
  const percent = Math.round(Math.max(0, ratio) * 100);
  const state = ratio >= 1
    ? 'OVER CAPACITY'
    : ratio >= 0.8 ? 'CRITICAL'
      : ratio >= 0.5 ? 'LOADED'
        : ratio >= 0.2 ? 'WORKING'
          : 'RESTING';
  return {
    state,
    percent,
    direction: compression ? 'COMPRESSION' : 'TENSION',
    color: stressColor(ratio, compression),
  };
}

// Computes a safe span recommendation for a single unsupported member.
export function recommendedSpan(id, compression, safety = 0.7) {
  const material = materialById(id);
  if (id === 'cable' && compression) return 0;
  const capacity = compression ? material.compression : material.tension;
  const stiffness = Math.max(0.05, material.stiffness);
  const safetyFactor = Math.max(0.2, Math.min(0.95, safety));
  const strengthSpan = Math.sqrt(capacity * safetyFactor) * 2.4;
  const stiffnessSpan = stiffness * (compression ? 5.5 : 7.2);
  return Math.max(1, Math.min(9, Math.min(strengthSpan, stiffnessSpan)));
}

// Explains which material owns a requested share of the total bridge budget.
export function compareMaterialsByCost(length, budget) {
  const result = Object.values(MATERIALS).map((material) => {
    const cost = Math.ceil(material.cost * Math.max(0, length));
    const share = budget > 0 ? cost / budget : Infinity;
    return {
      id: material.id,
      name: material.name,
      cost,
      budgetPercent: Number.isFinite(share) ? Math.round(share * 100) : 0,
      tension: material.tension,
      compression: material.compression,
      stiffness: material.stiffness,
    };
  });
  return result.sort((a, b) => a.cost - b.cost);
}

// Describes the load a chosen material should receive in a truss design.
export function recommendMaterial(load, length, compression = false) {
  const candidates = Object.values(MATERIALS)
    .filter((material) => !(material.id === 'cable' && compression))
    .map((material) => {
      const capacity = capacityFor(material, length, compression);
      const excess = Math.max(0, load - capacity);
      const strengthPenalty = excess * 40;
      const cost = memberCost(material.id, length);
      const score = cost + strengthPenalty + (material.id === 'road' ? 12 : 0);
      return { material: material.id, cost, capacity, score, safe: excess === 0 };
    });
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0] ?? { material: 'wood', cost: memberCost('wood', length), capacity: 0, score: 0, safe: false };
}

// Returns a human-readable member capacity for the selected force direction.
export function memberCapacityLabel(id, length, compression = false) {
  const material = materialById(id);
  const capacity = capacityFor(material, length, compression);
  const rounded = Math.round(capacity * 100) / 100;
  return `${material.name} ${compression ? 'BUCKLING' : 'TENSION'} LIMIT  ${rounded.toFixed(2)}`;
}

// Totals installed material cost and mass across a selected member list.
export function summarizeMaterialUse(members, joints) {
  const byMaterial = {};
  let totalCost = 0;
  let totalMass = 0;
  for (const member of members) {
    const a = joints.find((joint) => joint.id === member.a);
    const b = joints.find((joint) => joint.id === member.b);
    if (!a || !b) continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const cost = memberCost(member.material, length);
    const mass = memberMass(member.material, length);
    totalCost += cost;
    totalMass += mass;
    if (!byMaterial[member.material]) byMaterial[member.material] = { count: 0, cost: 0, mass: 0 };
    byMaterial[member.material].count += 1;
    byMaterial[member.material].cost += cost;
    byMaterial[member.material].mass += mass;
  }
  return { totalCost, totalMass, byMaterial };
}

// Produces the four palette swatches and their keyboard labels for the HUD.
export function materialPalette() {
  return Object.values(MATERIALS).map((material, index) => ({
    id: material.id,
    key: String(index + 1),
    name: material.name,
    cost: material.cost,
    color: material.color,
    dark: material.dark,
    texture: material.texture,
    hint: materialDesignTip(material.id),
  }));
}

// Formats a span cost without decimals for the ghost beam readout.
export function formatMemberCost(id, length) {
  const cost = memberCost(id, length);
  return `${cost} CR  •  ${length.toFixed(1)}m ${materialById(id).name.toUpperCase()}`;
}
