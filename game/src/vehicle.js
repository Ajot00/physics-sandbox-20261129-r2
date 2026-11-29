// Lightweight vehicles ride directly on road members in the truss solver.
import { applyWheelLoad, memberJoints } from './truss.js';

const VEHICLES = {
  truck: { name: 'TRUCK', mass: 1, width: 1.5, speed: 3.6, color: '#f07d42', cab: '#ffd081' },
  bus: { name: 'BUS', mass: 2.4, width: 2.6, speed: 2.7, color: '#e2b84f', cab: '#f4dfae' },
  tractor: { name: 'TRACTOR', mass: 1.8, width: 1.7, speed: 2.4, color: '#76b86d', cab: '#d8ed9c' },
};

// Creates a vehicle chassis, wheels and route state.
export function createVehicle(type, x, direction = 1, options = {}) {
  const definition = VEHICLES[type] ?? VEHICLES.truck;
  return {
    type,
    name: definition.name,
    x,
    y: options.y ?? 0,
    px: x,
    py: options.y ?? 0,
    vx: 0,
    vy: 0,
    direction,
    width: definition.width,
    mass: definition.mass,
    speed: definition.speed,
    color: definition.color,
    cab: definition.cab,
    wheelBase: definition.width * 0.68,
    wheelRadius: type === 'bus' ? 0.22 : 0.2,
    drive: 0,
    onDeck: false,
    fallen: false,
    crossed: false,
    distance: 0,
    trailer: options.trailer ? { width: 1.5, load: 'HAY' } : null,
    bob: 0,
  };
}

// Places a stopped vehicle on the approach bank.
export function placeVehicle(vehicle, x, y) {
  vehicle.x = x;
  vehicle.y = y;
  vehicle.px = x;
  vehicle.py = y;
  vehicle.vx = 0;
  vehicle.vy = 0;
  vehicle.drive = 0;
  vehicle.fallen = false;
  vehicle.crossed = false;
  return vehicle;
}

// Samples both wheel positions against nearby road members.
export function vehicleOnDeck(vehicle, truss) {
  const leftX = vehicle.x - vehicle.wheelBase * 0.5;
  const rightX = vehicle.x + vehicle.wheelBase * 0.5;
  const left = applyWheelLoad(truss, leftX, vehicle.mass * 0.45);
  const right = applyWheelLoad(truss, rightX, vehicle.mass * 0.55);
  if (!left && !right) return null;
  const leftY = left?.y ?? right.y;
  const rightY = right?.y ?? left.y;
  return {
    leftY,
    rightY,
    centerY: (leftY + rightY) * 0.5,
    slope: Math.atan2(rightY - leftY, vehicle.wheelBase),
    members: [left?.member, right?.member].filter(Boolean),
  };
}

// Advances throttle, wheel support and fall state for one fixed step.
export function stepVehicle(vehicle, truss, delta, route, floorY) {
  if (vehicle.fallen || vehicle.crossed) return vehicle;
  const dt = Math.min(delta, 0.05);
  const targetSpeed = vehicle.speed * vehicle.direction * vehicle.drive;
  vehicle.vx += (targetSpeed - vehicle.vx) * Math.min(1, dt * 2.8);
  const oldX = vehicle.x;
  vehicle.x += vehicle.vx * dt;
  vehicle.distance += Math.abs(vehicle.x - oldX);
  const deck = vehicleOnDeck(vehicle, truss);
  if (deck) {
    vehicle.onDeck = true;
    vehicle.y = deck.centerY - vehicle.wheelRadius - 0.18;
    vehicle.vy = 0;
    vehicle.slope += (deck.slope - vehicle.slope) * Math.min(1, dt * 8);
  } else {
    vehicle.onDeck = false;
    vehicle.vy += truss.gravity * dt;
    vehicle.y += vehicle.vy * dt;
    vehicle.slope *= 0.985;
  }
  if (vehicle.y + vehicle.wheelRadius >= floorY) {
    vehicle.fallen = true;
    vehicle.y = floorY - vehicle.wheelRadius;
  }
  if (vehicle.direction > 0 && vehicle.x >= route.endX) vehicle.crossed = true;
  if (vehicle.direction < 0 && vehicle.x <= route.startX) vehicle.crossed = true;
  vehicle.bob += dt * (vehicle.onDeck ? 6 : 2);
  vehicle.px = vehicle.x;
  vehicle.py = vehicle.y;
  return vehicle;
}

// Activates the engine with a smooth ramp instead of a sudden teleport.
export function throttleVehicle(vehicle, amount = 1) {
  vehicle.drive = Math.max(-1, Math.min(1, amount));
  return vehicle;
}

// Resets a vehicle to its starting bank for another fair attempt.
export function resetVehicle(vehicle, startX, startY = 0) {
  return placeVehicle(vehicle, startX, startY);
}

// Returns bridge member coordinates for a supported wheel location.
export function wheelContactPoint(truss, vehicle) {
  const contact = vehicleOnDeck(vehicle, truss);
  if (!contact) return null;
  const first = contact.members[0];
  if (!first) return null;
  const endpoints = memberJoints(truss, first);
  if (!endpoints.a || !endpoints.b) return null;
  return { x: vehicle.x, y: contact.centerY, memberId: first.id };
}

// Reports a small vehicle-specific status sentence for the HUD.
export function vehicleStatus(vehicle) {
  if (vehicle.fallen) return `${vehicle.name} IN THE RIVER`;
  if (vehicle.crossed) return `${vehicle.name} CROSSED`;
  if (vehicle.onDeck) return `${vehicle.name} ON SPAN`;
  return `${vehicle.name} READY`;
}
