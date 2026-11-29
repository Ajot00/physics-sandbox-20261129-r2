// Local save slots retain player structures and renderable slot thumbnails.
import { snapshotTruss } from './truss.js';

const SAVE_KEY = 'spanbreak.saves.v2';
const SAVE_SLOTS = 5;

// Reads all five save slots while tolerating unavailable browser storage.
export function listSlots(storage = safeStorage()) {
  const saved = readAll(storage);
  return Array.from({ length: SAVE_SLOTS }, (_, index) => {
    const entry = saved[index] ?? null;
    return {
      slot: index + 1,
      occupied: Boolean(entry),
      name: entry?.name ?? `EMPTY SLOT ${index + 1}`,
      savedAt: entry?.savedAt ?? null,
      thumbnail: entry?.thumbnail ?? null,
      memberCount: entry?.truss?.members?.length ?? 0,
    };
  });
}

// Saves the current bridge and its thumbnail into a one-based slot.
export function saveBuild(scene, slot, thumbnail = null, storage = safeStorage()) {
  const index = normalizeSlot(slot);
  if (index < 0) return { ok: false, message: 'Choose save slot 1–5.' };
  const entries = readAll(storage);
  entries[index] = {
    name: `${scene.title} BUILD`,
    savedAt: new Date().toISOString(),
    mode: scene.mode,
    seed: scene.seed,
    spent: scene.spent,
    budget: Number.isFinite(scene.budget) ? scene.budget : null,
    truss: snapshotTruss(scene.truss),
    thumbnail,
  };
  writeAll(storage, entries);
  return { ok: true, slot: index + 1, message: `BUILD SAVED TO SLOT ${index + 1}` };
}

// Restores a saved bridge into an existing scene and resets its physics.
export function loadBuild(scene, slot, storage = safeStorage()) {
  const index = normalizeSlot(slot);
  const entry = index < 0 ? null : readAll(storage)[index];
  if (!entry) return { ok: false, message: 'That save slot is empty.' };
  scene.truss.joints = entry.truss.joints.map((joint) => ({ ...joint }));
  scene.truss.members = entry.truss.members.map((member) => ({ ...member }));
  scene.truss.nextJointId = entry.truss.nextJointId;
  scene.truss.nextMemberId = entry.truss.nextMemberId;
  scene.truss.time = 0;
  scene.truss.maxStress = 0;
  scene.truss.peakStress = 0;
  scene.truss.snapped = [];
  scene.spent = entry.spent;
  return { ok: true, scene, message: `SLOT ${index + 1} RESTORED` };
}

// Deletes one occupied slot without touching the other builds.
export function clearSlot(slot, storage = safeStorage()) {
  const index = normalizeSlot(slot);
  if (index < 0) return false;
  const entries = readAll(storage);
  entries[index] = null;
  writeAll(storage, entries);
  return true;
}

// Generates a small encoded thumbnail from the current canvas.
export function captureThumbnail(canvas, maxWidth = 120) {
  try {
    const ratio = maxWidth / canvas.width;
    const preview = document.createElement('canvas');
    preview.width = maxWidth;
    preview.height = Math.round(canvas.height * ratio);
    const context = preview.getContext('2d');
    context.drawImage(canvas, 0, 0, preview.width, preview.height);
    return preview.toDataURL('image/jpeg', 0.6);
  } catch {
    return null;
  }
}

// Converts user facing slot numbers into zero-based indexes.
function normalizeSlot(slot) {
  const value = Number(slot);
  return Number.isInteger(value) && value >= 1 && value <= SAVE_SLOTS ? value - 1 : -1;
}

// Parses saved state with a safe fallback for malformed browser data.
function readAll(storage) {
  if (!storage) return Array(SAVE_SLOTS).fill(null);
  try {
    const parsed = JSON.parse(storage.getItem(SAVE_KEY) ?? '[]');
    return Array.from({ length: SAVE_SLOTS }, (_, index) => parsed[index] ?? null);
  } catch {
    return Array(SAVE_SLOTS).fill(null);
  }
}

// Writes the fixed-length slot array using one stable storage key.
function writeAll(storage, entries) {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

// Gets browser localStorage without allowing privacy settings to crash play.
function safeStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}
