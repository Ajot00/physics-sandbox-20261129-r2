// Canvas HUD layout for modes, materials, challenge goals and test controls.
import { CHALLENGES, totalStars, masterSpanwright, challengeHint } from './challenges.js';
import { historyStatus } from './tools.js';
import { listSlots } from './save.js';
import { demolitionGrade } from './demolition.js';

const COLORS = {
  ink: '#392b29',
  paper: '#f7e9d1',
  muted: '#9b8068',
  gold: '#f2c56c',
  accent: '#db7753',
};

// Builds persistent UI state for HUD notifications and accessible hit targets.
export function buildToolbar() {
  return {
    toast: '',
    toastUntil: 0,
    fps: 60,
    fpsFrames: 0,
    fpsStarted: performance.now(),
    hitTargets: [],
    selectedTab: 'challenge',
    activeSave: 1,
    photoReady: false,
  };
}

// Displays a timed notification without blocking player input.
export function showObjective(ui, message, duration = 2.4) {
  ui.toast = message;
  ui.toastUntil = performance.now() + duration * 1000;
}

// Updates frame rate using a one-second rolling sample.
export function updateFps(ui) {
  ui.fpsFrames += 1;
  const now = performance.now();
  const elapsed = now - ui.fpsStarted;
  if (elapsed >= 750) {
    ui.fps = Math.round(ui.fpsFrames * 1000 / elapsed);
    ui.fpsFrames = 0;
    ui.fpsStarted = now;
  }
}

// Draws the complete HUD and records pointer targets for input.js.
export function renderHud(context, scene, state, ui) {
  ui.hitTargets = [];
  drawTopBar(context, scene, state, ui);
  drawMaterialToolbar(context, scene, state, ui);
  drawSpawnToolbar(context, scene, ui);
  renderChallengePanel(context, scene, state, ui);
  drawBottomBar(context, scene, state, ui);
  drawObjective(context, scene, ui);
  drawToast(context, ui);
}

// Draws free-build vehicle choices as a compact spawn palette.
function drawSpawnToolbar(context, scene, ui) {
  const enabled = scene.mode === 'freebuild';
  const activeType = scene.vehicles[0]?.type ?? 'truck';
  drawPanel(context, 14, 462, 146, 152, 'rgba(250,235,211,0.9)', 16);
  drawText(context, enabled ? 'SPAWN VEHICLE' : 'DRIVER', 28, 486, 10, '#654634', '900');
  const choices = [
    { id: 'truck', label: 'TRUCK', key: 'T' },
    { id: 'bus', label: 'BUS', key: 'B' },
    { id: 'tractor', label: 'TRACTOR', key: 'R' },
    { id: 'convoy', label: '2 TRUCKS', key: '2×' },
  ];
  for (let index = 0; index < choices.length; index += 1) {
    const choice = choices[index];
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = 22 + column * 66;
    const y = 498 + row * 47;
    const selected = enabled && (choice.id === activeType || choice.id === 'convoy' && scene.vehicles.length === 2);
    drawPanel(context, x, y, 62, 39, selected ? '#d7aa74' : 'rgba(255,246,227,0.72)', 8);
    context.save();
    context.globalAlpha = enabled ? 1 : 0.52;
    drawText(context, choice.key, x + 11, y + 15, 8, '#a45e40', '900');
    drawText(context, choice.label, x + 31, y + 26, 8, '#513a2f', '900', 'center');
    context.restore();
    ui.hitTargets.push({ x, y, width: 62, height: 39, action: 'vehicle', value: choice.id, enabled });
  }
  drawText(context, enabled ? 'CHOOSE A TEST LOAD' : 'VEHICLE LOAD', 28, 602, 8, '#927961', '700');
}

// Draws mode tabs and the top line of live structural statistics.
function drawTopBar(context, scene, state, ui) {
  drawPanel(context, 0, 0, 1280, 66, 'rgba(250,235,211,0.9)', 0);
  drawText(context, 'SPANBREAK', 22, 29, 22, '#4a302a', '900');
  drawText(context, 'BUILD IT. DRIVE IT. BREAK IT.', 22, 50, 10, '#856850', '700');
  const tabs = [
    { id: 'challenge', label: 'CHALLENGES' },
    { id: 'freebuild', label: 'FREE BUILD' },
    { id: 'demolition', label: 'DEMOLITION' },
  ];
  let x = 318;
  for (const tab of tabs) {
    const selected = scene.mode === tab.id;
    drawButton(context, x, 14, 118, 36, tab.label, selected, ui);
    ui.hitTargets.push({ x, y: 14, width: 118, height: 36, action: 'mode', value: tab.id });
    x += 126;
  }
  const spent = Number.isFinite(scene.budget) ? `${scene.spent} / ${scene.budget}` : '∞ FREE';
  const peakStress = scene.truss.peakStress ?? scene.truss.maxStress;
  const stress = Math.round(peakStress * 100);
  drawText(context, 'BUDGET', 722, 21, 9, '#95775d', '800');
  drawText(context, spent, 722, 44, 17, '#513c31', '800');
  drawText(context, 'STARS', 852, 21, 9, '#95775d', '800');
  drawText(context, `${totalStars(state.progress)} / 24`, 852, 44, 17, '#513c31', '800');
  drawText(context, `MAX STRESS  ${stress}%`, 949, 21, 10, '#775d49', '800');
  drawStressBar(context, 949, 31, 125, 9, peakStress);
  drawText(context, `${ui.fps} FPS`, 1085, 40, 11, '#775d49', '800');
  if (scene.mode === 'demolition') {
    const grade = demolitionGrade(scene);
    drawText(context, `RUBBLE ${grade.score}`, 1154, 24, 11, '#9f563a', '900');
    drawText(context, grade.rank, 1154, 43, 9, '#775d49', '700');
  } else {
    drawText(context, scene.palette.label, 1154, 24, 10, '#9f563a', '900');
    drawText(context, masterSpanwright(state.progress).badge, 1154, 43, 8, '#775d49', '700');
  }
}

// Draws material swatches, undo, redo and tool instructions on the left.
function drawMaterialToolbar(context, scene, state, ui) {
  drawPanel(context, 14, 86, 146, 366, 'rgba(250,235,211,0.9)', 16);
  drawText(context, 'MATERIALS', 28, 111, 11, '#654634', '900');
  const choices = [
    { id: 'road', key: '1', name: 'Road', price: 4, color: '#baaa8a', icon: 'road' },
    { id: 'wood', key: '2', name: 'Wood', price: 2, color: '#bc7944', icon: 'wood' },
    { id: 'steel', key: '3', name: 'Steel', price: 6, color: '#86acbb', icon: 'steel' },
    { id: 'cable', key: '4', name: 'Cable', price: 3, color: '#d7b855', icon: 'cable' },
  ];
  let y = 127;
  for (const choice of choices) {
    const active = state.tools.selected === choice.id;
    const available = !scene.allowedMaterials || scene.allowedMaterials.includes(choice.id);
    drawMaterialButton(context, 22, y, choice, active, available);
    ui.hitTargets.push({ x: 22, y, width: 130, height: 49, action: 'material', value: choice.id });
    y += 54;
  }
  drawRule(context, 27, 349, 120);
  drawText(context, 'TOOLS', 28, 370, 10, '#654634', '900');
  const history = historyStatus(state.tools);
  drawText(context, '↶ UNDO', 29, 392, 11, history.canUndo ? '#684e3d' : '#b6a18a', '800');
  drawText(context, '↷ REDO', 91, 392, 11, history.canRedo ? '#684e3d' : '#b6a18a', '800');
  ui.hitTargets.push({ x: 24, y: 377, width: 63, height: 29, action: 'undo' });
  ui.hitTargets.push({ x: 87, y: 377, width: 63, height: 29, action: 'redo' });
  drawText(context, 'DRAG JOINTS', 28, 431, 9, '#927961', '700');
  drawText(context, 'E ERASE  •  Z UNDO', 28, 446, 8, '#927961', '700');
}

// Draws the numbered challenge ladder with progress and earned stars.
export function renderChallengePanel(context, scene, state, ui) {
  drawPanel(context, 1091, 85, 176, 440, 'rgba(250,235,211,0.92)', 16);
  drawText(context, 'SPAN LADDER', 1107, 110, 12, '#654634', '900');
  drawText(context, '8 FIELD TESTS', 1107, 127, 9, '#a08268', '800');
  const progress = state.progress;
  let y = 143;
  for (const challenge of CHALLENGES) {
    const record = progress.find((item) => item.id === challenge.id);
    const unlocked = challenge.id <= state.unlocked;
    const selected = scene.mode === 'challenge' && scene.challengeId === challenge.id;
    drawChallengeRow(context, y, challenge, record, unlocked, selected);
    ui.hitTargets.push({ x: 1098, y, width: 160, height: 43, action: 'level', value: challenge.id });
    y += 46;
  }
  drawRule(context, 1107, 521, 143);
  const cleared = progress.filter((item) => item.completed).length;
  drawText(context, `${cleared} / 8 CLEARED`, 1107, 543, 10, '#81634c', '900');
}

// Renders mission rows, lock indicators and 3-star state.
function drawChallengeRow(context, y, challenge, record, unlocked, selected) {
  if (selected) drawPanel(context, 1099, y, 160, 42, 'rgba(224,164,111,0.34)', 8);
  const numberColor = unlocked ? '#a65139' : '#ad9b89';
  drawText(context, String(challenge.id).padStart(2, '0'), 1108, y + 17, 12, numberColor, '900');
  drawText(context, challenge.name, 1135, y + 16, 9, unlocked ? '#503a30' : '#a99b8d', '900');
  const stars = record?.stars ?? 0;
  const starText = `${stars > 0 ? '★'.repeat(stars) : '☆'}${stars > 0 ? '☆'.repeat(3 - stars) : '☆☆'}`;
  drawText(context, unlocked ? starText : 'LOCKED', 1135, y + 32, 9, stars > 0 ? '#c38939' : '#aa947d', '800');
  if (record?.completed) drawCircle(context, 1245, y + 20, 5, '#6caa73');
}

// Draws build, test, pause, step, slow motion and save controls.
function drawBottomBar(context, scene, state, ui) {
  drawPanel(context, 175, 640, 900, 64, 'rgba(250,235,211,0.94)', 18);
  const running = state.running;
  drawButton(context, 190, 651, 148, 42, running ? 'BACK  [SPACE]' : 'TEST  [SPACE]', !running, ui, running ? '#8a5948' : '#5f9c75');
  ui.hitTargets.push({ x: 190, y: 651, width: 148, height: 42, action: running ? 'back' : 'test' });
  drawButton(context, 348, 651, 84, 42, state.paused ? 'PLAY' : 'PAUSE', false, ui);
  ui.hitTargets.push({ x: 348, y: 651, width: 84, height: 42, action: 'pause' });
  drawButton(context, 440, 651, 72, 42, 'STEP', false, ui);
  ui.hitTargets.push({ x: 440, y: 651, width: 72, height: 42, action: 'step' });
  drawText(context, 'SLOW', 532, 667, 9, '#866951', '900');
  drawButton(context, 572, 651, 78, 42, state.slow ? '½ ×' : '1 ×', state.slow, ui);
  ui.hitTargets.push({ x: 572, y: 651, width: 78, height: 42, action: 'slow' });
  drawText(context, 'ZOOM', 670, 667, 9, '#866951', '900');
  drawButton(context, 712, 651, 43, 42, '−', false, ui);
  ui.hitTargets.push({ x: 712, y: 651, width: 43, height: 42, action: 'zoom', value: -1 });
  drawButton(context, 761, 651, 43, 42, '+', false, ui);
  ui.hitTargets.push({ x: 761, y: 651, width: 43, height: 42, action: 'zoom', value: 1 });
  if (scene.mode === 'freebuild') drawSaveControls(context, ui);
  if (scene.mode === 'demolition') drawDemolitionControls(context, ui);
  drawText(context, 'DRAG TO BUILD  •  WHEEL ZOOMS  •  RIGHT-DRAG PANS', 822, 676, 8, '#8d745b', '800');
}

// Adds the five persistent build slots and a photo control in free build.
function drawSaveControls(context, ui) {
  const slots = listSlots();
  drawText(context, 'SAVES', 819, 657, 8, '#896e53', '900');
  for (let index = 0; index < slots.length; index += 1) {
    const x = 856 + index * 33;
    const slot = slots[index];
    drawPanel(context, x, 650, 29, 28, slot.occupied ? '#e1cda7' : '#eadcc2', 6);
    drawText(context, String(slot.slot), x + 10, 669, 11, slot.occupied ? '#5a4837' : '#a28b71', '900');
    ui.hitTargets.push({ x, y: 650, width: 29, height: 29, action: 'save', value: slot.slot });
  }
  drawButton(context, 1030, 651, 46, 42, 'PHOTO', false, ui);
  ui.hitTargets.push({ x: 1030, y: 651, width: 46, height: 42, action: 'photo' });
}

// Adds swing and bomb controls for the demolition scene.
function drawDemolitionControls(context, ui) {
  drawText(context, 'SWING BALL', 834, 665, 10, '#77533e', '900');
  drawText(context, 'B DROP BOMB', 935, 665, 10, '#77533e', '900');
  ui.hitTargets.push({ x: 825, y: 651, width: 92, height: 40, action: 'swing' });
  ui.hitTargets.push({ x: 921, y: 651, width: 99, height: 40, action: 'bomb' });
}

// Draws the challenge objective and one precise contextual teaching hint.
function drawObjective(context, scene, ui) {
  const hint = scene.mode === 'challenge'
    ? challengeHint(scene.challengeId, {
      maxStress: scene.truss.peakStress ?? scene.truss.maxStress,
      budget: scene.budget,
      remaining: scene.budget - scene.spent,
    })
    : scene.tutorial;
  drawPanel(context, 276, 79, 785, 55, 'rgba(64,48,40,0.8)', 14);
  drawText(context, scene.objective.toUpperCase(), 294, 102, 12, '#fff0d8', '900');
  drawText(context, hint, 294, 121, 10, '#f4d4a6', '700');
  if (scene.vehicles.length > 0) {
    const vehicle = scene.vehicles[0];
    const status = vehicle.fallen ? 'VEHICLE DOWN' : vehicle.crossed ? 'SPAN CROSSED' : scene.mode === 'challenge' ? 'ROUTE READY' : 'BUILDING IN PROGRESS';
    drawPill(context, 925, 91, status, vehicle.fallen ? '#df7862' : '#82aa7a');
  }
}

// Shows short action feedback over the lower middle of the play area.
function drawToast(context, ui) {
  if (!ui.toast || performance.now() > ui.toastUntil) return;
  const width = Math.min(520, ui.toast.length * 8 + 48);
  drawPanel(context, 640 - width * 0.5, 583, width, 37, 'rgba(54,42,36,0.88)', 12);
  drawText(context, ui.toast, 640, 607, 12, '#fff0d8', '800', 'center');
}

// Draws one material button with a handcrafted texture swatch.
function drawMaterialButton(context, x, y, choice, active, available = true) {
  drawPanel(context, x, y, 130, 49, active ? 'rgba(227,185,130,0.55)' : 'rgba(255,247,229,0.55)', 9);
  context.save();
  context.globalAlpha = available ? 1 : 0.38;
  drawMaterialIcon(context, x + 9, y + 10, 31, 28, choice.icon, choice.color);
  drawText(context, choice.key, x + 46, y + 16, 9, '#a7794f', '900');
  drawText(context, available ? choice.name.toUpperCase() : 'LOCKED', x + 61, y + 17, 10, '#4f392d', '900');
  drawText(context, `${choice.price} / m`, x + 61, y + 35, 9, '#97785d', '700');
  context.restore();
}

// Adds simple wood, steel, asphalt or cable grain inside a toolbar icon.
function drawMaterialIcon(context, x, y, width, height, type, color) {
  context.save();
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(x, y, width, height, 5);
  context.fill();
  context.strokeStyle = 'rgba(69,50,37,0.4)';
  context.lineWidth = 1;
  if (type === 'steel') {
    context.beginPath();
    context.moveTo(x + 8, y + 4);
    context.lineTo(x + 23, y + 4);
    context.lineTo(x + 23, y + 9);
    context.lineTo(x + 19, y + 9);
    context.lineTo(x + 19, y + 20);
    context.lineTo(x + 23, y + 20);
    context.lineTo(x + 23, y + 24);
    context.lineTo(x + 8, y + 24);
    context.lineTo(x + 8, y + 20);
    context.lineTo(x + 12, y + 20);
    context.lineTo(x + 12, y + 9);
    context.lineTo(x + 8, y + 9);
    context.closePath();
    context.stroke();
    drawCircle(context, x + 5, y + 14, 1.5, '#e8d6b3');
    drawCircle(context, x + 26, y + 14, 1.5, '#e8d6b3');
  } else if (type === 'cable') {
    for (let strand = 0; strand < 3; strand += 1) {
      context.beginPath();
      context.moveTo(x + 4, y + 7 + strand * 7);
      context.bezierCurveTo(x + 12, y + 1 + strand * 7, x + 18, y + 13 + strand * 5, x + 27, y + 5 + strand * 7);
      context.stroke();
    }
  } else {
    for (let grain = 0; grain < 3; grain += 1) {
      context.beginPath();
      context.moveTo(x + 4, y + 7 + grain * 8);
      context.quadraticCurveTo(x + 14, y + 4 + grain * 8, x + 27, y + 8 + grain * 8);
      context.stroke();
    }
    drawCircle(context, x + 6, y + 6, 1.6, '#f1d5a0');
    drawCircle(context, x + 25, y + 22, 1.6, '#f1d5a0');
  }
  context.restore();
}

// Draws a soft rounded UI panel with a subtle border.
export function drawPanel(context, x, y, width, height, fill, radius = 8) {
  context.save();
  context.fillStyle = fill;
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  context.fill();
  context.strokeStyle = 'rgba(86,57,39,0.12)';
  context.lineWidth = 1;
  context.stroke();
  context.restore();
}

// Draws a readable capsule button with selected and accent states.
function drawButton(context, x, y, width, height, label, active, ui, accent = null) {
  const fill = accent && active ? accent : active ? '#dcab71' : 'rgba(255,246,227,0.78)';
  drawPanel(context, x, y, width, height, fill, 11);
  drawText(context, label, x + width * 0.5, y + height * 0.58, 10, active ? '#fff7e7' : '#624b39', '900', 'center');
}

// Draws a colored rounded pill used for vehicle and mission status.
function drawPill(context, x, y, label, color) {
  const width = label.length * 6.2 + 18;
  drawPanel(context, x, y, width, 22, color, 10);
  drawText(context, label, x + width * 0.5, y + 15, 8, '#fff7e7', '900', 'center');
}

// Draws a horizontal separator line in the left toolbar.
function drawRule(context, x, y, width) {
  context.save();
  context.strokeStyle = 'rgba(103,72,48,0.2)';
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(x + width, y);
  context.stroke();
  context.restore();
}

// Draws a small stress bar with a green to amber to red scale.
function drawStressBar(context, x, y, width, height, ratio) {
  const amount = Math.max(0, Math.min(1, ratio));
  drawPanel(context, x, y, width, height, 'rgba(84,67,55,0.18)', 5);
  if (amount <= 0) return;
  const gradient = context.createLinearGradient(x, y, x + width, y);
  gradient.addColorStop(0, '#69bb83');
  gradient.addColorStop(0.65, '#e5bd4e');
  gradient.addColorStop(1, '#ee5a59');
  context.fillStyle = gradient;
  context.beginPath();
  context.roundRect(x, y, width * amount, height, 5);
  context.fill();
}

// Draws a crisp circle icon or completion pip.
function drawCircle(context, x, y, radius, color) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

// Draws interface copy with a consistent robust system font stack.
export function drawText(context, text, x, y, size, color, weight = '600', align = 'left') {
  context.save();
  context.fillStyle = color;
  context.font = `${weight} ${size}px ui-rounded, system-ui, sans-serif`;
  context.textAlign = align;
  context.textBaseline = 'alphabetic';
  context.fillText(text, x, y);
  context.restore();
}

// Returns level ladder hit regions for external keyboard navigation.
export function ladderLabels() {
  return CHALLENGES.map((challenge) => `${challenge.id}. ${challenge.name}`);
}
