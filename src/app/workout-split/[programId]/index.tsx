import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useCallback, useRef, useState } from "react";

import {
  ActivityIndicator,
  Alert, PanResponder, ScrollView, StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";

import { API_URL } from "../../../constants/api";
import { calendarProgramWeek, formatProgramDate, scheduledWorkoutDate } from "../../../utils/programCalendar";
import {
  assignPrimarySessions,
  createDefaultSplit,
  hasAdjacentPrimaryDays,
  hasValidPrimarySessions,
  normalizeWorkoutDay,
  WEEKDAYS,
  WorkoutDay
} from "../../../utils/workoutSplit";

export default function WorkoutSplitOverview() {
  type DraggableWorkoutDay = WorkoutDay & {
    dragId: string;
  };

  const { programId } = useLocalSearchParams<{ programId: string }>();

  const [lift, setLift] = useState("");
  const [startDate, setStartDate] = useState("");
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [totalWeeks, setTotalWeeks] = useState(1);
  const [days, setDays] = useState<DraggableWorkoutDay[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // All seven cards use the same height and spacing.
  const rowHeight = 118;
  const [dragState, setDragState] = useState<{ from: number; to: number; offset: number } | null>(null);
  const dragRef = useRef<typeof dragState>(null);

  // Keep the gesture callbacks current without replacing an active responder.
  const dragHandlers = useRef({
    begin: (index: number) => {},
    move: (dy: number) => {},
    end: (cancelled: boolean) => {},
  });
  const responders = useRef<ReturnType<typeof PanResponder.create>[]>([]);

  if (responders.current.length === 0) {
    responders.current = Array.from({ length: 7 }, (_, index) => PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => dragHandlers.current.begin(index),
      onPanResponderMove: (_, gesture) => dragHandlers.current.move(gesture.dy),
      onPanResponderRelease: () => dragHandlers.current.end(false),
      onPanResponderTerminate: () => dragHandlers.current.end(true),
      onPanResponderTerminationRequest: () => false,
    }));
  }

  // Keep track of the latest saved schedule and active save requests.
  const savedDaysRef = useRef<DraggableWorkoutDay[]>([]);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingSavesRef = useRef(0);

  // Reload the workout split whenever this screen comes into focus.
  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function loadWorkoutSplit() {
        if (!programId) {
          Alert.alert("Error", "Program ID is missing.");
          return;
        }

        try {
          setLoading(true);

          const token = await SecureStore.getItemAsync("access_token");

          // Get the program to determine its primary lift.
          const programResponse = await fetch(
            `${API_URL}/programs/${programId}`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );

          if (!programResponse.ok) {
            throw new Error("Unable to load program.");
          }

          const program = await programResponse.json();

          // Load the saved weekly workout split.
          const splitResponse = await fetch(
            `${API_URL}/programs/${programId}/workout-split`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );

          if (!splitResponse.ok) {
            throw new Error("Unable to load workout split.");
          }

          const savedDays: WorkoutDay[] = await splitResponse.json();

          if (active) {
            setLift(program.lift);
            setStartDate(program.start_date);
            setTotalWeeks(program.selected_weeks);
            setSelectedWeek(calendarProgramWeek(program.start_date, program.selected_weeks));

            // Use the saved split, or generate a default for new programs.
            const workoutDays =
              savedDays.length === 7
                ? savedDays
                : createDefaultSplit(program.lift);

            // Prepare the schedule with stable drag IDs.
            const loadedDays = [...workoutDays]
              .sort((a, b) => a.day_of_week - b.day_of_week)
              .map((day, index) => ({
              ...normalizeWorkoutDay(day, program.lift),
              dragId: `workout-${index}`,
            }));

            setDays(loadedDays);

            // Keep a copy for restoring the schedule if saving fails.
            savedDaysRef.current = loadedDays;
          }
        } catch (error) {
          if (active) {
            Alert.alert(
              "Error",
              error instanceof Error
                ? error.message
                : "Unable to load workout split."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      loadWorkoutSplit();

      return () => {
        active = false;
      };
    }, [programId])
  );

  // Open the separate editing screen for the selected weekday.
  function handleEditDay(dayOfWeek: number) {
    // Wait until the latest schedule has been saved.
    if (pendingSavesRef.current > 0) {
      Alert.alert(
        "Saving Schedule",
        "Please wait for your schedule to finish saving."
      );
      return;
    }

    router.push({
      pathname: "/workout-split/[programId]/day/[day]",
      params: {
        programId,
        day: String(dayOfWeek),
      },
    });
  }

  // Save the weekly schedule without navigating away.
  async function autoSaveSplit(updatedDays: DraggableWorkoutDay[]) {
    if (!hasValidPrimarySessions(updatedDays)) {
      throw new Error("The schedule must contain primary sessions A, B, and C.");
    }

    const token = await SecureStore.getItemAsync("access_token");

    // Remove frontend-only drag IDs before sending to FastAPI.
    const cleanedDays = updatedDays.map((day) => ({
      day_of_week: day.day_of_week,
      workout_name: day.workout_name,
      muscle_groups: day.muscle_groups,
      primary_session: day.primary_session,
    }));

    const response = await fetch(
      `${API_URL}/programs/${programId}/workout-split`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ days: cleanedDays }),
      }
    );

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));

      throw new Error(
        typeof data.detail === "string"
          ? data.detail
          : "Unable to save workout split."
      );
    }
  }

  // Rearrange workouts, update weekdays, and automatically save.
  function handleReorder(reorderedDays: DraggableWorkoutDay[]) {
    // Assign each workout its new weekday.
    const updatedDays = reorderedDays.map((day, index) => ({
      ...day,
      day_of_week: index,
    }));

    // Automatically reassign A, B, and C in weekday order.
    const assignedDays = assignPrimarySessions(updatedDays, lift);

    // Preserve each workout's stable drag ID.
    const newDays = assignedDays.map((day, index) => ({
      ...day,
      dragId: updatedDays[index].dragId,
    }));

    // Immediately update the screen.
    setDays(newDays);

    // Queue saves so multiple drags cannot save out of order.
    pendingSavesRef.current += 1;
    setSaving(true);

    const saveOperation = saveQueueRef.current
      .catch(() => {
        // Allow subsequent saves even if an earlier request failed.
      })
      .then(async () => {
        await autoSaveSplit(newDays);
        savedDaysRef.current = newDays;
      })
      .catch((error) => {
        // Only restore the previous schedule if this is the latest save.
        if (pendingSavesRef.current === 1) {
          setDays(savedDaysRef.current);
        }

        Alert.alert(
          "Unable to Save Schedule",
          error instanceof Error
            ? error.message
            : "Your schedule could not be saved."
        );
      })
      .finally(() => {
        pendingSavesRef.current -= 1;

        if (pendingSavesRef.current === 0) {
          setSaving(false);
        }
      });

    saveQueueRef.current = saveOperation;
  }

  // Save the complete weekly schedule.
  async function handleSaveSplit() {
    if (saving || pendingSavesRef.current > 0) {
      Alert.alert("Saving Schedule", "Please wait for the latest changes to finish saving.");
      return;
    }

    if (!hasValidPrimarySessions(days)) {
      Alert.alert(
        "Incomplete Workout Split",
        "You must have exactly one primary session A, B, and C."
      );
      return;
    }

    try {
      setSaving(true);

      const token = await SecureStore.getItemAsync("access_token");

      // Automatically assign primary sessions before saving.
      const assignedDays = assignPrimarySessions(days, lift);

      // Remove frontend-only drag IDs.
      const cleanedDays = assignedDays.map((day) => ({
        day_of_week: day.day_of_week,
        workout_name: day.workout_name,
        muscle_groups: day.muscle_groups,
        primary_session: day.primary_session,
      }));

      const response = await fetch(
        `${API_URL}/programs/${programId}/workout-split`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            days: cleanedDays,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : "Unable to save workout split."
        );
      }

      router.replace({
        pathname: "/workout-plan/[programId]",
        params: { programId },
      });
    } catch (error) {
      Alert.alert(
        "Error",
        error instanceof Error
          ? error.message
          : "Unable to save workout split."
      );
    } finally {
      setSaving(false);
    }
  }

  // Move cards visually without changing the scroll position or saved schedule.
  dragHandlers.current = {
    begin(index) {
      if (saving || pendingSavesRef.current > 0 || dragRef.current) return;
      const next = { from: index, to: index, offset: 0 };
      dragRef.current = next;
      setDragState(next);
    },

    move(dy) {
      const current = dragRef.current;
      if (!current) return;

      const offset = Math.max(-current.from * rowHeight,
        Math.min((days.length - 1 - current.from) * rowHeight, dy));
      const to = Math.round(current.from + offset / rowHeight);
      const next = { ...current, offset, to };
      dragRef.current = next;
      setDragState(next);
    },

    end(cancelled) {
      const current = dragRef.current;
      dragRef.current = null;
      setDragState(null);
      if (!current || cancelled || current.from === current.to) return;

      const reordered = [...days];
      const [moved] = reordered.splice(current.from, 1);
      reordered.splice(current.to, 0, moved);
      handleReorder(reordered);
    },
  };

  function cardOffset(index: number) {
    if (!dragState) return 0;
    const { from, to, offset } = dragState;
    if (index === from) return offset;
    if (from < index && index <= to) return -rowHeight;
    if (to <= index && index < from) return rowHeight;
    return 0;
  }

  // Display a loading indicator while fetching the schedule.
  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3478f6" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      scrollEnabled={dragState === null}
      bounces={false}
      removeClippedSubviews={false}
    >

            <TouchableOpacity onPress={() => programId ? router.replace({ pathname: "/program/[id]", params: { id: String(programId) } }) : router.replace("/programs")}>
              <Text style={styles.backText}>‹ Back</Text>
            </TouchableOpacity>

            <Text style={styles.title}>Weekly Workout Split</Text>

            <Text style={styles.subtitle}>
              {lift} Progression
            </Text>

            <Text style={styles.description}>
              Tap a workout to customize it, or drag the
              handle to rearrange your weekly schedule.
              Changes are saved automatically.
            </Text>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>
                Primary Lift Sessions
              </Text>

              <Text style={styles.summaryValue}>
                {days.filter(
                  (day) => day.primary_session !== null
                ).length} / 3
              </Text>
            </View>

            {/* Select the week and display its scheduled dates. */}
            <View style={styles.weekNavigation}>
              <TouchableOpacity onPress={() => setSelectedWeek((week) => Math.max(1, week - 1))} disabled={selectedWeek === 1}>
                <Text style={[styles.weekArrow, selectedWeek === 1 && styles.weekArrowDisabled]}>‹</Text>
              </TouchableOpacity>
              <View style={{ alignItems: "center" }}>
                <Text style={styles.weekHeading}>Week {selectedWeek} of {totalWeeks}</Text>
                {startDate ? <Text style={styles.weekDates}>{formatProgramDate(scheduledWorkoutDate(startDate, selectedWeek, 0))} – {formatProgramDate(scheduledWorkoutDate(startDate, selectedWeek, 6))}</Text> : null}
              </View>
              <TouchableOpacity onPress={() => setSelectedWeek((week) => Math.min(totalWeeks, week + 1))} disabled={selectedWeek === totalWeeks}>
                <Text style={[styles.weekArrow, selectedWeek === totalWeeks && styles.weekArrowDisabled]}>›</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionTitle}>
              Your Weekly Schedule
            </Text>
      <View>
        {days.map((item, index) => {
          const isActive = dragState?.from === index;
          return (
          <View
            key={item.dragId}
            style={[
              styles.dayCard,
              { transform: [{ translateY: cardOffset(index) }], zIndex: isActive ? 10 : 0 },
              isActive && styles.draggingCard,
            ]}
          >
            <TouchableOpacity
              style={styles.dayInfo}
              onPress={() => handleEditDay(item.day_of_week)}
              disabled={dragState !== null}
            >
              <Text style={styles.dayName} numberOfLines={1}>
                {WEEKDAYS[item.day_of_week]}{startDate ? ` ${formatProgramDate(scheduledWorkoutDate(startDate, selectedWeek, item.day_of_week))}` : ""}
              </Text>

              <Text style={styles.workoutName} numberOfLines={1}>
                {item.workout_name}
              </Text>

              {/* Reserve the same space on every card so dragging does not change row height. */}
              <Text style={styles.primaryLabel} numberOfLines={1}>
                {item.primary_session !== null
                  ? `Primary Session ${item.primary_session}`
                  : " "}
              </Text>
            </TouchableOpacity>

            <View style={styles.dragHandle} {...responders.current[index].panHandlers}>
              <Text style={styles.dragIcon}>☰</Text>
            </View>
          </View>
          );
        })}
      </View>

            {/* Warn the user when primary sessions are on consecutive days. */}
            {hasAdjacentPrimaryDays(days) && (
              <View style={styles.warningCard}>
                <Text style={styles.warningText}>
                  Recovery Warning: Two primary lift sessions are
                  scheduled on consecutive days. Consider allowing
                  at least one day between them.
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={{ backgroundColor: "#3478f6", padding: 17, borderRadius: 12, alignItems: "center", marginTop: 22 }}
              onPress={() => void handleSaveSplit()}
              disabled={dragState !== null || saving || pendingSavesRef.current > 0}
            >
              <Text style={{ color: "#fff", fontWeight: "bold", fontSize: 17 }}>
                {saving || pendingSavesRef.current > 0 ? "Saving..." : "Save Program"}
              </Text>
            </TouchableOpacity>

            <View style={styles.saveStatusContainer}>
              {saving ? (
                <>
                  <ActivityIndicator size="small" color="#3478f6" />
                  <Text style={styles.saveStatusText}>
                    Saving schedule...
                  </Text>
                </>
              ) : (
                <Text style={styles.saveStatusText}>
                  Schedule saved automatically after rearranging.
                </Text>
              )}
            </View>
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
    // Keep the border and row dimensions unchanged during dragging.
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "#222222",
    padding: 18,
    height: 108,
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

  chevron: {
    color: "#888888",
    fontSize: 28,
    marginLeft: 10,
  },

  warningCard: {
    backgroundColor: "#332a1c",
    padding: 15,
    borderRadius: 10,
    marginTop: 20,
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
    marginTop: 30,
  },

  saveButtonDisabled: {
    opacity: 0.5,
  },

  saveButtonText: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "bold",
  },

  // Highlight the workout currently being dragged.
  draggingCard: {
    backgroundColor: "#303a50",
    borderColor: "#3478f6",
  },

  // Handle used to drag a workout to another day.
  dragHandle: {
    paddingHorizontal: 15,
    paddingVertical: 12,
    justifyContent: "center",
    alignItems: "center",
  },

  weekNavigation: {
    backgroundColor: "#222222",
    borderRadius: 12,
    padding: 14,
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  weekArrow: {
    color: "#3478f6",
    fontSize: 32,
    paddingHorizontal: 12,
  },

  weekArrowDisabled: {
    color: "#555555",
  },

  weekHeading: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "bold",
  },

  weekDates: {
    color: "#aaaaaa",
    fontSize: 12,
    marginTop: 4,
  },

  dragIcon: {
    color: "#888888",
    fontSize: 24,
    fontWeight: "bold",
  },

  // Display the automatic save status.
  saveStatusContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    marginTop: 30,
    marginBottom: 15,
  },

  saveStatusText: {
    color: "#aaaaaa",
    fontSize: 14,
  },
});
