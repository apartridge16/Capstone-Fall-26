// Baseline Strength AI prescriptions and rule-based progression from logged performance.
import { STRENGTH_12_WEEK_TEMPLATE_ID } from './trainingPhases';

// Types used for primary lift prescriptions and previous workout results.
export type PrimarySession = 'A' | 'B' | 'C';
export type RecommendedSet = { type: 'warmup' | 'working'; weight: number; reps: number };
export type ProgressionSource = {
    week: number;
    session: PrimarySession;
    sets: Array<{ weight: number; reps: number; rir: number }>;
};
export type WorkoutRecommendation = { sets: RecommendedSet[]; targetRir: string; note: string };

// Round recommended weights to the nearest five pounds.
const roundToFive = (weight: number) => Math.max(0, Math.round(weight / 5) * 5);

// Generate the baseline prescription and adjust it using valid previous sessions.
export function getWorkoutRecommendation(
    templateId: string | null | undefined,
    week: number,
    session: string | null | undefined,
    startingPr: number,
    lift: string,
    source?: ProgressionSource | null
): WorkoutRecommendation | null {
    // Only generate prescriptions for valid sessions in the 12-week template.
    if (templateId !== STRENGTH_12_WEEK_TEMPLATE_ID ||
        !Number.isInteger(week) || week < 1 || week > 12 ||
        !['A', 'B', 'C'].includes(session ?? '') ||
        !Number.isFinite(startingPr) || startingPr <= 0) return null;

    // Conservative starting points, not individualized RIR predictions.
    const prescriptions: Record<string, [number, number, number]> = {
        foundation_A: [5, 0.725, 3], foundation_B: [8, 0.625, 3], foundation_C: [6, 0.675, 3],
        strength_A: [4, 0.80, 2], strength_B: [6, 0.70, 2], strength_C: [5, 0.75, 2],
        intensification_A: [3, 0.85, 2], intensification_B: [4, 0.775, 2], intensification_C: [3, 0.825, 2],
        taper_A: [3, 0.60, 4], taper_B: [2, 0.50, 4],
    };
    // Select the prescription for the current phase and session.
    const phase = week <= 4 ? 'foundation' : week <= 8 ? 'strength' : week <= 11 ? 'intensification' : 'taper';
    if (week === 12 && session === 'C') return null; // Assessment is not an automatic max attempt.
    const [reps, fraction, rir] = prescriptions[`${phase}_${session}`] ?? [];
    if (!fraction) return null;
    // Deadlift sessions are slightly more conservative due to recovery demands.
    const adjustment = lift.toLowerCase().includes('deadlift') ? 0.95 : 1;
    const baseWeight = roundToFive(startingPr * fraction * adjustment);
    let workingWeight = baseWeight;
    let note = 'Suggested starting loads from your original 1RM. Adjust weight to match effort. RIR must be entered after each working set.';

    // Progress only from a completed matching A/B/C session with 3 valid working sets.
    // Use the current phase prescription for reps; prior performance adjusts load only.
    if (source && source.week < week && source.session === session &&
        source.sets.length === 3 && source.sets.every(s =>
            Number.isFinite(s.weight) && s.weight > 0 &&
            Number.isInteger(s.reps) && s.reps > 0 &&
            Number.isFinite(s.rir) && s.rir >= 0 && s.rir <= 10)) {
        const previous = getWorkoutRecommendation(templateId, source.week, session, startingPr, lift);
        const previousWorking = previous?.sets.find(s => s.type === 'working');
        if (previousWorking && source.week !== 12) {
            // Compare previous working sets against the previous prescription.
            const sameLoad = source.sets.every(s => Math.abs(s.weight - source.sets[0].weight) < 0.01);
            const averageRir = source.sets.reduce((sum, s) => sum + s.rir, 0) / 3;
            const target = Number(previous.targetRir);
            const hitReps = source.sets.every(s => s.reps >= previousWorking.reps);
            const smallStep = lift.toLowerCase().includes('bench') ? 5 : 10;
            let delta = 0;
            let reason = 'maintained';
            // Increase or decrease the load based on completed reps and RIR.
            if (sameLoad && hitReps && averageRir >= target) {
                delta = smallStep;
                reason = 'increased after meeting reps and RIR';
            } else if (!hitReps || averageRir < target - 1) {
                delta = -smallStep;
                reason = 'reduced after missed reps or high effort';
            }
            // Do not extrapolate inconsistent weights; keep baseline in that case.
            if (sameLoad) {
                const priorDifference = source.sets[0].weight - previousWorking.weight;
                // Cap accumulated drift to +/-15% of the current phase's baseline.
                workingWeight = roundToFive(Math.max(0, Math.min(baseWeight * 1.15,
                    Math.max(baseWeight * 0.85, baseWeight + priorDifference + delta))));
                note = `Based on completed Week ${source.week} Session ${session}: load ${reason}. Review and adjust to actual effort.`;
            }
        }
    }
    // Generate three warm-up sets using percentages of the working weight.
    const warmups: RecommendedSet[] = [
        { type: 'warmup', weight: roundToFive(workingWeight * 0.4), reps: 8 },
        { type: 'warmup', weight: roundToFive(workingWeight * 0.6), reps: 5 },
        { type: 'warmup', weight: roundToFive(workingWeight * 0.8), reps: 3 },
    ];
    // Return the warm-ups, three working sets, and the target RIR.
    return {
        sets: [...warmups, ...Array.from({ length: 3 }, () => ({ type: 'working' as const, weight: workingWeight, reps }))],
        targetRir: week === 12 ? '4+' : String(rir),
        note,
    };
}
