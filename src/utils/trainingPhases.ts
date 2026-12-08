// Shared training-phase definitions for Strength AI program templates.
// Phase labels and week ranges are separate from workout prescriptions.
export type TrainingPhase = {
    id: string;
    name: string;
    startWeek: number;
    endWeek: number;
    description: string;
};

// Identifier for the standardized 12-week program.
export const STRENGTH_12_WEEK_TEMPLATE_ID = "strength_12_week_v1";

// Define the week ranges and descriptions for each phase.
export const STRENGTH_12_WEEK_PHASES: readonly TrainingPhase[] = [
    { id: "foundation", name: "Foundation", startWeek: 1, endWeek: 4, description: "Build training volume, practice technique, and establish working weights." },
    { id: "strength", name: "Strength", startWeek: 5, endWeek: 8, description: "Build strength with progressively heavier training." },
    { id: "intensification", name: "Intensification", startWeek: 9, endWeek: 11, description: "Practice heavier lifts while managing fatigue." },
    { id: "taper_assessment", name: "Taper & Assessment", startWeek: 12, endWeek: 12, description: "Reduce fatigue and assess one-rep-max progress." },
];

// Older programs have no standardized template and should not be labeled
// with phases they were never designed to follow.
export function getTrainingPhase(templateId: string | null | undefined, week: number): TrainingPhase | null {
    if (templateId !== STRENGTH_12_WEEK_TEMPLATE_ID || !Number.isInteger(week)) return null;
    return STRENGTH_12_WEEK_PHASES.find(phase => week >= phase.startWeek && week <= phase.endWeek) ?? null;
}
