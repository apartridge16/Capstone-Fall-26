import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";

import { API_URL } from "../../../constants/api";
import { calendarProgramWeek, formatProgramDate, scheduledWorkoutDate, toDateOnly } from "../../../utils/programCalendar";
import { getTrainingPhase } from "../../../utils/trainingPhases";
import {
  createDefaultSplit,
  normalizeWorkoutDay,
  WEEKDAYS,
  type WorkoutDay
} from "../../../utils/workoutSplit";

type ProgramSummary = {
  template_id?: string | null;
  lift: string;
  current_week: number;
  start_date: string;
  selected_weeks: number;
};

export default function WeeklyWorkoutPlan() {
  const { programId, selectedWeek: requestedWeek } = useLocalSearchParams<{ programId: string; selectedWeek?: string }>();

  // Store the program and selected weekly schedule.
  const [program, setProgram] = useState<ProgramSummary | null>(null);
  const [days, setDays] = useState<WorkoutDay[]>([]);
  const [selectedWeek, setSelectedWeek] = useState(1);
  // Return to the selected workout week, or default to the current calendar week.
  // Track loading and workout completion statuses.
  const [loading, setLoading] = useState(true);
  const [workoutStatuses, setWorkoutStatuses] = useState<Record<number, "completed" | "in_progress" | "not_started">>({});
  const [statusesLoading, setStatusesLoading] = useState(false);
  const [todayDate, setTodayDate] = useState(() => toDateOnly(new Date()));

  // Reload the saved schedule whenever this screen becomes active.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setTodayDate(toDateOnly(new Date()));

      async function loadWorkoutPlan() {
        if (!programId) {
          Alert.alert("Error", "Program ID is missing.");
          setLoading(false);
          return;
        }

        try {
          setLoading(true);
          const token = await SecureStore.getItemAsync("access_token");

          if (!token) {
            router.replace("/sign-in");
            return;
          }

          // Fetch the program and saved split using the access token.
          const headers = { Authorization: `Bearer ${token}` };
          const [programResponse, splitResponse] = await Promise.all([
            fetch(`${API_URL}/programs/${programId}`, { headers }),
            fetch(`${API_URL}/programs/${programId}/workout-split`, { headers }),
          ]);

          if (!programResponse.ok || !splitResponse.ok) {
            throw new Error("Unable to load your workout plan.");
          }

          const loadedProgram: ProgramSummary = await programResponse.json();
          const savedDays: WorkoutDay[] = await splitResponse.json();

          // Use the default schedule if a complete split has not been saved.
          const workoutDays =
            savedDays.length === 7
              ? savedDays
              : createDefaultSplit(loadedProgram.lift);

          if (active) {
            setProgram(loadedProgram);
            // Preserve the week when returning from an individual workout.
            const returnWeek = Number(requestedWeek);
            setSelectedWeek(Number.isInteger(returnWeek) && returnWeek >= 1 && returnWeek <= loadedProgram.selected_weeks
              ? returnWeek : calendarProgramWeek(loadedProgram.start_date, loadedProgram.selected_weeks));
            setDays(
              workoutDays
                .map((day) => normalizeWorkoutDay(day, loadedProgram.lift))
                .sort((a, b) => a.day_of_week - b.day_of_week)
            );
          }
        } catch (error) {
          if (active) {
            Alert.alert(
              "Error",
              error instanceof Error ? error.message : "Unable to load workouts."
            );
          }
        } finally {
          if (active) setLoading(false);
        }
      }

      loadWorkoutPlan();
      return () => {
        active = false;
      };
    }, [programId, requestedWeek])
  );

  // Refresh the selected week's statuses whenever it changes or the screen regains focus.
  useFocusEffect(
    useCallback(() => {
      if (!programId || !program) return;
      let active = true;
      setStatusesLoading(true);
      setWorkoutStatuses({});

      async function loadStatuses() {
        try {
          const token = await SecureStore.getItemAsync("access_token");

          if (!token) return;

          // Check the saved workout status for each day of the week.
          const results = await Promise.all(
            Array.from({ length: 7 }, async (_, dayIndex) => {
              const response = await fetch(
                `${API_URL}/programs/${programId}/weeks/${selectedWeek}/days/${dayIndex}/workout`,
                { headers: { Authorization: `Bearer ${token}` } }
              );
              if (response.status === 404) return [dayIndex, "not_started"] as const;
              if (!response.ok) throw new Error(`Unable to load workout status (HTTP ${response.status}).`);
              const session: { status: string } = await response.json();
              return [dayIndex, session.status === "completed" ? "completed" : "in_progress"] as const;
            })
          );
          if (active) setWorkoutStatuses(Object.fromEntries(results));
        } catch (error) {
          if (active) Alert.alert("Status Error", error instanceof Error ? error.message : "Unable to load workout statuses.");
        } finally {
          if (active) setStatusesLoading(false);
        }
      }
      void loadStatuses();
      return () => { active = false; };
    }, [programId, selectedWeek, program?.selected_weeks])
  );

    // Open the selected day's workout for the chosen week.
    function handleSelectDay(day: WorkoutDay) {
    router.push({
        pathname: "/workout-plan/[programId]/week/[week]/day/[day]",
        params: {
        programId: String(programId),
        week: String(selectedWeek),
        day: String(day.day_of_week),
        },
    });
    }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3478f6" />
      </View>
    );
  }

  if (!program) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.emptyText}>Unable to load workout plan.</Text>
        <TouchableOpacity onPress={() => programId ? router.replace({ pathname: "/program/[id]", params: { id: String(programId) } }) : router.replace("/programs")}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Determine the training phase for the selected week.
  const phase = getTrainingPhase(program.template_id, selectedWeek);

  const workoutCount = days.filter(
    (day) => day.primary_session !== null || day.muscle_groups.length > 0
  ).length;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
    >
      <TouchableOpacity onPress={() => programId ? router.replace({ pathname: "/program/[id]", params: { id: String(programId) } }) : router.replace("/programs")}>
        <Text style={styles.backText}>‹ Back</Text>
      </TouchableOpacity>

      <Text style={styles.title}>Weekly Workout Plan</Text>
      <Text style={styles.subtitle}>{program.lift} Progression</Text>
      <Text style={styles.description}>
        Select a day to view its workout. Your weekly schedule carries forward
        throughout the program.
      </Text>

      <View style={styles.weekCard}>
        <TouchableOpacity
          style={styles.weekArrow}
          onPress={() => setSelectedWeek((week) => Math.max(1, week - 1))}
          disabled={selectedWeek === 1}
        >
          <Text style={[styles.arrowText, selectedWeek === 1 && styles.disabled]}>
            ‹
          </Text>
        </TouchableOpacity>

        <View style={styles.weekInfo}>
          <Text style={styles.weekTitle}>Week {selectedWeek}</Text>
          <Text style={styles.weekSubtitle}>of {program.selected_weeks} weeks</Text>
          <Text style={styles.weekSubtitle}>
            {formatProgramDate(scheduledWorkoutDate(program.start_date, selectedWeek, 0))} – {formatProgramDate(scheduledWorkoutDate(program.start_date, selectedWeek, 6))}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.weekArrow}
          onPress={() =>
            setSelectedWeek((week) => Math.min(program.selected_weeks, week + 1))
          }
          disabled={selectedWeek === program.selected_weeks}
        >
          <Text
            style={[
              styles.arrowText,
              selectedWeek === program.selected_weeks && styles.disabled,
            ]}
          >
            ›
          </Text>
        </TouchableOpacity>
      </View>

      {phase && (
        <View style={styles.phaseCard}>
          <Text style={styles.phaseLabel}>TRAINING PHASE · WEEKS {phase.startWeek}–{phase.endWeek}</Text>
          <Text style={styles.phaseName}>{phase.name}</Text>
          <Text style={styles.phaseDescription}>{phase.description}</Text>
        </View>
      )}

      <Text style={styles.sectionTitle}>Your Workouts</Text>

      {days.map((day) => {
        const isRestDay =
          day.primary_session === null && day.muscle_groups.length === 0;

        // Highlight today’s workout if it has not been completed.
        const isCurrentWorkout = !isRestDay &&
          toDateOnly(scheduledWorkoutDate(program.start_date, selectedWeek, day.day_of_week)) === todayDate &&
          workoutStatuses[day.day_of_week] !== "completed";

        return (
          <TouchableOpacity
            key={day.day_of_week}
            style={styles.dayCard}
            onPress={() => handleSelectDay(day)}
            disabled={isRestDay}
          >
            <View style={styles.dayInfo}>
              <Text style={styles.dayName}>{WEEKDAYS[day.day_of_week]} {formatProgramDate(scheduledWorkoutDate(program.start_date, selectedWeek, day.day_of_week))}</Text>
              <Text style={styles.workoutName}>
                {isRestDay ? "Rest Day" : day.workout_name}
              </Text>
              {day.primary_session !== null && (
                <Text style={styles.primaryLabel}>
                  Primary Session {day.primary_session}
                </Text>
              )}
            </View>

            <View style={styles.statusContainer}>
              <Text style={[
                styles.statusText,
                !isRestDay && workoutStatuses[day.day_of_week] === "completed" && styles.completedStatus,
                isCurrentWorkout && styles.currentStatus,
                
              ]}>
                {isRestDay ? "Rest" : statusesLoading ? "Loading..." :
                  workoutStatuses[day.day_of_week] === "completed" ? "Completed" :
                  isCurrentWorkout ? "Current Workout" :
                  workoutStatuses[day.day_of_week] === "in_progress" ? "Not Completed" : "Not Started"}
              </Text>
              {!isRestDay && <Text style={styles.chevron}>›</Text>}
            </View>
          </TouchableOpacity>
        );
      })}

      <Text style={styles.footerText}>
        Workout statuses update when you return from logging a workout.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#111111",
  },

  contentContainer: {
    paddingHorizontal: 24,
    paddingTop: 65,
    paddingBottom: 50,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: "#111111",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },

  backText: {
    color: "#3478f6",
    fontSize: 18,
    marginBottom: 25,
  },

  title: {
    color: "#ffffff",
    fontSize: 30,
    fontWeight: "bold",
  },

  subtitle: {
    color: "#aaaaaa",
    fontSize: 16,
    marginTop: 8,
  },

  description: {
    color: "#888888",
    fontSize: 14,
    marginTop: 8,
    marginBottom: 25,
  },

  phaseCard: {
    backgroundColor: "#1c2b42",
    borderRadius: 12,
    padding: 18,
    marginTop: 8,
  },

  phaseLabel: {
    color: "#80aaff",
    fontSize: 11,
    fontWeight: "bold",
  },

  phaseName: {
    color: "#ffffff",
    fontSize: 19,
    fontWeight: "bold",
    marginTop: 6,
  },

  phaseDescription: {
    color: "#bbbbbb",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },

  weekCard: {
    backgroundColor: "#222222",
    borderRadius: 12,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },

  weekArrow: {
    paddingHorizontal: 14,
    paddingVertical: 5,
  },

  arrowText: {
    color: "#3478f6",
    fontSize: 32,
  },

  disabled: {
    color: "#555555",
  },

  weekInfo: {
    alignItems: "center",
  },

  weekTitle: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "bold",
  },

  weekSubtitle: {
    color: "#aaaaaa",
    fontSize: 13,
    marginTop: 4,
  },

  summaryCard: {
    backgroundColor: "#222222",
    padding: 18,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  summaryLabel: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },

  summaryValue: {
    color: "#3478f6",
    fontSize: 18,
    fontWeight: "bold",
  },

  sectionTitle: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "bold",
    marginTop: 30,
    marginBottom: 15,
  },

  dayCard: {
    backgroundColor: "#222222",
    padding: 18,
    borderRadius: 12,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  dayInfo: {
    flex: 1,
  },

  dayName: {
    color: "#aaaaaa",
    fontSize: 13,
    marginBottom: 5,
  },

  workoutName: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "600",
  },

  primaryLabel: {
    color: "#3478f6",
    fontSize: 13,
    marginTop: 5,
  },

  statusContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  statusText: {
    color: "#aaaaaa",
    fontSize: 12,
  },

  completedStatus: {
    color: "#65c58d",
    fontWeight: "600",
  },

  currentStatus: {
    color: "#e8b55b",
    fontWeight: "600",
  },

  chevron: {
    color: "#888888",
    fontSize: 28,
  },

  footerText: {
    color: "#888888",
    fontSize: 13,
    textAlign: "center",
    marginTop: 24,
    lineHeight: 19,
  },

  emptyText: {
    color: "#ffffff",
    fontSize: 16,
    marginBottom: 20,
  },
});
