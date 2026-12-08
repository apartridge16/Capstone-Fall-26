import { router, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";

import { API_URL } from "../../../../constants/api";

import {
  assignPrimarySessions,
  createDefaultSplit,
  getPrimaryMuscleGroup,
  getSelectableMuscleGroups,
  hasAdjacentPrimaryDays,
  hasValidPrimarySessions,
  normalizeWorkoutDay,
  WEEKDAYS,
  type MuscleGroup,
  type WorkoutDay
} from "../../../../utils/workoutSplit";

export default function EditWorkoutDay() {
  const { programId, day } = useLocalSearchParams<{
    programId: string;
    day: string;
  }>();

  const dayNumber = Number(day);

  const [lift, setLift] = useState("");
  const [days, setDays] = useState<WorkoutDay[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Find the selected workout and its available muscle groups.
  const selectedDay = days.find(
    (workoutDay) => workoutDay.day_of_week === dayNumber
  );

  const primaryGroup = lift ? getPrimaryMuscleGroup(lift) : null;
  const selectableGroups = lift ? getSelectableMuscleGroups(lift) : [];

  // Load the program and its complete weekly workout split.
  useEffect(() => {
    let active = true;

    async function loadDay() {
      if (!programId || !Number.isInteger(dayNumber) ||
          dayNumber < 0 || dayNumber > 6) {
        Alert.alert("Error", "Invalid workout day.");
        programId ? router.replace({ pathname: "/workout-split/[programId]", params: { programId: String(programId) } }) : router.replace("/programs");
        return;
      }

      try {
        const token = await SecureStore.getItemAsync("access_token");

        if (!token) {
          throw new Error("Please sign in again.");
        }

        const headers = {
          Authorization: `Bearer ${token}`,
        };

        // Get the primary lift for this program.
        const programResponse = await fetch(
          `${API_URL}/programs/${programId}`,
          { headers }
        );

        if (!programResponse.ok) {
          throw new Error("Unable to load program.");
        }

        const program = await programResponse.json();

        // Load the saved weekly schedule.
        const splitResponse = await fetch(
          `${API_URL}/programs/${programId}/workout-split`,
          { headers }
        );

        if (!splitResponse.ok) {
          throw new Error("Unable to load workout split.");
        }

        const savedDays: WorkoutDay[] = await splitResponse.json();

        if (active) {
          setLift(program.lift);

          // Generate a default split if a complete schedule has not been saved.
          const workoutDays =
            savedDays.length === 7
              ? savedDays
              : createDefaultSplit(program.lift);

          setDays(
            workoutDays.map((workoutDay) =>
              normalizeWorkoutDay(workoutDay, program.lift)
            )
          );
        }
      } catch (error) {
        if (active) {
          Alert.alert(
            "Error",
            error instanceof Error
              ? error.message
              : "Unable to load workout day."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadDay();

    return () => {
      active = false;
    };
  }, [programId, dayNumber]);

  // Update a workout day and regenerate its workout name.
  function updateDay(
    currentDays: WorkoutDay[],
    targetDay: number,
    changes: Partial<WorkoutDay>
  ): WorkoutDay[] {
    return currentDays.map((workoutDay) => {
      if (workoutDay.day_of_week !== targetDay) {
        return workoutDay;
      }

      return normalizeWorkoutDay(
        { ...workoutDay, ...changes },
        lift
      );
    });
  }

  // Add or remove an optional muscle group.
  function toggleMuscleGroup(group: MuscleGroup) {
    if (!selectedDay || !lift) return;

    const currentGroups = selectedDay.muscle_groups;

    const updatedGroups = currentGroups.includes(group)
      ? currentGroups.filter((item) => item !== group)
      : [...currentGroups, group];

    setDays(
      updateDay(days, dayNumber, {
        muscle_groups: updatedGroups,
      })
    );
  }

  // Set a non-primary day as a rest day.
  function setRestDay() {
    if (!selectedDay) return;

    if (selectedDay.primary_session !== null) {
      Alert.alert(
        "Primary Session Required",
        "Move this primary session to another day before making this a rest day."
      );
      return;
    }

    setDays(
      updateDay(days, dayNumber, {
        muscle_groups: [],
        primary_session: null,
      })
    );
  }

  // Save all seven days so session moves are saved together.
  async function handleSaveDay() {
    if (!hasValidPrimarySessions(days)) {
      Alert.alert(
        "Invalid Workout Split",
        "Your schedule must contain exactly one A, B, and C session."
      );
      return;
    }

    try {
      setSaving(true);

      const token = await SecureStore.getItemAsync("access_token");

      if (!token) {
        throw new Error("Please sign in again.");
      }

      const response = await fetch(
        `${API_URL}/programs/${programId}/workout-split`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            days: assignPrimarySessions(days, lift),
            }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : "Unable to save workout day."
        );
      }

      programId ? router.replace({ pathname: "/workout-split/[programId]", params: { programId: String(programId) } }) : router.replace("/programs");
    } catch (error) {
      Alert.alert(
        "Error",
        error instanceof Error
          ? error.message
          : "Unable to save workout day."
      );
    } finally {
      setSaving(false);
    }
  }

  // Display the loading indicator or an error if the day is unavailable.
  if (loading || !selectedDay || !primaryGroup) {
    return (
      <View style={styles.loadingContainer}>
        {loading ? (
          <ActivityIndicator size="large" color="#3478f6" />
        ) : (
          <Text style={styles.subtitle}>Unable to load workout day.</Text>
        )}
      </View>
    );
  }

  // Determine which workout options and warnings to display.
  const isPrimaryDay = selectedDay.primary_session !== null;
  const isRestDay = selectedDay.muscle_groups.length === 0;
  const recoveryWarning = hasAdjacentPrimaryDays(days);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
    >
      <TouchableOpacity onPress={() => programId ? router.replace({ pathname: "/workout-split/[programId]", params: { programId: String(programId) } }) : router.replace("/programs")}>
        <Text style={styles.backText}>‹ Weekly Split</Text>
      </TouchableOpacity>

      <Text style={styles.title}>
        Edit {WEEKDAYS[dayNumber]}
      </Text>

      <Text style={styles.subtitle}>
        Customize your workout for this day.
      </Text>

      <View style={styles.summaryCard}>
        <Text style={styles.summaryLabel}>Current Workout</Text>
        <Text style={styles.summaryName}>
          {selectedDay.workout_name}
        </Text>
      </View>

      {/* Automatically include the primary muscle group. */}
      {isPrimaryDay && (
        <View style={styles.autoGroupCard}>
          <Text style={styles.autoGroupTitle}>
            {primaryGroup} — Automatically Included
          </Text>
          <Text style={styles.autoGroupDescription}>
            Your {lift} session automatically includes {primaryGroup}.
            You can add other muscle groups below.
          </Text>
        </View>
      )}

      {/* Display the optional muscle groups. */}
      <Text style={styles.sectionTitle}>Muscle Groups</Text>

      <Text style={styles.description}>
        Select any additional muscle groups you want to train.
      </Text>

      <View style={styles.muscleContainer}>
        {selectableGroups.map((group) => {
          const selected = selectedDay.muscle_groups.includes(group);

          return (
            <TouchableOpacity
              key={group}
              style={[
                styles.muscleButton,
                selected && styles.selectedButton,
              ]}
              onPress={() => toggleMuscleGroup(group)}
            >
              <Text style={styles.buttonText}>
                {group}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Allow non-primary workouts to be changed to rest days. */}
      <Text style={styles.sectionTitle}>Rest Day</Text>

      <TouchableOpacity
        style={styles.restButton}
        onPress={setRestDay}
      >
        <Text style={styles.restButtonText}>
          Set as Rest Day
        </Text>
      </TouchableOpacity>

      {isRestDay && (
        <Text style={styles.restLabel}>
          This day is currently scheduled for rest.
        </Text>
      )}

      {/* Warn the user about consecutive primary sessions. */}
      {recoveryWarning && (
        <View style={styles.warningCard}>
          <Text style={styles.warningText}>
            Recovery Warning: Your schedule contains consecutive
            primary lift sessions. Consider allowing at least
            one day between them.
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={[
          styles.saveButton,
          saving && styles.saveButtonDisabled,
        ]}
        disabled={saving}
        onPress={handleSaveDay}
      >
        <Text style={styles.saveButtonText}>
          {saving ? "Saving..." : "Save Day"}
        </Text>
      </TouchableOpacity>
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
    color: "#888888",
    fontSize: 15,
    marginTop: 8,
    marginBottom: 25,
  },

  summaryCard: {
    backgroundColor: "#222222",
    padding: 18,
    borderRadius: 12,
  },

  summaryLabel: {
    color: "#aaaaaa",
    fontSize: 13,
    marginBottom: 8,
  },

  summaryName: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "600",
  },

  sectionTitle: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "bold",
    marginTop: 30,
    marginBottom: 10,
  },

  description: {
    color: "#888888",
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 15,
  },

  selectedButton: {
    backgroundColor: "#3478f6",
  },

  buttonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },

  autoGroupCard: {
    backgroundColor: "#1c2b42",
    padding: 16,
    borderRadius: 10,
    marginTop: 20,
  },

  autoGroupTitle: {
    color: "#80aaff",
    fontSize: 15,
    fontWeight: "600",
  },

  autoGroupDescription: {
    color: "#aaaaaa",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
  },

  muscleContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  muscleButton: {
    backgroundColor: "#333333",
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 10,
  },

  restButton: {
    backgroundColor: "#333333",
    padding: 16,
    borderRadius: 10,
    alignItems: "center",
  },

  restButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },

  restLabel: {
    color: "#aaaaaa",
    fontSize: 13,
    marginTop: 10,
  },

  warningCard: {
    backgroundColor: "#332a1c",
    padding: 15,
    borderRadius: 10,
    marginTop: 25,
  },

  warningText: {
    color: "#ffcc80",
    fontSize: 14,
    lineHeight: 20,
  },

  saveButton: {
    backgroundColor: "#3478f6",
    padding: 17,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 35,
  },

  saveButtonDisabled: {
    opacity: 0.5,
  },

  saveButtonText: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "bold",
  },
});
