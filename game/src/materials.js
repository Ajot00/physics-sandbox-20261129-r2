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
