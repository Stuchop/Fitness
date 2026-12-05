/**
 * Built-in exercise library: the only exercises the planner may use.
 *
 * - `equipmentCategories` empty = bodyweight; otherwise the person must own an
 *   item in one of these categories (their own custom items count by category).
 * - `contraindicatedAreas` are left out for anyone with an injury there.
 * - `cue` is short, fixed coaching text shown on the plan (≤ 200 characters).
 *
 * Review the contraindications with a qualified professional if you extend this.
 */
import type { BodyArea, EquipmentCategory, FitnessLevel, LibraryExercise } from './safety-rules';

export type MovementPattern = 'SQUAT' | 'HINGE' | 'LUNGE' | 'PUSH' | 'PULL' | 'CARRY' | 'CORE' | 'CARDIO' | 'MOBILITY';
export type Role = 'warmup' | 'main' | 'mobility' | 'cooldown';
export type Mode = 'reps' | 'time';

export type LibraryEntry = LibraryExercise & {
  name: string;
  movementPattern: MovementPattern;
  roles: Role[];
  mode: Mode;
  cue: string;
};

type Def = {
  slug: string;
  name: string;
  pattern: MovementPattern;
  roles: Role[];
  mode: Mode;
  kit?: EquipmentCategory[];
  avoid?: BodyArea[];
  level?: FitnessLevel;
  cue: string;
};

const DEFS: Def[] = [
  // ── Warm-up ────────────────────────────────────────────────
  { slug: 'marching-in-place', name: 'Marching in place', pattern: 'CARDIO', roles: ['warmup'], mode: 'time', cue: 'Lift your knees to a comfortable height and swing your arms. Start slow and build up.' },
  { slug: 'shoulder-rolls', name: 'Shoulder rolls', pattern: 'MOBILITY', roles: ['warmup'], mode: 'time', cue: 'Roll your shoulders slowly backwards, then forwards. Keep your neck relaxed.' },
  { slug: 'arm-circles', name: 'Arm circles', pattern: 'MOBILITY', roles: ['warmup'], mode: 'time', avoid: ['SHOULDER'], cue: 'Start with small circles and make them bigger. Change direction halfway.' },
  { slug: 'hip-circles', name: 'Hip circles', pattern: 'MOBILITY', roles: ['warmup'], mode: 'time', avoid: ['HIP'], cue: 'Hands on hips, feet apart. Draw slow circles with your hips, both directions.' },
  { slug: 'torso-turns', name: 'Standing torso turns', pattern: 'MOBILITY', roles: ['warmup'], mode: 'time', avoid: ['LOWER_BACK'], cue: 'Turn gently from side to side, letting your arms swing loosely. No forcing.' },
  { slug: 'leg-swings', name: 'Leg swings', pattern: 'MOBILITY', roles: ['warmup'], mode: 'time', avoid: ['HIP', 'KNEE'], cue: 'Hold a wall for balance and swing one leg forwards and back. Swap legs halfway.' },
  { slug: 'ankle-circles', name: 'Ankle circles', pattern: 'MOBILITY', roles: ['warmup'], mode: 'time', avoid: ['ANKLE'], cue: 'Lift one foot and circle the ankle slowly each way. Swap feet halfway.' },
  { slug: 'step-touch', name: 'Side step-touch', pattern: 'CARDIO', roles: ['warmup', 'main'], mode: 'time', cue: 'Step side to side, bringing your feet together each time. Add arm swings when warm.' },

  // ── Cool-down and stretches ────────────────────────────────
  { slug: 'standing-hamstring-stretch', name: 'Standing hamstring stretch', pattern: 'MOBILITY', roles: ['cooldown'], mode: 'time', cue: 'Heel forward, toes up, hinge gently from the hips until you feel a stretch. Swap legs halfway.' },
  { slug: 'standing-quad-stretch', name: 'Standing quad stretch', pattern: 'MOBILITY', roles: ['cooldown'], mode: 'time', avoid: ['KNEE'], cue: 'Hold a wall, bring one heel towards your bottom and keep knees together. Swap legs halfway.' },
  { slug: 'calf-stretch', name: 'Wall calf stretch', pattern: 'MOBILITY', roles: ['cooldown'], mode: 'time', avoid: ['ANKLE'], cue: 'Hands on a wall, one foot back with the heel down. Lean in gently. Swap legs halfway.' },
  { slug: 'chest-doorway-stretch', name: 'Doorway chest stretch', pattern: 'MOBILITY', roles: ['cooldown'], mode: 'time', avoid: ['SHOULDER'], cue: 'Forearm on a door frame at shoulder height, step through gently. Swap sides halfway.' },
  { slug: 'childs-pose', name: "Child's pose", pattern: 'MOBILITY', roles: ['cooldown', 'mobility'], mode: 'time', avoid: ['KNEE'], cue: 'Kneel, sit back towards your heels and reach your arms forward. Breathe slowly.' },
  { slug: 'seated-figure-four', name: 'Seated figure-four stretch', pattern: 'MOBILITY', roles: ['cooldown', 'mobility'], mode: 'time', avoid: ['HIP'], cue: 'Sit tall on a chair, rest one ankle on the other knee and lean forward a little. Swap halfway.' },
  { slug: 'upper-back-stretch', name: 'Upper-back stretch', pattern: 'MOBILITY', roles: ['cooldown'], mode: 'time', cue: 'Clasp your hands in front, round your upper back and push your hands away. Breathe out.' },
  { slug: 'slow-breathing', name: 'Slow breathing', pattern: 'MOBILITY', roles: ['cooldown'], mode: 'time', cue: 'Sit or lie comfortably. Breathe in for four counts and out for six.' },

  // ── Mobility (main part of mobility sessions) ──────────────
  { slug: 'cat-cow', name: 'Cat-cow', pattern: 'MOBILITY', roles: ['mobility', 'warmup'], mode: 'time', avoid: ['WRIST', 'KNEE'], cue: 'On hands and knees, slowly arch then round your back with your breath.' },
  { slug: 'thoracic-rotations', name: 'Open-book rotations', pattern: 'MOBILITY', roles: ['mobility'], mode: 'time', avoid: ['UPPER_BACK'], cue: 'Lie on your side, knees bent, and open your top arm across to the other side. Swap sides halfway.' },
  { slug: 'wall-angels', name: 'Wall angels', pattern: 'MOBILITY', roles: ['mobility'], mode: 'time', avoid: ['SHOULDER'], cue: 'Back against a wall, slide your arms up and down slowly, keeping them close to the wall.' },
  { slug: 'hip-flexor-stretch', name: 'Kneeling hip-flexor stretch', pattern: 'MOBILITY', roles: ['mobility', 'cooldown'], mode: 'time', avoid: ['KNEE', 'HIP'], cue: 'Half-kneel on a cushion, squeeze the back glute and shift forward gently. Swap sides halfway.' },
  { slug: 'ankle-rocks', name: 'Ankle rocks', pattern: 'MOBILITY', roles: ['mobility'], mode: 'time', avoid: ['ANKLE'], cue: 'Half-kneel facing a wall and rock your front knee towards it, heel down. Swap sides halfway.' },
  { slug: 'neck-mobility', name: 'Gentle neck turns', pattern: 'MOBILITY', roles: ['mobility'], mode: 'time', avoid: ['NECK'], cue: 'Slowly turn to look over each shoulder, then tip each ear to the shoulder. Stay pain-free.' },
  { slug: 'worlds-greatest-stretch', name: 'Lunge with reach', pattern: 'MOBILITY', roles: ['mobility'], mode: 'time', avoid: ['HIP', 'KNEE'], level: 'INTERMEDIATE', cue: 'Step into a long lunge, hand down inside the front foot, then reach the other arm up. Swap sides.' },
  { slug: 'supine-twist', name: 'Lying knee twist', pattern: 'MOBILITY', roles: ['mobility', 'cooldown'], mode: 'time', avoid: ['LOWER_BACK'], cue: 'Lie on your back, knees bent, and let them fall gently to one side, then the other.' },

  // ── Squat ──────────────────────────────────────────────────
  { slug: 'sit-to-stand', name: 'Sit to stand', pattern: 'SQUAT', roles: ['main'], mode: 'reps', avoid: ['KNEE'], cue: 'From a sturdy chair, stand up without using your hands, then sit back down slowly.' },
  { slug: 'bodyweight-squat', name: 'Bodyweight squat', pattern: 'SQUAT', roles: ['main'], mode: 'reps', avoid: ['KNEE'], cue: 'Feet shoulder-width, sit back and down, chest up, heels flat. Stand tall at the top.' },
  { slug: 'wall-sit', name: 'Wall sit', pattern: 'SQUAT', roles: ['main'], mode: 'time', avoid: ['KNEE'], level: 'INTERMEDIATE', cue: 'Back against a wall, slide down until your knees are bent, and hold. Keep breathing.' },
  { slug: 'goblet-squat', name: 'Goblet squat', pattern: 'SQUAT', roles: ['main'], mode: 'reps', kit: ['FREE_WEIGHTS'], avoid: ['KNEE', 'LOWER_BACK'], cue: 'Hold the weight at your chest, elbows down, and squat between your knees. Drive up through your heels.' },
  { slug: 'band-squat', name: 'Band squat', pattern: 'SQUAT', roles: ['main'], mode: 'reps', kit: ['BANDS'], avoid: ['KNEE'], cue: 'Stand on the band with the handles at your shoulders and squat, keeping tension throughout.' },
  { slug: 'leg-press', name: 'Leg press', pattern: 'SQUAT', roles: ['main'], mode: 'reps', kit: ['MACHINE'], avoid: ['KNEE', 'LOWER_BACK'], cue: 'Feet flat on the platform, lower until your knees are bent, then press without locking out.' },

  // ── Hinge ──────────────────────────────────────────────────
  { slug: 'glute-bridge', name: 'Glute bridge', pattern: 'HINGE', roles: ['main'], mode: 'reps', cue: 'Lie on your back, knees bent, and lift your hips until your body is in a line. Squeeze, then lower.' },
  { slug: 'single-leg-glute-bridge', name: 'Single-leg glute bridge', pattern: 'HINGE', roles: ['main'], mode: 'reps', avoid: ['HIP'], level: 'INTERMEDIATE', cue: 'As a glute bridge, with one foot lifted. Keep your hips level. Swap legs each set.' },
  { slug: 'hip-hinge-drill', name: 'Hip hinge drill', pattern: 'HINGE', roles: ['main'], mode: 'reps', avoid: ['LOWER_BACK'], cue: 'Hands on hips, soft knees, push your hips back with a flat back, then stand tall.' },
  { slug: 'dumbbell-romanian-deadlift', name: 'Romanian deadlift', pattern: 'HINGE', roles: ['main'], mode: 'reps', kit: ['FREE_WEIGHTS'], avoid: ['LOWER_BACK'], cue: 'Weights in front of your thighs, soft knees, push your hips back until you feel your hamstrings, then stand.' },
  { slug: 'kettlebell-swing', name: 'Kettlebell swing', pattern: 'HINGE', roles: ['main'], mode: 'reps', kit: ['FREE_WEIGHTS'], avoid: ['LOWER_BACK', 'SHOULDER'], level: 'INTERMEDIATE', cue: 'Hike the weight back between your legs, then snap your hips forward to float it to chest height.' },
  { slug: 'band-good-morning', name: 'Band good morning', pattern: 'HINGE', roles: ['main'], mode: 'reps', kit: ['BANDS'], avoid: ['LOWER_BACK'], cue: 'Stand on the band, loop it behind your neck, hinge forward with a flat back and stand up.' },

  // ── Lunge ──────────────────────────────────────────────────
  { slug: 'reverse-lunge', name: 'Reverse lunge', pattern: 'LUNGE', roles: ['main'], mode: 'reps', avoid: ['KNEE', 'ANKLE'], cue: 'Step back and lower until both knees are bent, then push through the front foot to stand. Alternate legs.' },
  { slug: 'step-up', name: 'Step-up', pattern: 'LUNGE', roles: ['main'], mode: 'reps', kit: ['BODYWEIGHT_AID'], avoid: ['KNEE', 'ANKLE'], cue: 'Step onto a sturdy step or bench with your whole foot and stand tall. Step down with control.' },
  { slug: 'split-squat', name: 'Split squat', pattern: 'LUNGE', roles: ['main'], mode: 'reps', avoid: ['KNEE'], level: 'INTERMEDIATE', cue: 'Stand in a long stride and lower your back knee towards the floor. Swap legs each set.' },
  { slug: 'dumbbell-reverse-lunge', name: 'Weighted reverse lunge', pattern: 'LUNGE', roles: ['main'], mode: 'reps', kit: ['FREE_WEIGHTS'], avoid: ['KNEE', 'ANKLE'], level: 'INTERMEDIATE', cue: 'As a reverse lunge, holding the weights by your sides. Stay tall.' },

  // ── Push ───────────────────────────────────────────────────
  { slug: 'wall-push-up', name: 'Wall push-up', pattern: 'PUSH', roles: ['main'], mode: 'reps', avoid: ['WRIST', 'SHOULDER'], cue: 'Hands on a wall at chest height, body straight, bend your elbows to bring your chest in, then push away.' },
  { slug: 'incline-push-up', name: 'Incline push-up', pattern: 'PUSH', roles: ['main'], mode: 'reps', avoid: ['WRIST', 'SHOULDER'], cue: 'Hands on a sturdy counter or table, body straight, lower your chest and push back up.' },
  { slug: 'push-up', name: 'Push-up', pattern: 'PUSH', roles: ['main'], mode: 'reps', avoid: ['WRIST', 'SHOULDER'], level: 'INTERMEDIATE', cue: 'Hands under shoulders, body in a straight line, lower your chest towards the floor and push up.' },
  { slug: 'dumbbell-floor-press', name: 'Floor press', pattern: 'PUSH', roles: ['main'], mode: 'reps', kit: ['FREE_WEIGHTS'], avoid: ['SHOULDER', 'ELBOW'], cue: 'Lie on your back, weights above your chest, lower until your elbows touch the floor, then press up.' },
  { slug: 'dumbbell-shoulder-press', name: 'Seated shoulder press', pattern: 'PUSH', roles: ['main'], mode: 'reps', kit: ['FREE_WEIGHTS'], avoid: ['SHOULDER', 'NECK'], level: 'INTERMEDIATE', cue: 'Sit tall, weights at shoulder height, press overhead without arching your back, then lower slowly.' },
  { slug: 'band-chest-press', name: 'Band chest press', pattern: 'PUSH', roles: ['main'], mode: 'reps', kit: ['BANDS'], avoid: ['SHOULDER'], cue: 'Band behind your back, handles at your chest, press forward until your arms are straight.' },
  { slug: 'cable-chest-press', name: 'Cable chest press', pattern: 'PUSH', roles: ['main'], mode: 'reps', kit: ['MACHINE'], avoid: ['SHOULDER'], cue: 'Handles at chest height, step forward and press out, then return slowly.' },

  // ── Pull ───────────────────────────────────────────────────
  { slug: 'prone-y-raise', name: 'Lying Y raise', pattern: 'PULL', roles: ['main'], mode: 'reps', avoid: ['SHOULDER'], cue: 'Lie face down, arms overhead in a Y, thumbs up. Lift your arms a little, squeeze your shoulder blades, lower.' },
  { slug: 'reverse-snow-angel', name: 'Reverse snow angel', pattern: 'PULL', roles: ['main'], mode: 'reps', avoid: ['SHOULDER', 'LOWER_BACK'], cue: 'Lie face down, arms by your sides, and sweep them slowly overhead and back, just off the floor.' },
  { slug: 'one-arm-dumbbell-row', name: 'One-arm row', pattern: 'PULL', roles: ['main'], mode: 'reps', kit: ['FREE_WEIGHTS'], avoid: ['LOWER_BACK'], cue: 'One hand on a bench or chair, pull the weight towards your hip, then lower. Swap arms each set.' },
  { slug: 'band-row', name: 'Band row', pattern: 'PULL', roles: ['main'], mode: 'reps', kit: ['BANDS', 'MACHINE'], cue: 'Anchor the band at chest height, pull the handles to your ribs, squeeze your shoulder blades, return slowly.' },
  { slug: 'band-pull-apart', name: 'Band pull-apart', pattern: 'PULL', roles: ['main'], mode: 'reps', kit: ['BANDS'], avoid: ['SHOULDER'], cue: 'Hold the band at chest height and pull it apart until it touches your chest. Return slowly.' },
  { slug: 'assisted-pull-up', name: 'Band-assisted pull-up', pattern: 'PULL', roles: ['main'], mode: 'reps', kit: ['BODYWEIGHT_AID'], avoid: ['SHOULDER', 'ELBOW'], level: 'INTERMEDIATE', cue: 'From a hang, pull your chest towards the bar, then lower all the way with control.' },

  // ── Carry ──────────────────────────────────────────────────
  { slug: 'farmer-carry', name: "Farmer's carry", pattern: 'CARRY', roles: ['main'], mode: 'time', kit: ['FREE_WEIGHTS'], avoid: ['WRIST', 'LOWER_BACK'], cue: 'Hold a weight in each hand and walk tall with short, steady steps.' },
  { slug: 'suitcase-carry', name: 'Suitcase carry', pattern: 'CARRY', roles: ['main'], mode: 'time', kit: ['FREE_WEIGHTS'], avoid: ['WRIST', 'LOWER_BACK'], level: 'INTERMEDIATE', cue: "Hold one weight at your side and walk without leaning. Swap hands halfway." },

  // ── Core ───────────────────────────────────────────────────
  { slug: 'dead-bug', name: 'Dead bug', pattern: 'CORE', roles: ['main'], mode: 'reps', cue: 'On your back, arms up, knees bent. Lower the opposite arm and leg slowly, keeping your back flat.' },
  { slug: 'bird-dog', name: 'Bird dog', pattern: 'CORE', roles: ['main'], mode: 'reps', avoid: ['WRIST', 'KNEE'], cue: 'On hands and knees, reach the opposite arm and leg out long, pause, return. Alternate sides.' },
  { slug: 'forearm-plank', name: 'Forearm plank', pattern: 'CORE', roles: ['main'], mode: 'time', avoid: ['SHOULDER', 'LOWER_BACK'], cue: 'Forearms down, body straight from head to heels. Drop to your knees if you need to.' },
  { slug: 'side-plank', name: 'Side plank', pattern: 'CORE', roles: ['main'], mode: 'time', avoid: ['SHOULDER'], level: 'INTERMEDIATE', cue: 'On one forearm, lift your hips into a straight line. Swap sides halfway.' },
  { slug: 'pallof-press', name: 'Pallof press', pattern: 'CORE', roles: ['main'], mode: 'reps', kit: ['BANDS', 'MACHINE'], cue: 'Band anchored to your side at chest height, press your hands straight out without letting it twist you.' },

  // ── Cardio ─────────────────────────────────────────────────
  { slug: 'brisk-walk', name: 'Brisk walk', pattern: 'CARDIO', roles: ['main'], mode: 'time', cue: 'Walk at a pace where you can talk but not sing. Outdoors or around the house both count.' },
  { slug: 'shadow-boxing', name: 'Shadow boxing', pattern: 'CARDIO', roles: ['main'], mode: 'time', avoid: ['SHOULDER'], cue: 'Light on your feet, throw relaxed punches at an easy pace. Keep your elbows soft.' },
  { slug: 'stair-climb', name: 'Stair climbing', pattern: 'CARDIO', roles: ['main'], mode: 'time', avoid: ['KNEE', 'ANKLE'], cue: 'Walk up and down a flight of stairs steadily, holding the rail.' },
  { slug: 'jog', name: 'Easy jog', pattern: 'CARDIO', roles: ['main'], mode: 'time', avoid: ['KNEE', 'ANKLE', 'HIP'], level: 'INTERMEDIATE', cue: 'Jog at a relaxed, conversational pace. Walk for a minute whenever you need to.' },
  { slug: 'jumping-jacks', name: 'Jumping jacks', pattern: 'CARDIO', roles: ['main'], mode: 'time', avoid: ['KNEE', 'ANKLE'], level: 'INTERMEDIATE', cue: 'Jump your feet out as your arms go up, then back in. Step instead of jumping to make it gentler.' },
  { slug: 'cardio-machine-steady', name: 'Steady session on your machine', pattern: 'CARDIO', roles: ['main'], mode: 'time', kit: ['CARDIO'], cue: 'A steady, comfortable pace where you can still talk in short sentences.' },
  { slug: 'cardio-machine-intervals', name: 'Intervals on your machine', pattern: 'CARDIO', roles: ['main'], mode: 'time', kit: ['CARDIO'], avoid: ['KNEE', 'ANKLE'], level: 'INTERMEDIATE', cue: 'Each set is a harder effort; the rest is an easy pace on the machine, not stopping.' },
];

export const EXERCISES: LibraryEntry[] = DEFS.map((d) => ({
  slug: d.slug,
  name: d.name,
  movementPattern: d.pattern,
  roles: d.roles,
  mode: d.mode,
  equipmentCategories: d.kit ?? [],
  contraindicatedAreas: d.avoid ?? [],
  minFitnessLevel: d.level ?? 'BEGINNER',
  cue: d.cue,
}));

const BY_SLUG = new Map(EXERCISES.map((e) => [e.slug, e]));

export function exerciseBySlug(slug: string): LibraryEntry | undefined {
  return BY_SLUG.get(slug);
}
