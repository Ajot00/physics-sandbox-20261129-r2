// Wrecking ball, bombs and rubble scoring for the demolition sandbox.
import { memberJoints, snapMember, debrisStatistics } from './truss.js';

// Releases the suspended ball with an angular impulse from the drag gesture.
export function swingBall(scene, pointerX, pointerY) {
  const ball = scene.ball;
  if (!ball) return false;
  const dx = pointerX - ball.anchorX;
  const dy = pointerY - ball.anchorY;
  const angle = Math.atan2(dx, dy);
  ball.angle = Math.max(-1.35, Math.min(1.35, angle));
  ball.angularVelocity = (ball.angle - (ball.previousAngle ?? 0)) * 0.9;
  ball.previousAngle = ball.angle;
  ball.released = true;
  return true;
}

// Pulls the wrecking ball back toward a pointer while it is held.
export function aimBall(scene, pointerX, pointerY) {
  const ball = scene.ball;
  if (!ball || ball.released) return null;
  const dx = pointerX - ball.anchorX;
  const dy = pointerY - ball.anchorY;
  ball.angle = Math.max(-1.25, Math.min(1.25, Math.atan2(dx, dy)));
  return ballPosition(scene);
}

// Computes the ball's position from the pendulum angle and cable length.
export function ballPosition(scene) {
  const ball = scene.ball;
  if (!ball) return null;
  return {
    x: ball.anchorX + Math.sin(ball.angle) * ball.length,
    y: ball.anchorY + Math.cos(ball.angle) * ball.length,
  };
}

// Advances pendulum motion and applies impacts to nearby wooden members.
export function stepDemolition(scene, delta = 1 / 60) {
  const ball = scene.ball;
  if (!ball) return scene;
  const dt = Math.min(delta, 0.05);
  if (ball.released) {
    const gravity = 9.8;
    ball.angularVelocity += (-gravity / ball.length) * Math.sin(ball.angle) * dt;
    ball.angularVelocity *= 0.998;
    ball.angle += ball.angularVelocity * dt;
  }
  const position = ballPosition(scene);
  ball.px = ball.x;
  ball.py = ball.y;
  ball.x = position.x;
  ball.y = position.y;
  if (ball.released) hitNearbyMembers(scene, ball.x, ball.y);
  for (const bomb of scene.bombs) bomb.life -= dt;
  scene.bombs = scene.bombs.filter((bomb) => bomb.life > 0);
  scene.rubble = rubbleScore(scene);
  return scene;
}

// Snaps members close to the ball and gives connected joints an impact kick.
function hitNearbyMembers(scene, x, y) {
  const ball = scene.ball;
  for (const member of scene.truss.members) {
    if (member.broken) continue;
    const { a, b } = memberJoints(scene.truss, member);
    if (!a || !b) continue;
    const distance = distanceToSegment(x, y, a.x, a.y, b.x, b.y);
    if (distance > ball.radius + 0.25) continue;
    const speed = Math.hypot(ball.angularVelocity * ball.length, 0);
    member.damage += Math.max(0.3, speed * 0.65);
    if (member.damage > 0.72 || ball.hits < 2) {
      snapMember(scene.truss, member, 'wrecking ball');
      ball.hits += 1;
      const kick = Math.min(1.4, speed * 0.16);
      if (!a.pinned) a.px -= kick;
      if (!b.pinned) b.px += kick;
      scene.shake = Math.max(scene.shake, Math.min(1.2, speed * 0.12));
    }
  }
}

// Returns the shortest distance from a point to a line segment.
function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Creates and immediately detonates a bomb at the chosen world point.
export function explodeAt(scene, x, y, radius = 3) {
  const bomb = { x, y, radius, life: 0.22, power: 1 };
  scene.bombs.push(bomb);
  for (const member of scene.truss.members) {
    if (member.broken) continue;
    const { a, b } = memberJoints(scene.truss, member);
    if (!a || !b) continue;
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5;
    const distance = Math.hypot(mx - x, my - y);
    if (distance > radius) continue;
    const impulse = (1 - distance / radius) * 3;
    member.damage += impulse * 0.32;
    if (member.damage > 0.55) snapMember(scene.truss, member, 'blast');
    if (!a.pinned) a.px -= (mx - x) * impulse * 0.03;
    if (!b.pinned) b.px -= (mx - x) * impulse * 0.03;
  }
  scene.shake = Math.max(scene.shake, 0.8);
  return bomb;
}

// Sums broken member mass and displaced structure into a rubble score.
export function rubbleScore(scene) {
  const broken = scene.truss.members.filter((member) => member.broken);
  const mass = broken.reduce((total, member) => total + (member.material === 'steel' ? 3 : member.material === 'wood' ? 1.2 : 0.8), 0);
  const fragments = debrisStatistics(scene.truss);
  const hits = scene.ball?.hits ?? 0;
  return Math.round(mass * 120 + fragments.mass * 6 + fragments.energy * 8 + hits * 85 + scene.bombs.length * 25);
}

// Returns whether the demolition target has lost a useful portion of its frame.
export function demolitionComplete(scene) {
  const total = scene.truss.members.length;
  const broken = scene.truss.members.filter((member) => member.broken).length;
  return total > 0 && broken / total >= 0.68;
}

// Provides a compact score label for the demolition HUD.
export function demolitionGrade(scene) {
  const score = rubbleScore(scene);
  if (score >= 1800) return { rank: 'MASTER WRECKER', score };
  if (score >= 900) return { rank: 'CLEAN SWEEP', score };
  if (score >= 250) return { rank: 'GOOD HIT', score };
  return { rank: 'WRECKING BALL READY', score };
}
