
// Exercises available for users to add to their workouts.
// These are organized by muscle group for easier selection.

export type Exercise = {
    id: string;
    name: string;
    muscleGroup: string;
};

export const EXERCISE_LIBRARY: Exercise[] = [
    // Chest
    { id: "barbell-bench-press", name: "Barbell Bench Press", muscleGroup: "Chest" },
    { id: "incline-barbell-bench-press", name: "Incline Barbell Bench Press", muscleGroup: "Chest" },
    { id: "dumbbell-bench-press", name: "Dumbbell Bench Press", muscleGroup: "Chest" },
    { id: "incline-dumbbell-press", name: "Incline Dumbbell Press", muscleGroup: "Chest" },
    { id: "chest-fly", name: "Chest Fly", muscleGroup: "Chest" },
    { id: "cable-chest-fly", name: "Cable Chest Fly", muscleGroup: "Chest" },
    { id: "push-up", name: "Push-Up", muscleGroup: "Chest" },

    // Back
    { id: "pull-up", name: "Pull-Up", muscleGroup: "Back" },
    { id: "lat-pulldown", name: "Lat Pulldown", muscleGroup: "Back" },
    { id: "barbell-row", name: "Barbell Row", muscleGroup: "Back" },
    { id: "dumbbell-row", name: "Dumbbell Row", muscleGroup: "Back" },
    { id: "seated-cable-row", name: "Seated Cable Row", muscleGroup: "Back" },
    { id: "chest-supported-row", name: "Chest Supported Row", muscleGroup: "Back" },

    // Shoulders
    { id: "overhead-press", name: "Overhead Press", muscleGroup: "Shoulders" },
    { id: "dumbbell-shoulder-press", name: "Dumbbell Shoulder Press", muscleGroup: "Shoulders" },
    { id: "lateral-raise", name: "Lateral Raise", muscleGroup: "Shoulders" },
    { id: "rear-delt-fly", name: "Rear Delt Fly", muscleGroup: "Shoulders" },
    { id: "face-pull", name: "Face Pull", muscleGroup: "Shoulders" },

    // Triceps
    { id: "triceps-pushdown", name: "Triceps Pushdown", muscleGroup: "Triceps" },
    { id: "overhead-triceps-extension", name: "Overhead Triceps Extension", muscleGroup: "Triceps" },
    { id: "skull-crusher", name: "Skull Crusher", muscleGroup: "Triceps" },
    { id: "close-grip-bench-press", name: "Close-Grip Bench Press", muscleGroup: "Triceps" },

    // Biceps
    { id: "barbell-curl", name: "Barbell Curl", muscleGroup: "Biceps" },
    { id: "dumbbell-curl", name: "Dumbbell Curl", muscleGroup: "Biceps" },
    { id: "hammer-curl", name: "Hammer Curl", muscleGroup: "Biceps" },
    { id: "preacher-curl", name: "Preacher Curl", muscleGroup: "Biceps" },

    // Quads
    { id: "barbell-back-squat", name: "Barbell Back Squat", muscleGroup: "Quads" },
    { id: "front-squat", name: "Front Squat", muscleGroup: "Quads" },
    { id: "leg-press", name: "Leg Press", muscleGroup: "Quads" },
    { id: "leg-extension", name: "Leg Extension", muscleGroup: "Quads" },
    { id: "bulgarian-split-squat", name: "Bulgarian Split Squat", muscleGroup: "Quads" },

    // Hamstrings
    { id: "romanian-deadlift", name: "Romanian Deadlift", muscleGroup: "Hamstrings" },
    { id: "seated-leg-curl", name: "Seated Leg Curl", muscleGroup: "Hamstrings" },
    { id: "lying-leg-curl", name: "Lying Leg Curl", muscleGroup: "Hamstrings" },
    { id: "good-morning", name: "Good Morning", muscleGroup: "Hamstrings" },

    // Glutes
    { id: "hip-thrust", name: "Hip Thrust", muscleGroup: "Glutes" },
    { id: "glute-bridge", name: "Glute Bridge", muscleGroup: "Glutes" },
    { id: "cable-kickback", name: "Cable Kickback", muscleGroup: "Glutes" },

    // Abs
    { id: "cable-crunch", name: "Cable Crunch", muscleGroup: "Abs" },
    { id: "hanging-leg-raise", name: "Hanging Leg Raise", muscleGroup: "Abs" },
    { id: "ab-wheel-rollout", name: "Ab Wheel Rollout", muscleGroup: "Abs" },
    { id: "plank", name: "Plank", muscleGroup: "Abs" },

    // Calves
    { id: "standing-calf-raise", name: "Standing Calf Raise", muscleGroup: "Calves" },
    { id: "seated-calf-raise", name: "Seated Calf Raise", muscleGroup: "Calves" },

    // Full Body
    { id: "conventional-deadlift", name: "Conventional Deadlift", muscleGroup: "Full Body" },
    { id: "sumo-deadlift", name: "Sumo Deadlift", muscleGroup: "Full Body" },
];

export const EXERCISE_MUSCLE_GROUPS = [
    "Chest",
    "Back",
    "Shoulders",
    "Triceps",
    "Biceps",
    "Quads",
    "Hamstrings",
    "Glutes",
    "Abs",
    "Calves",
    "Full Body",
];

// Return exercises belonging to the selected muscle group.
export function getExercisesByMuscleGroup(muscleGroup: string): Exercise[] {
    return EXERCISE_LIBRARY.filter(
        (exercise) => exercise.muscleGroup === muscleGroup
    );
}
