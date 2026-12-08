/** Conservative, provisional RIR adjustment policy for the Strength AI primary lift. */
export function rirAdjustmentPercent(actualRir: number, targetRir: number): number {
    // Ignore invalid RIR values.
    if (!Number.isFinite(actualRir) || !Number.isFinite(targetRir)) return 0;
    // Compare actual effort to the target and adjust by the size of the difference.
    const difference = actualRir - targetRir;
    const magnitude = Math.abs(difference);
    if (magnitude < 0.5) return 0;
    return Math.sign(difference) * (magnitude >= 2.5 ? 5 : magnitude >= 1.5 ? 3 : 1.5);
}

// Apply the RIR adjustment and round to the nearest five pounds.
export function nextPrimaryWeight(weight: number, actualRir: number, targetRir: number): number {
    if (!Number.isFinite(weight) || weight <= 0) return weight;
    const percentage = rirAdjustmentPercent(actualRir, targetRir);
    return Math.max(5, Math.round((weight * (1 + percentage / 100)) / 5) * 5);
}
