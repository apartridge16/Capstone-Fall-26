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
import {
    createDefaultSplit,
    normalizeWorkoutDay,
    WEEKDAYS,
    type WorkoutDay
} from "../../../utils/workoutSplit";

type ProgramSummary = {
  lift: string;
  current_week: number;
  selected_weeks: number;
};

export default function WeeklyWorkoutPlan() {
  const { programId } = useLocalSearchParams<{ programId: string }>();
  const [program, setProgram] = useState<ProgramSummary | null>(null);
  const [days, setDays] = useState<WorkoutDay[]>([]);
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [loading, setLoading] = useState(true);

  // Reload the saved schedule whenever this screen becomes active.
  useFocusEffect(
    useCallback(() => {
      let active = true;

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
          const workoutDays =
            savedDays.length === 7
              ? savedDays
              : createDefaultSplit(loadedProgram.lift);

          if (active) {
            setProgram(loadedProgram);
            setSelectedWeek(
              Math.min(
                Math.max(loadedProgram.current_week, 1),
                loadedProgram.selected_weeks
              )
            );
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
    }, [programId])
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
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const workoutCount = days.filter(
    (day) => day.primary_session !== null || day.muscle_groups.length > 0
  ).length;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
    >
      <TouchableOpacity onPress={() => router.back()}>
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

      <Text style={styles.sectionTitle}>Your Workouts</Text>

      {days.map((day) => {
        const isRestDay =
          day.primary_session === null && day.muscle_groups.length === 0;

        return (
          <TouchableOpacity
            key={day.day_of_week}
            style={styles.dayCard}
            onPress={() => handleSelectDay(day)}
            disabled={isRestDay}
          >
            <View style={styles.dayInfo}>
              <Text style={styles.dayName}>{WEEKDAYS[day.day_of_week]}</Text>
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
              <Text style={styles.statusText}>
                {isRestDay ? "Rest" : "Not Started"}
              </Text>
              {!isRestDay && <Text style={styles.chevron}>›</Text>}
            </View>
          </TouchableOpacity>
        );
      })}

      <Text style={styles.footerText}>
        Completed workout indicators will appear here once workout logging is enabled.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#111111" },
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
  backText: { color: "#3478f6", fontSize: 18, marginBottom: 25 },
  title: { color: "#ffffff", fontSize: 30, fontWeight: "bold" },
  subtitle: { color: "#aaaaaa", fontSize: 16, marginTop: 8 },
  description: {
    color: "#888888",
    fontSize: 14,
    marginTop: 8,
    marginBottom: 25,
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
  weekArrow: { paddingHorizontal: 14, paddingVertical: 5 },
  arrowText: { color: "#3478f6", fontSize: 32 },
  disabled: { color: "#555555" },
  weekInfo: { alignItems: "center" },
  weekTitle: { color: "#ffffff", fontSize: 20, fontWeight: "bold" },
  weekSubtitle: { color: "#aaaaaa", fontSize: 13, marginTop: 4 },
  summaryCard: {
    backgroundColor: "#222222",
    padding: 18,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  summaryLabel: { color: "#ffffff", fontSize: 15, fontWeight: "600" },
  summaryValue: { color: "#3478f6", fontSize: 18, fontWeight: "bold" },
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
  dayInfo: { flex: 1 },
  dayName: { color: "#aaaaaa", fontSize: 13, marginBottom: 5 },
  workoutName: { color: "#ffffff", fontSize: 17, fontWeight: "600" },
  primaryLabel: { color: "#3478f6", fontSize: 13, marginTop: 5 },
  statusContainer: { flexDirection: "row", alignItems: "center", gap: 10 },
  statusText: { color: "#aaaaaa", fontSize: 12 },
  chevron: { color: "#888888", fontSize: 28 },
  footerText: {
    color: "#888888",
    fontSize: 13,
    textAlign: "center",
    marginTop: 24,
    lineHeight: 19,
  },
  emptyText: { color: "#ffffff", fontSize: 16, marginBottom: 20 },
});
