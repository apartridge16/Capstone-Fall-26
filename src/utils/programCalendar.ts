// Program weeks run Monday through Sunday. Dates are calculated from the
// saved YYYY-MM-DD date without parsing it as UTC midnight.
export function parseProgramDate(value: string): Date {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day, 12);
}

// Convert a local date to the YYYY-MM-DD format used for storage.
export function toDateOnly(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

// Format a date for display in the app.
export function formatProgramDate(date: Date): string {
    return `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}/${date.getFullYear()}`;
}

// Find the Monday of the selected week.
export function startOfProgramWeek(date: Date): Date {
    const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    return monday;
}

// Calculate the scheduled date from the program week and weekday.
export function scheduledWorkoutDate(startDate: string, week: number, weekday: number): Date {
    const date = startOfProgramWeek(parseProgramDate(startDate));
    date.setDate(date.getDate() + (week - 1) * 7 + weekday);
    return date;
}

// Calculate the current program week and keep it within the program length.
export function calendarProgramWeek(startDate: string, totalWeeks: number, today = new Date()): number {
    const firstMonday = startOfProgramWeek(parseProgramDate(startDate));
    const todayMonday = startOfProgramWeek(today);
    // Compare calendar dates in UTC to avoid daylight saving time differences.
    const firstUTC = Date.UTC(firstMonday.getFullYear(), firstMonday.getMonth(), firstMonday.getDate());
    const todayUTC = Date.UTC(todayMonday.getFullYear(), todayMonday.getMonth(), todayMonday.getDate());
    const week = Math.floor((todayUTC - firstUTC) / (7 * 86400000)) + 1;
    return Math.max(1, Math.min(totalWeeks, week));
}

// Validate the date format and reject dates that roll into another month.
export function isValidProgramDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = parseProgramDate(value);
    return !Number.isNaN(date.getTime()) && toDateOnly(date) === value;
}
