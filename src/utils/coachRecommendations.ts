// Coach Exercise Recommendations

import { Exercise, EXERCISE_LIBRARY } from "./exerciseLibrary";

// Recommendation categories and training phases.
export type CoachCategory = "Primary Lift" | "Secondary Lifts" | "Accessory Work";
export type TrainingPhase = "foundation" | "strength" | "intensification" | "taper";

export type CoachRecommendation = {
    exercise: Exercise;
    category: CoachCategory;
    sets: number;
    reps: number;
    weight: null;
};

type ExerciseRole = "secondary" | "accessory";

// Categorize the exercises without changing their existing IDs.
// Exercises not listed here will stay available for manual selection.
const EXERCISE_ROLES: Record<string, ExerciseRole> = {
    "incline-barbell-bench-press": "secondary",
    "dumbbell-bench-press": "secondary",
    "incline-dumbbell-press": "secondary",
    "chest-fly": "accessory",
    "cable-chest-fly": "accessory",
    "push-up": "accessory",
    "pull-up": "secondary",
    "lat-pulldown": "secondary",
    "barbell-row": "secondary",
    "dumbbell-row": "secondary",
    "seated-cable-row": "secondary",
    "chest-supported-row": "secondary",
    "single-arm-cable-row": "accessory",
    "straight-arm-lat-pulldown": "accessory",
    "overhead-press": "secondary",
    "dumbbell-shoulder-press": "secondary",
    "lateral-raise": "accessory",
    "rear-delt-fly": "accessory",
    "face-pull": "accessory",
    "close-grip-bench-press": "secondary",
    "triceps-pushdown": "accessory",
    "overhead-triceps-extension": "accessory",
    "skull-crusher": "accessory",
    "barbell-curl": "accessory",
    "dumbbell-curl": "accessory",
    "hammer-curl": "accessory",
    "preacher-curl": "accessory",
    "front-squat": "secondary",
    "leg-press": "secondary",
    "bulgarian-split-squat": "secondary",
    "leg-extension": "accessory",
    "romanian-deadlift": "secondary",
    "good-morning": "secondary",
    "seated-leg-curl": "accessory",
    "lying-leg-curl": "accessory",
    "hip-thrust": "secondary",
    "glute-bridge": "accessory",
    "cable-kickback": "accessory",
    "cable-crunch": "accessory",
    "hanging-leg-raise": "accessory",
    "ab-wheel-rollout": "accessory",
    "plank": "accessory",
    "standing-calf-raise": "accessory",
    "seated-calf-raise": "accessory",

    // Additional chest lifts
    "decline-dumbbell-press": "secondary",
    "decline-barbell-bench-press": "secondary",
    "smith-machine-bench-press": "secondary",
    "smith-machine-incline-press": "secondary",
    "machine-chest-press": "secondary",
    "incline-machine-chest-press": "secondary",
    "plate-loaded-chest-press": "secondary",
    "hammer-strength-chest-press": "secondary",
    "cable-chest-press": "secondary",
    "single-arm-cable-chest-press": "secondary",
    "chest-dip": "secondary",
    "weighted-chest-dip": "secondary",
    "landmine-chest-press": "secondary",
    "svend-press": "secondary",
    "hex-press": "secondary",
    "floor-press": "secondary",
    "dumbbell-floor-press": "secondary",
    "spoto-press": "secondary",
    "paused-bench-press": "secondary",
    "larsen-press": "secondary",
    "tempo-bench-press": "secondary",
    "pin-press": "secondary",
    "reverse-grip-bench-press": "secondary",
    "guillotine-press": "secondary",

    // Additional back lifts
    "neutral-grip-pull-up": "secondary",
    "chin-up": "secondary",
    "weighted-pull-up": "secondary",
    "assisted-pull-up": "secondary",
    "band-assisted-pull-up": "secondary",
    "wide-grip-lat-pulldown": "secondary",
    "close-grip-lat-pulldown": "secondary",
    "neutral-grip-lat-pulldown": "secondary",
    "reverse-grip-lat-pulldown": "secondary",
    "single-arm-lat-pulldown": "secondary",
    "machine-lat-pulldown": "secondary",
    "kneeling-cable-pulldown": "secondary",
    "meadows-row": "secondary",
    "pendlay-row": "secondary",
    "t-bar-row": "secondary",
    "chest-supported-t-bar-row": "secondary",
    "landmine-row": "secondary",
    "seal-row": "secondary",
    "inverted-row": "secondary",
    "smith-machine-row": "secondary",
    "machine-high-row": "secondary",
    "plate-loaded-row": "secondary",
    "iso-lateral-row": "secondary",
    "underhand-barbell-row": "secondary",
    "wide-grip-cable-row": "secondary",
    "close-grip-cable-row": "secondary",
    "single-arm-dumbbell-row": "secondary",
    "kroc-row": "secondary",
    "scapular-pull-up": "secondary",
    "rack-pull": "secondary",
    "snatch-grip-deadlift": "secondary",

    // Additional shoulder lifts
    "seated-barbell-overhead-press": "secondary",
    "seated-dumbbell-shoulder-press": "secondary",
    "arnold-press": "secondary",
    "machine-shoulder-press": "secondary",
    "smith-machine-shoulder-press": "secondary",
    "single-arm-dumbbell-shoulder-press": "secondary",
    "single-arm-landmine-press": "secondary",
    "landmine-shoulder-press": "secondary",
    "push-press": "secondary",
    "bradford-press": "secondary",
    "z-press": "secondary",
    "behind-the-neck-press": "secondary",
    "wide-grip-upright-row": "secondary",
    "cable-upright-row": "secondary",
    "barbell-upright-row": "secondary",
    "cuban-press": "secondary",

    // Additional triceps lifts
    "jm-press": "secondary",
    "bench-dip": "secondary",
    "weighted-dip": "secondary",
    "parallel-bar-triceps-dip": "secondary",
    "tate-press": "secondary",
    "dip-machine": "secondary",
    "french-press": "secondary",

    // Additional leg lifts
    "high-bar-back-squat": "secondary",
    "low-bar-back-squat": "secondary",
    "pause-squat": "secondary",
    "tempo-squat": "secondary",
    "box-squat": "secondary",
    "safety-bar-squat": "secondary",
    "smith-machine-squat": "secondary",
    "hack-squat": "secondary",
    "machine-hack-squat": "secondary",
    "pendulum-squat": "secondary",
    "belt-squat": "secondary",
    "goblet-squat": "secondary",
    "cyclist-squat": "secondary",
    "heels-elevated-squat": "secondary",
    "sissy-squat": "secondary",
    "landmine-squat": "secondary",
    "zercher-squat": "secondary",
    "overhead-squat": "secondary",
    "anderson-squat": "secondary",
    "pin-squat": "secondary",
    "front-foot-elevated-split-squat": "secondary",
    "reverse-lunge": "secondary",
    "walking-lunge": "secondary",
    "forward-lunge": "secondary",
    "stationary-lunge": "secondary",
    "dumbbell-lunge": "secondary",
    "barbell-lunge": "secondary",
    "step-up": "secondary",
    "dumbbell-step-up": "secondary",
    "single-leg-leg-press": "secondary",
    "narrow-stance-leg-press": "secondary",
    "wide-stance-leg-press": "secondary",
    "smith-machine-split-squat": "secondary",
    "spanish-squat": "secondary",
    "pistol-squat": "secondary",
    "trx-assisted-squat": "secondary",
    "sled-push": "secondary",
    "stiff-leg-deadlift": "secondary",
    "dumbbell-romanian-deadlift": "secondary",
    "single-leg-romanian-deadlift": "secondary",
    "b-stance-romanian-deadlift": "secondary",
    "smith-machine-romanian-deadlift": "secondary",
    "deficit-romanian-deadlift": "secondary",
    "snatch-grip-romanian-deadlift": "secondary",
    "glute-ham-raise": "secondary",
    "seated-good-morning": "secondary",
    "banded-good-morning": "secondary",
    "barbell-hip-thrust": "secondary",
    "dumbbell-hip-thrust": "secondary",
    "single-leg-hip-thrust": "secondary",
    "smith-machine-hip-thrust": "secondary",
    "machine-hip-thrust": "secondary",
    "banded-hip-thrust": "secondary",
    "curtsy-lunge": "secondary",
    "deficit-reverse-lunge": "secondary",
    "sumo-squat": "secondary",
    "dumbbell-sumo-squat": "secondary",

    // Core exercises
    "pallof-press": "secondary",
    "landmine-rotation": "secondary",

    // Additional compound lifts
    "trap-bar-deadlift": "secondary",
    "deficit-deadlift": "secondary",
    "paused-deadlift": "secondary",
    "rack-pull-full-body": "secondary",
    "clean-pull": "secondary",
    "power-clean": "secondary",
    "hang-power-clean": "secondary",
    "clean-and-jerk": "secondary",
    "power-snatch": "secondary",
    "hang-power-snatch": "secondary",
    "snatch": "secondary",
    "push-jerk": "secondary",
    "split-jerk": "secondary",
    "thruster": "secondary",
    "dumbbell-thruster": "secondary",
    "kettlebell-clean": "secondary",
    "kettlebell-snatch": "secondary",
    "sandbag-clean": "secondary",
    "sled-push-full-body": "secondary",
    "sled-pull": "secondary",
    "rowing-ergometer": "secondary",
    "lateral-lunge": "secondary",
    "cossack-squat": "secondary",
    "sumo-goblet-squat": "secondary",
};

// Prefer major lifts for the primary category without changing secondary recommendations.
const PRIMARY_EXERCISES = new Set([
    "barbell-bench-press", "barbell-back-squat", "conventional-deadlift",
    "sumo-deadlift", "front-squat", "leg-press", "romanian-deadlift",
    "pull-up", "barbell-row", "lat-pulldown", "overhead-press",
    "dumbbell-shoulder-press", "close-grip-bench-press", "barbell-curl",
    "dumbbell-curl", "cable-crunch", "hanging-leg-raise",
]);

// Set and rep targets change based on the current training phase.
// Secondary and accessory weights are left blank until the user logs them.
const PHASE_TARGETS: Record<TrainingPhase, Record<ExerciseRole, { sets: number; reps: number }>> = {
    foundation: { secondary: { sets: 3, reps: 10 }, accessory: { sets: 3, reps: 10 } },
    strength: { secondary: { sets: 3, reps: 10 }, accessory: { sets: 3, reps: 10 } },
    intensification: { secondary: { sets: 3, reps: 10 }, accessory: { sets: 2, reps: 10 } },
    taper: { secondary: { sets: 2, reps: 10 }, accessory: { sets: 1, reps: 10 } },
};

// Determine the training phase from the program week.
export function getTrainingPhase(week: number): TrainingPhase {
    if (week <= 4) return "foundation";
    if (week <= 8) return "strength";
    if (week <= 11) return "intensification";
    return "taper";
}

// Inputs used to filter and regenerate exercise suggestions.
type RecommendationOptions = {
    muscleGroups: string[];
    category: CoachCategory;
    week: number;
    existingExerciseIds?: string[];
    excludedExerciseIds?: string[];
    count?: number;
    offset?: number;
};

// Return suggestions only. The workout is not changed until the user accepts them.
// Existing and excluded exercises are skipped so the coach does not add duplicates.
export function getCoachRecommendations(options: RecommendationOptions): CoachRecommendation[] {
    const {
        muscleGroups,
        category,
        week,
        existingExerciseIds = [],
        excludedExerciseIds = [],
        count = 3,
        offset = 0,
    } = options;

    // Get the set and rep targets for the selected category and phase.
    const role: ExerciseRole = category === "Accessory Work" ? "accessory" : "secondary";
    const target = PHASE_TARGETS[getTrainingPhase(week)][role];
    const excluded = new Set([...existingExerciseIds, ...excludedExerciseIds]);
    // Older workout splits may still store Quads, Hamstrings, or Glutes.
    const groups = new Set(muscleGroups.map((group) =>
        ["Quads", "Hamstrings", "Glutes", "Calves"].includes(group) ? "Legs" : group
    ));

    // Preserve quad or hamstring emphasis for older workout splits.
    const legFocus = muscleGroups.includes("Legs") ? null
        : muscleGroups.includes("Quads") && !muscleGroups.includes("Hamstrings") ? "quad-dominant"
            : muscleGroups.includes("Hamstrings") && !muscleGroups.includes("Quads") ? "hamstring-dominant"
                : null;

    // Keep the order consistent so the initial program is reproducible.
    const candidates = EXERCISE_LIBRARY.filter(
        (exercise) => groups.has(exercise.muscleGroup)
            && (!legFocus || exercise.muscleGroup !== "Legs" || exercise.legFocus === legFocus)
            && (category === "Primary Lift"
                ? PRIMARY_EXERCISES.has(exercise.id) || EXERCISE_ROLES[exercise.id] === "secondary"
                : (EXERCISE_ROLES[exercise.id] ?? "accessory") === role)
            && !excluded.has(exercise.id)
    );

    if (category === "Primary Lift") {
        // Fall back to other scheduled exercises for isolation-focused days.
        if (!candidates.length) {
            candidates.push(...EXERCISE_LIBRARY.filter(exercise =>
                groups.has(exercise.muscleGroup) && !excluded.has(exercise.id) &&
                (!legFocus || exercise.muscleGroup !== "Legs" || exercise.legFocus === legFocus)
            ));
        }
        candidates.sort((a, b) => Number(PRIMARY_EXERCISES.has(b.id)) - Number(PRIMARY_EXERCISES.has(a.id)));
    }

    // An offset lets the Regenerate button show different exercises from the bank.
    const start = candidates.length ? Math.max(0, offset) % candidates.length : 0;
    const ordered = [...candidates.slice(start), ...candidates.slice(0, start)];

    return ordered.slice(0, Math.max(0, count)).map((exercise) => ({
        exercise,
        category,
        sets: target.sets,
        reps: target.reps,
        weight: null,
    }));
}
