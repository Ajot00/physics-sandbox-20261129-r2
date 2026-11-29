// Hand-drawn canyon environments, stressed trusses, vehicles and effects.
import { memberJoints } from './truss.js';
import { materialById, stressColor } from './materials.js';
import { ballPosition } from './demolition.js';
import { updateFps, renderHud, drawText } from './ui.js';

const VIEW = { left: 176, right: 1080, top: 145, bottom: 628 };

// Creates the renderer state and initial world camera.
export function createRenderer(canvas) {
  const context = canvas.getContext('2d', { alpha: false });
  return {
    canvas,
    context,
    camera: { x: 0, y: 0, zoom: 1, targetX: 0, targetY: 0 },
    scale: 30,
    originX: 0,
    originY: 0,
    frame: 0,
    lastTime: performance.now(),
  };
}

// Renders the complete scene and HUD at native 1280 by 720 resolution.
export function renderWorld(renderer, scene, state, ui, delta = 1 / 60) {
  const { canvas, context } = renderer;
  if (canvas.width !== 1280 || canvas.height !== 720) {
    canvas.width = 1280;
    canvas.height = 720;
  }
  updateFps(ui);
  renderer.frame += 1;
  updateCamera(renderer, scene);
  drawBackdrop(context, scene, renderer);
  drawFarCliffs(context, scene, renderer);
  drawWater(context, scene, renderer);
  drawLandscape(context, scene, renderer);
  drawConstructionGrid(context, scene, renderer, state);
  drawScenery(context, scene, renderer);
  drawTruss(context, scene, renderer);
  drawVehicles(context, scene, renderer);
  if (scene.mode === 'demolition') drawWreckingBall(context, scene, renderer);
  drawParticles(context, scene, renderer);
  drawGhost(context, state, renderer);
  drawWorldLabels(context, scene, renderer);
  renderHud(context, scene, state, ui);
  drawCredits(context);
  renderer.lastTime += delta * 1000;
}

// Reframes the world so both banks remain visible at every span length.
function updateCamera(renderer, scene) {
  const span = Math.max(12, scene.endX - scene.startX + 5);
  const available = VIEW.right - VIEW.left;
  const fit = Math.min(38, available / span);
  renderer.scale = fit * renderer.camera.zoom;
  const worldCenter = (scene.startX + scene.endX) * 0.5 + renderer.camera.x;
  const screenCenter = (VIEW.left + VIEW.right) * 0.5;
  renderer.originX = screenCenter - worldCenter * renderer.scale;
  renderer.originY = 430 + renderer.camera.y;
}

// Maps a world position into the canvas viewport.
export function worldToScreen(renderer, x, y) {
  return {
    x: renderer.originX + x * renderer.scale,
    y: renderer.originY + (y - 9) * renderer.scale,
  };
}

// Maps a screen position back into editable world coordinates.
export function screenToWorld(renderer, x, y) {
  return {
    x: (x - renderer.originX) / renderer.scale,
    y: (y - renderer.originY) / renderer.scale + 9,
  };
}

// Paints the sunset sky with a subtle warm vertical gradient.
function drawBackdrop(context, scene, renderer) {
  const gradient = context.createLinearGradient(0, 0, 0, 580);
  gradient.addColorStop(0, scene.palette.sky);
  gradient.addColorStop(0.48, '#f4c28b');
  gradient.addColorStop(1, '#e8b98b');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1280, 720);
  const sunX = scene.sceneId === 'canyon' ? 1032 : 952;
  drawSun(context, sunX, 186, scene.sceneId === 'canyon' ? 68 : 49);
  drawCloud(context, 430, 174, 1.1, 0.22);
  drawCloud(context, 789, 231, 0.72, 0.17);
  drawCloud(context, 239, 266, 0.55, 0.15);
  drawAtmosphere(context, scene);
}

// Draws a layered sun with radial glow and delicate atmospheric rings.
function drawSun(context, x, y, radius) {
  const glow = context.createRadialGradient(x, y, radius * 0.18, x, y, radius * 2.7);
  glow.addColorStop(0, 'rgba(255,235,181,0.82)');
  glow.addColorStop(0.38, 'rgba(255,224,162,0.28)');
  glow.addColorStop(1, 'rgba(255,222,167,0)');
  context.fillStyle = glow;
  context.beginPath();
  context.arc(x, y, radius * 2.7, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#ffe5a7';
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = 'rgba(255,248,211,0.5)';
  context.beginPath();
  context.arc(x - radius * 0.24, y - radius * 0.22, radius * 0.63, 0, Math.PI * 2);
  context.fill();
}

// Draws soft wide clouds with a pink dusk under-shade.
function drawCloud(context, x, y, scale, alpha) {
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = '#fff0d2';
  context.beginPath();
  context.ellipse(x, y, 57 * scale, 13 * scale, 0, 0, Math.PI * 2);
  context.ellipse(x - 25 * scale, y + 1 * scale, 22 * scale, 11 * scale, 0, 0, Math.PI * 2);
  context.ellipse(x + 10 * scale, y - 8 * scale, 26 * scale, 15 * scale, 0, 0, Math.PI * 2);
  context.ellipse(x + 37 * scale, y, 20 * scale, 10 * scale, 0, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

// Adds an atmospheric haze tint that changes with the authored palette.
function drawAtmosphere(context, scene) {
  context.fillStyle = scene.palette.season === 'copper' ? 'rgba(187,78,49,0.06)' : 'rgba(255,221,174,0.08)';
  context.fillRect(0, 120, 1280, 420);
}

// Draws distant canyon ridges as long overlapping silhouettes.
function drawFarCliffs(context, scene, renderer) {
  const base = scene.deckY + 3.2;
  const top = 270;
  const color = scene.palette.season === 'copper' ? '#bd7152' : '#b38872';
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(0, top + 110);
  for (let x = 0; x <= 1280; x += 80) {
    const wave = Math.sin(x * 0.009 + scene.seed) * 22 + Math.cos(x * 0.017) * 14;
    context.lineTo(x, top + wave);
  }
  context.lineTo(1280, 530);
  context.lineTo(0, 530);
  context.closePath();
  context.fill();
  context.fillStyle = 'rgba(255,207,153,0.16)';
  context.beginPath();
  context.moveTo(0, top + 150);
  for (let x = 0; x <= 1280; x += 120) {
    context.lineTo(x, top + 58 + Math.sin(x * 0.006 + 3) * 18);
  }
  context.lineTo(1280, 515);
  context.lineTo(0, 515);
  context.closePath();
  context.fill();
}

// Draws moving water, layered wave ribbons and the channel mark.
function drawWater(context, scene, renderer) {
  const waterY = worldToScreen(renderer, 0, scene.floorY - 0.3).y;
  const gradient = context.createLinearGradient(0, waterY, 0, 720);
  gradient.addColorStop(0, scene.palette.water);
  gradient.addColorStop(1, '#244e60');
  context.fillStyle = gradient;
  context.fillRect(0, waterY, 1280, 720 - waterY);
  for (let row = 0; row < 7; row += 1) {
    const y = waterY + 15 + row * 24;
    context.strokeStyle = `rgba(208,237,216,${0.14 - row * 0.012})`;
    context.lineWidth = row === 0 ? 2 : 1;
    context.beginPath();
    for (let x = 0; x <= 1280; x += 18) {
      const phase = x * 0.017 + scene.truss.time * (1.2 + row * 0.07) + row * 1.9;
      const yy = y + Math.sin(phase) * 2.7 + Math.cos(phase * 0.48) * 1.4;
      if (x === 0) context.moveTo(x, yy);
      else context.lineTo(x, yy);
    }
    context.stroke();
  }
  if (scene.boatChannel) drawChannelMarkers(context, renderer, scene);
}

// Draws gold channel limit marks for the boat clearance challenge.
function drawChannelMarkers(context, renderer, scene) {
  const left = worldToScreen(renderer, scene.gapStart + 2, scene.floorY - 1.8);
  const right = worldToScreen(renderer, scene.gapEnd - 2, scene.floorY - 1.8);
  context.setLineDash([7, 8]);
  context.strokeStyle = 'rgba(255,225,130,0.62)';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(left.x, left.y);
  context.lineTo(right.x, right.y);
  context.stroke();
  context.setLineDash([]);
  drawText(context, 'KEEP THIS CHANNEL CLEAR', (left.x + right.x) * 0.5, left.y - 10, 10, '#fff1c4', '800', 'center');
}

// Draws the canyon shelves and earth floor with hand-cut striation.
function drawLandscape(context, scene, renderer) {
  const leftTop = worldToScreen(renderer, scene.gapStart, scene.deckY);
  const rightTop = worldToScreen(renderer, scene.gapEnd, scene.deckY);
  const riverY = worldToScreen(renderer, 0, scene.floorY - 0.3).y;
  const earth = scene.palette.rock;
  context.fillStyle = earth;
  context.beginPath();
  context.moveTo(0, leftTop.y - 5);
  context.lineTo(leftTop.x + 1, leftTop.y - 5);
  context.lineTo(leftTop.x + 2, riverY + 22);
  context.lineTo(0, riverY + 5);
  context.closePath();
  context.fill();
  context.beginPath();
  context.moveTo(rightTop.x - 1, rightTop.y - 5);
  context.lineTo(1280, rightTop.y - 5);
  context.lineTo(1280, riverY + 5);
  context.lineTo(rightTop.x - 2, riverY + 22);
  context.closePath();
  context.fill();
  drawRockStrata(context, 0, leftTop.x, leftTop.y, riverY, scene);
  drawRockStrata(context, rightTop.x, 1280, rightTop.y, riverY, scene);
  context.fillStyle = 'rgba(247,204,139,0.36)';
  context.fillRect(0, leftTop.y - 7, leftTop.x, 8);
  context.fillRect(rightTop.x, rightTop.y - 7, 1280 - rightTop.x, 8);
}

// Adds several subtle geological strata contours on each bank.
function drawRockStrata(context, left, right, deckY, waterY, scene) {
  for (let line = 0; line < 8; line += 1) {
    const y = deckY + 28 + line * 37;
    if (y > waterY + 4) break;
    context.strokeStyle = line % 2 ? 'rgba(47,42,44,0.19)' : 'rgba(248,202,153,0.22)';
    context.lineWidth = line % 3 === 0 ? 3 : 1.5;
    context.beginPath();
    context.moveTo(left, y);
    const middle = (left + right) * 0.5;
    context.quadraticCurveTo(middle, y + 8 * Math.sin(line * 1.4 + scene.seed), right, y - 2);
    context.stroke();
  }
}

// Renders a quiet snap grid only when the user is building.
function drawConstructionGrid(context, scene, renderer, state) {
  if (state.running || scene.mode === 'demolition') return;
  context.save();
  context.fillStyle = 'rgba(73,57,46,0.11)';
  for (let x = Math.ceil(scene.startX - 1); x <= scene.endX + 1; x += 1) {
    for (let y = Math.ceil(scene.deckY - 4); y <= scene.floorY - 1; y += 1) {
      const point = worldToScreen(renderer, x, y);
      if (point.x < VIEW.left || point.x > VIEW.right || point.y < 145 || point.y > VIEW.bottom) continue;
      context.beginPath();
      context.arc(point.x, point.y, 1.2, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();
}

// Draws authored scenery objects such as pines, towers, boat and bank posts.
function drawScenery(context, scene, renderer) {
  for (const object of scene.scenery) {
    if (object.type === 'pine' || object.type === 'scrub') drawPlant(context, renderer, object);
    if (object.type === 'strata') drawStrataRock(context, renderer, object);
    if (object.type === 'tower') drawTower(context, renderer, object);
    if (object.type === 'boat') drawBoat(context, renderer, object, scene.truss.time);
    if (object.type === 'yardCrane') drawYardCrane(context, renderer, object);
  }
  drawBankPosts(context, scene, renderer);
}

// Draws a small stylized pine or scrub silhouette on the cliff edge.
function drawPlant(context, renderer, object) {
  const point = worldToScreen(renderer, object.x, object.y);
  const scale = renderer.scale * (object.scale ?? 1) * 0.55;
  const color = object.type === 'pine' ? '#536d59' : '#718165';
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(point.x, point.y);
  context.lineTo(point.x - scale * 0.34, point.y - scale * 0.72);
  context.lineTo(point.x - scale * 0.11, point.y - scale * 0.68);
  context.lineTo(point.x - scale * 0.26, point.y - scale * 1.05);
  context.lineTo(point.x + scale * 0.26, point.y - scale * 1.05);
  context.lineTo(point.x + scale * 0.12, point.y - scale * 0.66);
  context.lineTo(point.x + scale * 0.36, point.y - scale * 0.67);
  context.closePath();
  context.fill();
  context.strokeStyle = 'rgba(250,221,170,0.35)';
  context.lineWidth = 1;
  context.stroke();
}

// Adds a flecked rock ledge in the distant background.
function drawStrataRock(context, renderer, object) {
  const point = worldToScreen(renderer, object.x, object.y);
  const radius = Math.max(2, renderer.scale * 0.09 * object.scale);
  context.fillStyle = object.layer === 0 ? 'rgba(111,72,64,0.48)' : 'rgba(239,189,142,0.32)';
  context.beginPath();
  context.ellipse(point.x, point.y, radius * 2.5, radius * 0.65, 0.08, 0, Math.PI * 2);
  context.fill();
}

// Draws a tall timber cable tower rooted at a rocky pier.
function drawTower(context, renderer, object) {
  const point = worldToScreen(renderer, object.x, object.y);
  const base = worldToScreen(renderer, object.x, 9.1);
  context.strokeStyle = '#704c3a';
  context.lineWidth = Math.max(6, renderer.scale * 0.24);
  context.beginPath();
  context.moveTo(point.x - 8, point.y);
  context.lineTo(base.x - 8, base.y);
  context.moveTo(point.x + 8, point.y);
  context.lineTo(base.x + 8, base.y);
  context.stroke();
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(point.x - 15, point.y + 4);
  context.lineTo(point.x + 15, point.y + 4);
  context.moveTo(point.x - 12, point.y + renderer.scale * 0.65);
  context.lineTo(point.x + 12, point.y + renderer.scale * 0.65);
  context.stroke();
}

// Draws a small channel boat with a cream sail and warm hull.
function drawBoat(context, renderer, object, time) {
  const drift = Math.sin(time * 0.5) * 0.18;
  const point = worldToScreen(renderer, object.x + drift, object.y);
  const size = renderer.scale;
  context.fillStyle = '#8b503b';
  context.beginPath();
  context.moveTo(point.x - size * 0.8, point.y);
  context.lineTo(point.x + size * 0.8, point.y);
  context.lineTo(point.x + size * 0.54, point.y + size * 0.22);
  context.lineTo(point.x - size * 0.53, point.y + size * 0.22);
  context.closePath();
  context.fill();
  context.strokeStyle = '#6c4838';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(point.x, point.y);
  context.lineTo(point.x, point.y - size * 0.8);
  context.lineTo(point.x + size * 0.5, point.y - size * 0.15);
  context.closePath();
  context.fillStyle = '#f4e3bd';
  context.fill();
  context.stroke();
}

// Draws the hanging beam arm and timber posts in the wrecking yard.
function drawYardCrane(context, renderer, object) {
  const base = worldToScreen(renderer, object.x, object.y + 2);
  const top = worldToScreen(renderer, object.x, object.y);
  context.strokeStyle = '#664d3d';
  context.lineWidth = 8;
  context.beginPath();
  context.moveTo(base.x, base.y);
  context.lineTo(top.x, top.y);
  context.lineTo(top.x + renderer.scale * 3, top.y);
  context.stroke();
  context.strokeStyle = '#b57a4c';
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(top.x + renderer.scale * 2.7, top.y);
  context.lineTo(top.x + renderer.scale * 2.7, top.y + renderer.scale * 3);
  context.stroke();
}

// Draws stout stone piers, cliff caps and anchors at each bank.
function drawBankPosts(context, scene, renderer) {
  for (const x of [scene.gapStart, scene.gapEnd]) {
    const top = worldToScreen(renderer, x, scene.deckY);
    const bottom = worldToScreen(renderer, x, scene.deckY + 2.2);
    context.fillStyle = scene.sceneId === 'free' ? '#bca285' : '#9b745e';
    context.beginPath();
    context.moveTo(top.x - 17, top.y);
    context.lineTo(top.x + 17, top.y);
    context.lineTo(top.x + 23, bottom.y);
    context.lineTo(top.x - 23, bottom.y);
    context.closePath();
    context.fill();
    context.strokeStyle = 'rgba(62,50,45,0.35)';
    context.lineWidth = 2;
    context.stroke();
    drawCircle(context, top.x, top.y, 5, '#edc785');
  }
}

// Draws member glow, structural depth and material-specific texture.
function drawTruss(context, scene, renderer) {
  for (const member of scene.truss.members) {
    const endpoints = memberJoints(scene.truss, member);
    if (!endpoints.a || !endpoints.b) continue;
    if (member.broken) {
      drawBrokenMember(context, renderer, member);
      continue;
    }
    drawMember(context, renderer, member, endpoints.a, endpoints.b);
  }
  drawJoints(context, scene, renderer);
  drawDebris(context, scene, renderer);
}

// Draws a single timber, cable, road or riveted steel member under stress.
export function drawMember(context, renderer, member, a, b) {
  const first = worldToScreen(renderer, a.x, a.y);
  const second = worldToScreen(renderer, b.x, b.y);
  const material = materialById(member.material);
  const width = member.road ? 13 : member.material === 'cable' ? 3 : 8;
  const color = stressColor(member.ratio, member.compression);
  context.save();
  context.lineCap = member.material === 'cable' ? 'round' : 'square';
  if (member.ratio > 0.55) {
    context.shadowColor = color;
    context.shadowBlur = Math.min(19, 5 + member.ratio * 10);
  }
  context.strokeStyle = material.dark;
  context.lineWidth = width + 4;
  context.beginPath();
  context.moveTo(first.x, first.y);
  context.lineTo(second.x, second.y);
  context.stroke();
  context.shadowBlur = 0;
  context.strokeStyle = member.ratio > 0.14 ? color : material.color;
  context.lineWidth = width;
  if (member.material === 'cable') context.setLineDash([5, 3]);
  context.beginPath();
  context.moveTo(first.x, first.y);
  context.lineTo(second.x, second.y);
  context.stroke();
  context.setLineDash([]);
  if (member.material === 'wood') drawWoodGrain(context, first, second, width);
  if (member.material === 'steel') drawSteelFlange(context, first, second, width);
  if (member.material === 'road') drawAsphaltDeck(context, first, second);
  if (member.material === 'cable') drawCableTwist(context, first, second);
  if (member.ratio > 0.8) drawStressTicks(context, first, second, color);
  context.restore();
}

// Draws lengthwise wood grain and two tiny nail heads.
function drawWoodGrain(context, a, b, width) {
  const angle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI * 0.5;
  const offsetX = Math.cos(angle) * 1.2;
  const offsetY = Math.sin(angle) * 1.2;
  context.strokeStyle = 'rgba(255,218,157,0.55)';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(a.x + offsetX, a.y + offsetY);
  context.lineTo(b.x + offsetX, b.y + offsetY);
  context.stroke();
  drawCircle(context, a.x, a.y, 1.7, '#f4d49a');
  drawCircle(context, b.x, b.y, 1.7, '#f4d49a');
}

// Adds a central I-beam highlight and aligned rivet dots.
function drawSteelFlange(context, a, b, width) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 8) return;
  const nx = -dy / length * (width * 0.28);
  const ny = dx / length * (width * 0.28);
  context.strokeStyle = 'rgba(236,251,255,0.62)';
  context.lineWidth = 1.6;
  context.beginPath();
  context.moveTo(a.x + nx, a.y + ny);
  context.lineTo(b.x + nx, b.y + ny);
  context.stroke();
  drawCircle(context, a.x, a.y, 2, '#e9f0df');
  drawCircle(context, b.x, b.y, 2, '#e9f0df');
}

// Gives the road deck a dark asphalt center and pale painted edges.
function drawAsphaltDeck(context, a, b) {
  context.strokeStyle = '#5b5c55';
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(a.x, a.y - 3);
  context.lineTo(b.x, b.y - 3);
  context.stroke();
  context.strokeStyle = 'rgba(255,235,190,0.9)';
  context.lineWidth = 1.5;
  context.setLineDash([8, 8]);
  context.beginPath();
  context.moveTo(a.x + 2, a.y - 5);
  context.lineTo(b.x - 2, b.y - 5);
  context.stroke();
  context.setLineDash([]);
}

// Draws fine diagonal cable strands that catch the sunset light.
function drawCableTwist(context, a, b) {
  context.strokeStyle = 'rgba(255,238,179,0.72)';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(a.x, a.y - 1.5);
  context.lineTo(b.x, b.y + 1.5);
  context.stroke();
}

// Paints short cross marks near the red end of a stressed member.
function drawStressTicks(context, a, b, color) {
  const x = a.x * 0.35 + b.x * 0.65;
  const y = a.y * 0.35 + b.y * 0.65;
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(x - 4, y - 5);
  context.lineTo(x + 4, y + 5);
  context.moveTo(x + 3, y - 6);
  context.lineTo(x + 11, y + 4);
  context.stroke();
}

// Draws free and pinned joints with visible anchor bolts.
function drawJoints(context, scene, renderer) {
  for (const joint of scene.truss.joints) {
    const point = worldToScreen(renderer, joint.x, joint.y);
    const radius = joint.pinned ? 5 : 3.3;
    context.fillStyle = joint.pinned ? '#f3d291' : '#efd5a7';
    context.beginPath();
    context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = joint.pinned ? '#57443a' : '#80624e';
    context.lineWidth = joint.pinned ? 2 : 1;
    context.stroke();
    if (joint.pinned) drawCircle(context, point.x, point.y, 1.5, '#79604c');
  }
}

// Leaves a fractured line and material-colored splinters at a snap point.
function drawBrokenMember(context, renderer, member) {
  const x = (member._ax + member._bx) * 0.5;
  const y = (member._ay + member._by) * 0.5;
  const first = worldToScreen(renderer, member._ax, member._ay);
  const second = worldToScreen(renderer, member._bx, member._by);
  const midpoint = worldToScreen(renderer, x, y);
  context.strokeStyle = member.material === 'steel' ? '#e39c66' : '#e2b16b';
  context.lineWidth = member.material === 'cable' ? 2 : 5;
  context.setLineDash([Math.hypot(first.x - midpoint.x, first.y - midpoint.y) * 0.72, 5]);
  context.beginPath();
  context.moveTo(first.x, first.y);
  context.lineTo(second.x, second.y);
  context.stroke();
  context.setLineDash([]);
  drawCircle(context, midpoint.x, midpoint.y, 4, '#f4d092');
}

// Draws snapped beam fragments as rotating pieces that settle into the river.
function drawDebris(context, scene, renderer) {
  for (const chunk of scene.truss.debris) {
    const point = worldToScreen(renderer, chunk.x, chunk.y);
    const ageAlpha = Math.min(1, chunk.life / 1.4);
    const material = materialById(chunk.material);
    const length = chunk.length * renderer.scale;
    const width = Math.max(2, chunk.width * renderer.scale);
    context.save();
    context.globalAlpha = ageAlpha;
    context.translate(point.x, point.y);
    context.rotate(chunk.angle);
    context.fillStyle = material.dark;
    context.fillRect(-length * 0.5, -width * 0.5, length, width);
    context.fillStyle = chunk.material === 'steel' ? '#d8e7e5' : material.color;
    context.fillRect(-length * 0.5, -width * 0.24, length, width * 0.48);
    if (chunk.material === 'wood') {
      context.strokeStyle = 'rgba(255,221,162,0.72)';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(-length * 0.4, 0);
      context.lineTo(length * 0.4, 0);
      context.stroke();
    }
    if (chunk.material === 'steel') {
      drawCircle(context, -length * 0.42, 0, Math.max(1.3, width * 0.18), '#fff4d2');
      drawCircle(context, length * 0.42, 0, Math.max(1.3, width * 0.18), '#fff4d2');
    }
    context.restore();
  }
}

// Renders all road vehicles with body, cabin, glass, wheel and suspension detail.
export function drawVehicle(context, renderer, vehicle) {
  const point = worldToScreen(renderer, vehicle.x, vehicle.y);
  const scale = renderer.scale;
  const width = vehicle.width * scale;
  const bodyHeight = vehicle.type === 'bus' ? scale * 0.64 : scale * 0.52;
  context.save();
  context.translate(point.x, point.y + Math.sin(vehicle.bob) * 1.3);
  context.rotate(vehicle.slope ?? 0);
  drawVehicleShadow(context, width, scale);
  context.fillStyle = vehicle.color;
  context.beginPath();
  context.roundRect(-width * 0.5, -bodyHeight * 1.2, width, bodyHeight, 5);
  context.fill();
  context.strokeStyle = '#513d34';
  context.lineWidth = 2;
  context.stroke();
  drawVehicleCab(context, vehicle, width, bodyHeight, scale);
  drawWheels(context, vehicle, width, scale);
  drawVehicleTrim(context, vehicle, width, bodyHeight, scale);
  if (vehicle.trailer) drawHayTrailer(context, vehicle, width, scale);
  context.restore();
  if (vehicle.fallen) drawFallenLabel(context, point);
}

// Adds a soft elliptical shadow below the truck chassis.
function drawVehicleShadow(context, width, scale) {
  context.fillStyle = 'rgba(40,44,42,0.22)';
  context.beginPath();
  context.ellipse(0, scale * 0.09, width * 0.57, scale * 0.17, 0, 0, Math.PI * 2);
  context.fill();
}

// Draws bus windows or a truck cab with reflective glass.
function drawVehicleCab(context, vehicle, width, bodyHeight, scale) {
  const cabWidth = vehicle.type === 'bus' ? width * 0.8 : width * 0.43;
  const cabX = vehicle.type === 'bus' ? -width * 0.38 : -width * 0.18;
  const cabY = -bodyHeight * 1.9;
  context.fillStyle = vehicle.cab;
  context.beginPath();
  context.roundRect(cabX, cabY, cabWidth, bodyHeight * 0.76, 4);
  context.fill();
  context.strokeStyle = '#604d3f';
  context.lineWidth = 1.5;
  context.stroke();
  if (vehicle.type === 'bus') {
    for (let index = 0; index < 5; index += 1) {
      drawWindow(context, cabX + 4 + index * (cabWidth - 10) / 5, cabY + 4, Math.max(4, (cabWidth - 18) / 5), bodyHeight * 0.42);
    }
  } else {
    drawWindow(context, cabX + 4, cabY + 4, cabWidth * 0.5, bodyHeight * 0.52);
  }
}

// Paints one pale blue glass pane with a bright diagonal reflection.
function drawWindow(context, x, y, width, height) {
  context.fillStyle = '#75aeb0';
  context.beginPath();
  context.roundRect(x, y, width, height, 2);
  context.fill();
  context.strokeStyle = 'rgba(244,244,212,0.7)';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(x + 2, y + height - 2);
  context.lineTo(x + width * 0.7, y + 2);
  context.stroke();
}

// Draws two black wheels and warm metallic hubs under the chassis.
function drawWheels(context, vehicle, width, scale) {
  const positions = [-vehicle.wheelBase * scale * 0.5, vehicle.wheelBase * scale * 0.5];
  for (const x of positions) {
    const y = -vehicle.wheelRadius * scale * 0.55;
    context.fillStyle = '#342f2c';
    context.beginPath();
    context.arc(x, y, vehicle.wheelRadius * scale, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#e3c58a';
    context.beginPath();
    context.arc(x, y, vehicle.wheelRadius * scale * 0.42, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#80694e';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x - 4, y);
    context.lineTo(x + 4, y);
    context.moveTo(x, y - 4);
    context.lineTo(x, y + 4);
    context.stroke();
  }
}

// Adds bumpers, headlamps and an axle line to the vehicle body.
function drawVehicleTrim(context, vehicle, width, bodyHeight, scale) {
  context.strokeStyle = '#5a4335';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(-width * 0.42, -bodyHeight * 0.1);
  context.lineTo(width * 0.42, -bodyHeight * 0.1);
  context.moveTo(-width * 0.58, -bodyHeight * 0.3);
  context.lineTo(-width * 0.58, -bodyHeight * 0.05);
  context.moveTo(width * 0.58, -bodyHeight * 0.3);
  context.lineTo(width * 0.58, -bodyHeight * 0.05);
  context.stroke();
  drawCircle(context, width * 0.44, -bodyHeight * 0.57, Math.max(2, scale * 0.055), '#fff2b8');
  drawCircle(context, -width * 0.44, -bodyHeight * 0.57, Math.max(2, scale * 0.055), '#db6454');
}

// Adds a small hay trailer with a hitch and bundled cargo.
function drawHayTrailer(context, vehicle, width, scale) {
  const x = -width * 0.5 - scale * 1.2;
  context.strokeStyle = '#5d4536';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(-width * 0.48, -scale * 0.26);
  context.lineTo(x + scale * 0.8, -scale * 0.19);
  context.stroke();
  context.fillStyle = '#a46b42';
  context.fillRect(x, -scale * 0.5, scale * 1.55, scale * 0.38);
  context.fillStyle = '#dfb656';
  for (let bale = 0; bale < 3; bale += 1) {
    context.beginPath();
    context.roundRect(x + bale * scale * 0.48, -scale * 0.94, scale * 0.55, scale * 0.48, 5);
    context.fill();
    context.strokeStyle = 'rgba(117,78,38,0.7)';
    context.lineWidth = 1;
    context.stroke();
  }
  for (const wheelX of [x + scale * 0.25, x + scale * 1.2]) {
    drawCircle(context, wheelX, -scale * 0.12, scale * 0.16, '#342f2c');
    drawCircle(context, wheelX, -scale * 0.12, scale * 0.06, '#e1bf7e');
  }
}

// Labels a vehicle after it has fallen below the bridge deck.
function drawFallenLabel(context, point) {
  drawText(context, 'SPLASH!', point.x, point.y - 34, 12, '#fff4db', '900', 'center');
}

// Draws all vehicles plus dotted motion arrows during a running test.
function drawVehicles(context, scene, renderer) {
  for (const vehicle of scene.vehicles) {
    if (scene.mode === 'challenge' && scene.challengeId === 8 && scene.testTime > 2.2) {
      drawMotionArrow(context, renderer, vehicle);
    }
    drawVehicle(context, renderer, vehicle);
  }
}

// Adds a short dashed arrow just ahead of a moving vehicle.
function drawMotionArrow(context, renderer, vehicle) {
  const point = worldToScreen(renderer, vehicle.x + vehicle.direction * 1.2, vehicle.y - 0.8);
  context.strokeStyle = 'rgba(255,243,206,0.78)';
  context.lineWidth = 2;
  context.setLineDash([3, 4]);
  context.beginPath();
  context.moveTo(point.x - vehicle.direction * 24, point.y);
  context.lineTo(point.x, point.y);
  context.stroke();
  context.setLineDash([]);
  context.beginPath();
  context.moveTo(point.x, point.y);
  context.lineTo(point.x - vehicle.direction * 7, point.y - 5);
  context.lineTo(point.x - vehicle.direction * 7, point.y + 5);
  context.closePath();
  context.fillStyle = '#fff3ce';
  context.fill();
}

// Draws the red iron wrecking ball and chain from its pivot point.
function drawWreckingBall(context, scene, renderer) {
  const ball = scene.ball;
  if (!ball) return;
  const anchor = worldToScreen(renderer, ball.anchorX, ball.anchorY);
  const position = ballPosition(scene);
  const point = worldToScreen(renderer, position.x, position.y);
  context.strokeStyle = '#51453c';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(anchor.x, anchor.y);
  context.lineTo(point.x, point.y);
  context.stroke();
  context.strokeStyle = '#a98c63';
  context.lineWidth = 1;
  for (let link = 1; link < 8; link += 1) {
    const t = link / 8;
    drawCircle(context, anchor.x + (point.x - anchor.x) * t, anchor.y + (point.y - anchor.y) * t, 2, '#d7bd8e');
  }
  const radius = renderer.scale * ball.radius;
  const gradient = context.createRadialGradient(point.x - radius * 0.35, point.y - radius * 0.4, 2, point.x, point.y, radius);
  gradient.addColorStop(0, '#ed9d66');
  gradient.addColorStop(0.48, '#a74b39');
  gradient.addColorStop(1, '#5c3833');
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(point.x, point.y, radius, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = '#f1c47c';
  context.lineWidth = 2;
  context.stroke();
  drawCircle(context, point.x, point.y, radius * 0.24, '#e6b875');
}

// Renders seeded particles with their short-lived material-specific shapes.
function drawParticles(context, scene, renderer) {
  if (!scene.particles) return;
  for (const particle of scene.particles) {
    const point = worldToScreen(renderer, particle.x, particle.y);
    const alpha = Math.max(0, 1 - particle.age / particle.life);
    context.save();
    context.globalAlpha = alpha;
    context.fillStyle = particle.color;
    context.strokeStyle = particle.color;
    if (particle.kind === 'ring') {
      context.lineWidth = 2;
      context.beginPath();
      context.ellipse(point.x, point.y, particle.size * renderer.scale * (1 + particle.age), particle.size * renderer.scale * 0.35, 0, 0, Math.PI * 2);
      context.stroke();
    } else if (particle.kind === 'splinter' || particle.kind === 'debris') {
      context.translate(point.x, point.y);
      context.rotate(particle.angle);
      context.fillRect(-particle.size * renderer.scale, -1.5, particle.size * renderer.scale * 2.5, 3);
    } else {
      context.beginPath();
      context.arc(point.x, point.y, Math.max(1.2, particle.size * renderer.scale), 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }
}

// Draws the valid beam ghost with length and exact cost near the cursor.
function drawGhost(context, state, renderer) {
  const ghost = state.tools.ghost;
  if (!ghost) return;
  const a = worldToScreen(renderer, ghost.start.x, ghost.start.y);
  const b = worldToScreen(renderer, ghost.end.x, ghost.end.y);
  context.save();
  context.globalAlpha = 0.72;
  context.strokeStyle = ghost.valid ? ghost.color : '#e35b52';
  context.lineWidth = 7;
  context.setLineDash([9, 6]);
  context.beginPath();
  context.moveTo(a.x, a.y);
  context.lineTo(b.x, b.y);
  context.stroke();
  context.setLineDash([]);
  context.restore();
  const midpointX = (a.x + b.x) * 0.5;
  const midpointY = (a.y + b.y) * 0.5;
  drawLabel(context, `${ghost.length.toFixed(1)}m  •  ${ghost.cost} CR`, midpointX, midpointY - 20, '#fff4dd', '#574239');
}

// Writes crisp dark-on-light or light-on-dark labels above world objects.
function drawLabel(context, text, x, y, foreground, background) {
  context.font = '800 10px ui-rounded, system-ui, sans-serif';
  const width = context.measureText(text).width + 18;
  context.fillStyle = background;
  context.beginPath();
  context.roundRect(x - width * 0.5, y - 13, width, 22, 8);
  context.fill();
  drawText(context, text, x, y + 2, 10, foreground, '800', 'center');
}

// Labels the scene with compact bank and vehicle route markers.
function drawWorldLabels(context, scene, renderer) {
  const left = worldToScreen(renderer, scene.gapStart, scene.deckY);
  const right = worldToScreen(renderer, scene.gapEnd, scene.deckY);
  drawText(context, 'WEST BANK', left.x + 7, left.y + 28, 8, 'rgba(255,240,208,0.82)', '900');
  drawText(context, 'EAST BANK', right.x - 8, right.y + 28, 8, 'rgba(255,240,208,0.82)', '900', 'right');
  if (scene.mode === 'challenge' && scene.challengeId === 8) {
    drawText(context, '30 SQUARE GRAND CANYON SPAN', 628, 174, 11, '#fff0cd', '900', 'center');
  }
}

// Draws a quiet original studio mark in the lower-left margin.
function drawCredits(context) {
  drawText(context, 'SPANBREAK  /  FIELD ENGINE  •  12 SUBSTEP XPBD', 22, 691, 8, 'rgba(255,242,219,0.68)', '800');
}

// Paints a decorative circular marker for environment artwork.
function drawCircle(context, x, y, radius, color) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}
