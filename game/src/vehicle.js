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
    wheelAngle: 0,
    slope: 0,
    suspension: 0,
    drive: 0,
    onDeck: false,
    fallen: false,
    crossed: false,
    distance: 0,
    trailer: options.trailer ? {
      width: 1.5,
      load: 'HAY',
      x: x - definition.width * 0.8,
      y: options.y ?? 0,
      vx: 0,
      vy: 0,
      angle: 0,
      wheelAngle: 0,
      mass: 0.85,
    } : null,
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
  vehicle.slope = 0;
  vehicle.suspension = 0;
  vehicle.wheelAngle = 0;
  if (vehicle.trailer) {
    vehicle.trailer.x = x - vehicle.width * 0.8;
    vehicle.trailer.y = y;
    vehicle.trailer.vx = 0;
    vehicle.trailer.vy = 0;
    vehicle.trailer.angle = 0;
    vehicle.trailer.wheelAngle = 0;
  }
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
    vehicle.suspension += (Math.sin(vehicle.bob) * 0.08 - vehicle.suspension) * Math.min(1, dt * 7);
  } else {
    vehicle.onDeck = false;
    vehicle.vy += truss.gravity * dt;
    vehicle.y += vehicle.vy * dt;
    vehicle.slope *= 0.985;
    vehicle.suspension += (0.06 - vehicle.suspension) * Math.min(1, dt * 2);
  }
  vehicle.wheelAngle += vehicle.vx * dt / vehicle.wheelRadius;
  if (vehicle.y + vehicle.wheelRadius >= floorY) {
    vehicle.fallen = true;
    vehicle.y = floorY - vehicle.wheelRadius;
  }
  if (vehicle.direction > 0 && vehicle.x >= route.endX) vehicle.crossed = true;
  if (vehicle.direction < 0 && vehicle.x <= route.startX) vehicle.crossed = true;
  vehicle.bob += dt * (vehicle.onDeck ? 6 : 2);
  if (vehicle.trailer) stepHayTrailer(vehicle, truss, dt);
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

// Advances trailer hitch lag and its own pair of road wheel contacts.
function stepHayTrailer(vehicle, truss, delta) {
  const trailer = vehicle.trailer;
  const hitchX = vehicle.x - vehicle.direction * vehicle.width * 0.5;
  const hitchY = vehicle.y - 0.3;
  const trailerLength = trailer.width * 0.86;
  const targetX = hitchX - vehicle.direction * trailerLength;
  const horizontalError = targetX - trailer.x;
  trailer.vx += horizontalError * Math.min(1, delta * 6);
  trailer.vx *= 0.985;
  trailer.x += trailer.vx;
  const deck = vehicleOnDeck({
    x: trailer.x,
    wheelBase: trailerLength * 0.66,
    mass: trailer.mass,
    wheelRadius: 0.19,
  }, truss);
  if (deck) {
    const targetY = deck.centerY - 0.19;
    trailer.vy += (targetY - trailer.y) * Math.min(1, delta * 10);
    trailer.vy *= 0.84;
    trailer.y += trailer.vy;
    trailer.angle += (deck.slope - trailer.angle) * Math.min(1, delta * 7);
    applyWheelLoad(truss, trailer.x - trailerLength * 0.33, trailer.mass * 0.45);
    applyWheelLoad(truss, trailer.x + trailerLength * 0.33, trailer.mass * 0.55);
  } else {
    trailer.vy += truss.gravity * delta * delta;
    trailer.y += trailer.vy;
    trailer.angle += (vehicle.slope - trailer.angle) * Math.min(1, delta * 2);
  }
  trailer.wheelAngle += trailer.vx / 0.19;
  trailer.hitchY = hitchY;
}

// Resolves horizontal overlap when two vehicles meet on a shared deck.
export function resolveVehicleCollision(first, second, restitution = 0.18) {
  if (first.fallen || second.fallen || first.crossed || second.crossed) return false;
  const halfWidth = (first.width + second.width) * 0.5;
  const separation = second.x - first.x;
  if (Math.abs(separation) >= halfWidth || Math.abs(first.y - second.y) > 1) return false;
  const direction = separation === 0 ? 1 : Math.sign(separation);
  const overlap = halfWidth - Math.abs(separation);
  first.x -= direction * overlap * 0.5;
  second.x += direction * overlap * 0.5;
  const relativeSpeed = second.vx - first.vx;
  const impulse = relativeSpeed * (1 + restitution) * 0.5;
  first.vx += impulse;
  second.vx -= impulse;
  first.suspension += 0.05;
  second.suspension += 0.05;
  return true;
}

// Advances a convoy together and resolves each overlapping vehicle pair.
export function stepVehicleConvoy(vehicles, truss, delta, route, floorY) {
  for (const vehicle of vehicles) stepVehicle(vehicle, truss, delta, route, floorY);
  let collisions = 0;
  for (let firstIndex = 0; firstIndex < vehicles.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < vehicles.length; secondIndex += 1) {
      if (resolveVehicleCollision(vehicles[firstIndex], vehicles[secondIndex])) collisions += 1;
    }
  }
  return { vehicles, collisions };
}

// Measures axle and trailer weight for a challenge result or tooltip.
export function vehicleLoad(vehicle) {
  const trailerMass = vehicle.trailer?.mass ?? 0;
  return {
    chassis: vehicle.mass,
    trailer: trailerMass,
    total: vehicle.mass + trailerMass,
    axleLoad: (vehicle.mass + trailerMass) * 9.8 / 2,
    wheelbase: vehicle.wheelBase,
  };
}

// Computes a vehicle's signed progress along its current route.
export function vehicleProgress(vehicle, route) {
  const total = Math.max(0.001, route.endX - route.startX);
  const travelled = vehicle.direction >= 0
    ? vehicle.x - route.startX
    : route.endX - vehicle.x;
  return Math.max(0, Math.min(1, travelled / total));
}

// Returns the nearest active road segment under any axle of a vehicle.
export function vehicleSupportMembers(vehicle, truss) {
  const supportPoints = [
    vehicle.x - vehicle.wheelBase * 0.5,
    vehicle.x + vehicle.wheelBase * 0.5,
  ];
  if (vehicle.trailer) {
    supportPoints.push(vehicle.trailer.x - vehicle.trailer.width * 0.3);
    supportPoints.push(vehicle.trailer.x + vehicle.trailer.width * 0.3);
  }
  return [...new Set(supportPoints.flatMap((x) => roadSegmentsNear(truss, x).map((member) => member.id)))];
}
