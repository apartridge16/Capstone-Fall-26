// Available muscle groups for the weekly workout split.
export const MUSCLE_GROUPS = [
    "Chest",
    "Back",
    "Legs",
    "Shoulders",
    "Biceps",
    "Triceps",
    "Abs",
] as const;

// Types used to store the weekly workout schedule.
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export type PrimarySession = "A" | "B" | "C" | null;

export type WorkoutDay = {
    day_of_week: number;
    workout_name: string;
    muscle_groups: MuscleGroup[];
    primary_session: PrimarySession;
};

// Monday = 0, Sunday = 6.
export const WEEKDAYS = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
];

// Determine which muscle group is automatically trained by the primary lift.
export function getPrimaryMuscleGroup(lift: string): MuscleGroup {
    switch (lift) {
        case "Bench Press":
            return "Chest";

        case "Squat":
        case "Deadlift":
            return "Legs";

        default:
            throw new Error(`Unsupported primary lift: ${lift}`);
    }
}

// Return only the muscle groups users are allowed to manually select.
export function getSelectableMuscleGroups(lift: string): MuscleGroup[] {
    const primaryGroup = getPrimaryMuscleGroup(lift);

    return MUSCLE_GROUPS.filter((group) => group !== primaryGroup);
}

// Determine whether a workout includes every muscle group.
export function isFullBody(muscleGroups: MuscleGroup[]): boolean {
    return MUSCLE_GROUPS.every((group) => muscleGroups.includes(group));
}

// Generate the workout name based on its primary session and muscle groups.
export function getWorkoutName(
    lift: string,
    primarySession: PrimarySession,
    muscleGroups: MuscleGroup[]
): string {
    if (muscleGroups.length === 0) {
        return "Rest";
    }

    if (isFullBody(muscleGroups)) {
        return "Full Body";
    }

    const primaryGroup = getPrimaryMuscleGroup(lift);

    if (primarySession !== null) {
        const additionalGroups = muscleGroups.filter(
            (group) => group !== primaryGroup
        );

        const primaryName = `${lift} ${primarySession}`;

        return additionalGroups.length > 0
            ? `${primaryName} + ${additionalGroups.join(" + ")}`
            : primaryName;
    }

    return muscleGroups.join(" + ");
}

// Ensure the primary muscle group is automatically included on A, B, and C days.
export function normalizeWorkoutDay(
    day: WorkoutDay,
    lift: string
): WorkoutDay {
    const primaryGroup = getPrimaryMuscleGroup(lift);

    // Remove duplicates and prevent the primary muscle group
    // from appearing on non-primary workout days.
    const groups = Array.from(new Set(day.muscle_groups)).filter(
        (group) => day.primary_session !== null || group !== primaryGroup
    );

    // Automatically include the primary muscle group on primary workout days.
    if (day.primary_session !== null && !groups.includes(primaryGroup)) {
        groups.unshift(primaryGroup);
    }

    return {
        ...day,
        muscle_groups: groups,
        workout_name: getWorkoutName(lift, day.primary_session, groups),
    };
}

// Automatically assign A, B, and C based on the order of primary workout days.
export function assignPrimarySessions(
    days: WorkoutDay[],
    lift: string
): WorkoutDay[] {
    // Sort the workout days from Monday through Sunday.
    const orderedDays = [...days].sort(
        (a, b) => a.day_of_week - b.day_of_week
    );

    const sessions = ["A", "B", "C"] as const;
    let primaryCount = 0;

    // Assign each primary workout its session based on weekday order.
    return orderedDays.map((day) => {
        if (day.primary_session === null) {
            return normalizeWorkoutDay(day, lift);
        }

        // Prevent more than three primary lift days.
        if (primaryCount >= 3) {
            throw new Error("Only three primary lift days are allowed.");
        }

        const session = sessions[primaryCount];
        primaryCount++;

        return normalizeWorkoutDay(
            {
                ...day,
                primary_session: session,
            },
            lift
        );
    });
}

// Create the initial seven-day schedule for a new progression program.
export function createDefaultSplit(lift: string): WorkoutDay[] {
    const primaryGroup = getPrimaryMuscleGroup(lift);

    // Schedule primary sessions on Monday, Wednesday, and Friday.
    const days: WorkoutDay[] = [
        {
            day_of_week: 0,
            workout_name: "",
            muscle_groups: [primaryGroup],
            primary_session: "A",
        },
        {
            day_of_week: 1,
            workout_name: "",
            muscle_groups: ["Back", "Biceps"],
            primary_session: null,
        },
        {
            day_of_week: 2,
            workout_name: "",
            muscle_groups: [primaryGroup],
            primary_session: "B",
        },
        {
            day_of_week: 3,
            workout_name: "",
            muscle_groups: ["Shoulders", "Triceps"],
            primary_session: null,
        },
        {
            day_of_week: 4,
            workout_name: "",
            muscle_groups: [primaryGroup],
            primary_session: "C",
        },
        {
            day_of_week: 5,
            workout_name: "",
            muscle_groups: [],
            primary_session: null,
        },
        {
            day_of_week: 6,
            workout_name: "",
            muscle_groups: [],
            primary_session: null,
        },
    ];

    return assignPrimarySessions(days, lift);
}

// Verify that the schedule has exactly three primary lift days,
// assigned A, B, and C in weekday order.
export function hasValidPrimarySessions(days: WorkoutDay[]): boolean {
    if (days.length !== 7) {
        return false;
    }

    // Check that every weekday appears exactly once.
    const weekdays = days.map((day) => day.day_of_week);

    if (
        new Set(weekdays).size !== 7 ||
        weekdays.some((day) => day < 0 || day > 6)
    ) {
        return false;
    }

    const primaryDays = [...days]
        .sort((a, b) => a.day_of_week - b.day_of_week)
        .filter((day) => day.primary_session !== null);

    if (primaryDays.length !== 3) {
        return false;
    }

    // The first, second, and third primary days must be A, B, and C.
    return primaryDays.every(
        (day, index) =>
            day.primary_session === (["A", "B", "C"] as const)[index]
    );
}

// Check for consecutive primary lift sessions, including Sunday and Monday.
export function hasAdjacentPrimaryDays(days: WorkoutDay[]): boolean {
    return days.some((day) => {
        if (day.primary_session === null) {
            return false;
        }

        const nextDay = (day.day_of_week + 1) % 7;

        return days.some(
            (otherDay) =>
                otherDay.day_of_week === nextDay &&
                otherDay.primary_session !== null
        );
    });
}
