// Seeded splinters, sparks, dust and splash rings make forces readable.
import { randomBetween } from './random.js';

// Adds a burst of force-shaped particles to a scene's effect list.
export function burstParticles(scene, x, y, kind = 'splinter', count = 12) {
  const particles = scene.particles ?? (scene.particles = []);
  const random = scene.random;
  const palette = particlePalette(kind);
  for (let index = 0; index < count; index += 1) {
    const angle = randomBetween(random, -Math.PI, Math.PI);
    const speed = randomBetween(random, kind === 'dust' ? 0.4 : 1.2, kind === 'spark' ? 5 : 3.2);
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (kind === 'dust' ? 0.8 : 0),
      life: randomBetween(random, 0.3, 0.9),
      age: 0,
      size: randomBetween(random, 0.045, kind === 'dust' ? 0.25 : 0.12),
      color: palette[Math.floor(random() * palette.length)],
      kind,
      spin: randomBetween(random, -8, 8),
      angle: randomBetween(random, 0, Math.PI * 2),
    });
  }
  return particles;
}

// Creates spreading rings for a vehicle entering the water.
export function splashRings(scene, x, y) {
  const particles = scene.particles ?? (scene.particles = []);
  for (let ring = 0; ring < 5; ring += 1) {
    particles.push({
      x,
      y,
      vx: (ring - 2) * 0.7,
      vy: -0.5 - ring * 0.1,
      life: 0.85 + ring * 0.12,
      age: 0,
      size: 0.18 + ring * 0.08,
      color: '#c6f1d9',
      kind: 'ring',
      spin: 0,
      angle: 0,
    });
  }
  burstParticles(scene, x, y, 'splash', 24);
  return particles;
}

// Advances particles with light drag and a shared gravity field.
export function stepParticles(scene, delta = 1 / 60) {
  if (!scene.particles) scene.particles = [];
  const dt = Math.min(delta, 0.05);
  for (const particle of scene.particles) {
    particle.age += dt;
    particle.vy += (particle.kind === 'dust' ? -0.7 : 4.6) * dt;
    particle.vx *= 0.994;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.angle += particle.spin * dt;
  }
  scene.particles = scene.particles.filter((particle) => particle.age < particle.life);
  return scene.particles;
}

// Returns a deterministic color family for each force effect.
function particlePalette(kind) {
  if (kind === 'spark') return ['#fff4ae', '#ffcf66', '#f88c48'];
  if (kind === 'dust') return ['#e7c59a', '#ba9877', '#f1d8b4'];
  if (kind === 'splash') return ['#b8efdb', '#78c5c3', '#f3ffe6'];
  if (kind === 'debris') return ['#9c6b43', '#d5a56b', '#6f5646'];
  return ['#d29b5e', '#f0c17b', '#925d39'];
}

// Converts a snapped member into a visual debris burst.
export function memberBreakEffect(scene, member) {
  const x = (member._ax + member._bx) * 0.5;
  const y = (member._ay + member._by) * 0.5;
  burstParticles(scene, x, y, member.material === 'steel' ? 'spark' : 'splinter', 18);
  burstParticles(scene, x, y, 'dust', 8);
  return { x, y };
}

// Adds light dust puffs below a moving wheel contact.
export function wheelDust(scene, x, y, intensity = 1) {
  const count = Math.max(1, Math.round(intensity * 3));
  return burstParticles(scene, x, y, 'dust', count);
}
