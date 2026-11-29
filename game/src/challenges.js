// Eight authored goals define the progression from a creek to a canyon.

// Challenge data drives the ladder, level loader, rewards and objectives.
export const CHALLENGES = [
  { id: 1, name: 'FIRST SPAN', gap: 6, vehicle: 'truck', budget: 110, materials: ['wood', 'road'], scene: 'creek', objective: 'Bridge six squares with wood and roll the truck across.' },
  { id: 2, name: 'RIVER CROSSING', gap: 10, vehicle: 'truck', budget: 320, materials: ['wood', 'steel', 'road'], scene: 'river', objective: 'Use steel where the long river asks for strength.' },
  { id: 3, name: 'THE BUS', gap: 12, vehicle: 'bus', budget: 350, materials: ['wood', 'steel', 'road'], scene: 'harbour', objective: 'A heavy bus needs a triangulated deck under budget.' },
  { id: 4, name: 'HANGING GARDEN', gap: 14, vehicle: 'truck', budget: 440, materials: ['wood', 'steel', 'road', 'cable'], scene: 'garden', objective: 'Raise two towers and hang the deck from cable.' },
  { id: 5, name: 'BOAT CHANNEL', gap: 16, vehicle: 'truck', budget: 500, materials: ['wood', 'steel', 'road', 'cable'], scene: 'channel', objective: 'Keep every support above the marked boat channel.' },
  { id: 6, name: 'QUAKE TEST', gap: 18, vehicle: 'bus', budget: 800, materials: ['wood', 'steel', 'road', 'cable'], scene: 'quake', objective: 'Cross the span, then survive a magnitude 4 shake.' },
  { id: 7, name: 'TWO TRUCKS', gap: 20, vehicle: 'truck', budget: 590, materials: ['wood', 'steel', 'road', 'cable'], scene: 'meadow', objective: 'Pass two trucks travelling in opposite directions.' },
  { id: 8, name: 'GRAND CANYON', gap: 30, vehicle: 'tractor', budget: 650, materials: ['wood', 'steel', 'road', 'cable'], scene: 'canyon', objective: 'Take the tractor and hay trailer through the sunset storm.' },
];

// Returns a challenge by its visible one-based number.
export function challengeById(id) {
  return CHALLENGES.find((challenge) => challenge.id === id) ?? CHALLENGES[0];
}

// Creates a fresh progress record for all eight missions.
export function createProgress() {
  return CHALLENGES.map((challenge) => ({
    id: challenge.id,
    stars: 0,
    attempts: 0,
    completed: false,
    bestStress: 0,
    reward: challenge.id * 100,
  }));
}

// Evaluates crossing, budget and low stress as three separate stars.
export function checkChallenge(challenge, result) {
  const crossed = Boolean(result.crossed);
  const withinBudget = result.spent <= challenge.budget;
  const lowStress = result.maxStress < 0.7;
  const quakeSurvived = challenge.id !== 6 || Boolean(result.quakeSurvived);
  const twoPassed = challenge.id !== 7 || Boolean(result.twoPassed);
  const stars = crossed && quakeSurvived && twoPassed
    ? 1 + Number(withinBudget) + Number(lowStress)
    : 0;
  return {
    stars,
    crossed,
    withinBudget,
    lowStress,
    complete: crossed && quakeSurvived && twoPassed,
    message: crossed
      ? `${stars} STAR${stars === 1 ? '' : 'S'}  •  MAX STRESS ${Math.round(result.maxStress * 100)}%`
      : result.fallen ? 'SPAN FAILED  •  REBUILD AND TRY AGAIN' : 'TEST IN PROGRESS',
  };
}

// Awards only a new personal best and opens the next numbered challenge.
export function awardStars(progress, challengeId, result) {
  const entry = progress.find((item) => item.id === challengeId);
  if (!entry) return { progress, gained: 0, unlocked: 1 };
  entry.attempts += 1;
  const challenge = challengeById(challengeId);
  const score = checkChallenge(challenge, result);
  const previous = entry.stars;
  entry.stars = Math.max(entry.stars, score.stars);
  entry.bestStress = entry.bestStress === 0
    ? result.maxStress
    : Math.min(entry.bestStress, result.maxStress);
  entry.completed = entry.completed || score.complete;
  const unlocked = Math.min(8, Math.max(1, ...progress.filter((item) => item.completed).map((item) => item.id + 1)));
  return { progress, gained: entry.stars - previous, unlocked, score };
}

// Returns the total visible star count for the top bar.
export function totalStars(progress) {
  return progress.reduce((total, item) => total + item.stars, 0);
}

// Produces the all-missions reward status and completion badge.
export function masterSpanwright(progress) {
  const complete = progress.length === 8 && progress.every((item) => item.completed);
  return {
    complete,
    badge: complete ? 'MASTER SPANWRIGHT' : 'SPANWRIGHT IN TRAINING',
    goldPalette: complete,
    reward: complete ? 'GOLD PALETTE UNLOCKED' : `${progress.filter((item) => item.completed).length}/8 SPANS CLEARED`,
  };
}

// Returns one actionable construction hint from the active mission's rule.
export function challengeHint(id, state = {}) {
  const challenge = challengeById(id);
  if (state.maxStress >= 0.8) return 'RED MEMBERS ARE AT CAPACITY  •  SHORTEN OR TRIANGULATE THE SPAN';
  if (state.maxStress >= 0.5) return 'AMBER MEMBERS ARE LOADED  •  ADD A BRACE BEFORE TEST';
  if (Number.isFinite(state.budget) && state.remaining < state.budget * 0.1) return 'BUDGET IS TIGHT  •  USE SHORT TIMBER DIAGONALS';
  const hints = {
    1: 'WOOD TRIANGLES SHARE THE LOAD  •  KEEP THE DECK CONTINUOUS',
    2: 'STEEL STAYS STIFF OVER LONG SPANS  •  CHECK THE END ANCHORS',
    3: 'BUS AXLES ADD WEIGHT  •  TRIANGULATE THE DECK UNDER ITS WHEELS',
    4: 'TOWER JOINTS NEED A LOAD PATH TO BOTH BANKS',
    5: 'THE DASHED GOLD LINE IS THE BOAT CLEARANCE ENVELOPE',
    6: 'WAIT FOR THE QUAKE TO PASS BEFORE CLAIMING A CLEAR',
    7: 'TWO VEHICLES SHARE THE DECK  •  WATCH THE MEETING POINT',
    8: 'GUSTS ARRIVE AFTER THE TRACTOR REACHES THE CANYON',
  };
  return hints[challenge.id] ?? challenge.objective;
}

// Calculates the three independent star tests for a challenge attempt.
export function starBreakdown(challenge, result) {
  const crossed = Boolean(result.crossed);
  const underBudget = result.spent <= challenge.budget;
  const lowStress = result.maxStress < 0.7;
  return [
    { id: 'cross', label: 'CROSS', earned: crossed, value: crossed ? 1 : 0 },
    { id: 'budget', label: 'UNDER BUDGET', earned: crossed && underBudget, value: crossed && underBudget ? 1 : 0 },
    { id: 'stress', label: 'STRESS UNDER 70%', earned: crossed && lowStress, value: crossed && lowStress ? 1 : 0 },
  ];
}

// Returns a compact view model for the challenge ladder's live progress row.
export function challengeProgress(challenge, record, unlocked) {
  const stars = Math.max(0, Math.min(3, record?.stars ?? 0));
  return {
    id: challenge.id,
    title: challenge.name,
    unlocked,
    completed: Boolean(record?.completed),
    attempts: record?.attempts ?? 0,
    stars,
    starText: `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`,
    reward: record?.reward ?? challenge.id * 100,
    bestStress: record?.bestStress ?? 0,
    progress: record?.completed ? 1 : record?.attempts ? 0.35 : 0,
  };
}

// Computes the next numbered course a player can unlock from completion data.
export function nextChallengeId(progress) {
  const completed = new Set(progress.filter((entry) => entry.completed).map((entry) => entry.id));
  for (const challenge of CHALLENGES) {
    if (!completed.has(challenge.id)) return challenge.id;
  }
  return CHALLENGES.length;
}

// Returns rewards and stars earned by an attempt without mutating the profile.
export function challengeReward(challenge, result, previousStars = 0) {
  const breakdown = starBreakdown(challenge, result);
  const stars = breakdown.reduce((total, item) => total + item.value, 0);
  const gained = Math.max(0, stars - previousStars);
  return {
    stars,
    gained,
    credits: gained * 100,
    badge: stars === 3 ? `${challenge.name}  •  PERFECT SPAN` : stars > 0 ? `${challenge.name}  •  CLEARED` : 'TRY AGAIN',
    breakdown,
  };
}

// Describes a failure with the strongest reason the player can fix.
export function explainAttempt(challenge, result) {
  if (result.fallen) return `${challenge.name}: VEHICLE FELL  •  REINFORCE THE ROAD AND SUPPORTS`;
  if (!result.crossed) return `${challenge.name}: TEST STILL RUNNING`;
  if (result.spent > challenge.budget) return `${challenge.name}: CROSSED, BUT OVER BUDGET`;
  if (result.maxStress >= 0.7) return `${challenge.name}: CROSSED, BUT PEAK STRESS WAS TOO HIGH`;
  return `${challenge.name}: ALL THREE STAR CONDITIONS MET`;
}
