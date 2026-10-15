
import { router, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert, Modal, ScrollView,
    StyleSheet,
    Text, TextInput, TouchableOpacity,
    View
} from "react-native";

import { API_URL } from "../../../../../../constants/api";
import {
    createDefaultSplit,
    normalizeWorkoutDay,
    WEEKDAYS,
    type WorkoutDay
} from "../../../../../../utils/workoutSplit";

import {
    EXERCISE_LIBRARY,
    EXERCISE_MUSCLE_GROUPS,
    type Exercise
} from "../../../../../../utils/exerciseLibrary";

import ExerciseSetLogger from "../../../../../../components/ExerciseSetLogger";


type ProgramSummary = { lift: string; selected_weeks: number };

const DEFAULT_CATEGORIES = [
  {
    title: "Secondary Lifts",
    description:
      "Additional compound movements that support your primary lift, such as incline or decline bench press.",
  },
  {
    title: "Accessory Work",
    description:
      "Lighter or isolated exercises that target specific muscles, such as chest flyes.",
  },
  {
    title: "Additional Muscle Groups",
    description: "Exercises for other muscle groups you want to train today.",
  },
];

export default function IndividualWorkout() {
  const { programId, week, day } = useLocalSearchParams<{
    programId: string;
    week: string;
    day: string;
  }>();

  const [program, setProgram] = useState<ProgramSummary | null>(null);
  const [workoutDay, setWorkoutDay] = useState<WorkoutDay | null>(null);
  const [loading, setLoading] = useState(true);

  // Store exercises added to each optional workout category.
    const [categoryExercises, setCategoryExercises] = useState<
    Record<string, Exercise[]>
    >({});

    // Control the exercise selection window.
    const [exerciseModalVisible, setExerciseModalVisible] = useState(false);
    const [activeCategory, setActiveCategory] = useState("");
    const [selectedMuscleGroup, setSelectedMuscleGroup] = useState("All");
    const [searchText, setSearchText] = useState("");
    const [customExerciseName, setCustomExerciseName] = useState("");

  useEffect(() => {
    let active = true;

    async function loadWorkout() {
      try {
        const dayIndex = Number(day);

        if (
          !programId ||
          !Number.isInteger(dayIndex) ||
          dayIndex < 0 ||
          dayIndex > 6
        ) {
          throw new Error("Invalid workout day.");
        }

        const token = await SecureStore.getItemAsync("access_token");

        if (!token) {
          router.replace("/sign-in");
          return;
        }

        const headers = { Authorization: `Bearer ${token}` };

        const [programResponse, splitResponse] = await Promise.all([
          fetch(`${API_URL}/programs/${programId}`, { headers }),
          fetch(`${API_URL}/programs/${programId}/workout-split`, {
            headers,
          }),
        ]);

        if (!programResponse.ok || !splitResponse.ok) {
          throw new Error("Unable to load workout.");
        }

        const loadedProgram: ProgramSummary =
          await programResponse.json();

        const savedDays: WorkoutDay[] = await splitResponse.json();

        const workoutDays =
          savedDays.length === 7
            ? savedDays
            : createDefaultSplit(loadedProgram.lift);

        const selectedDay = workoutDays
          .map((item) =>
            normalizeWorkoutDay(item, loadedProgram.lift)
          )
          .find((item) => item.day_of_week === dayIndex);

        if (!selectedDay) {
          throw new Error("Workout day not found.");
        }

        if (active) {
          setProgram(loadedProgram);
          setWorkoutDay(selectedDay);
        }
      } catch (error) {
        if (active) {
          Alert.alert(
            "Error",
            error instanceof Error
              ? error.message
              : "Unable to load workout."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadWorkout();

    return () => {
      active = false;
    };
  }, [programId, day]);

  // Open the exercise selector for a specific category.
function openExerciseSelector(categoryTitle: string) {
  setActiveCategory(categoryTitle);
  setSelectedMuscleGroup("All");
  setSearchText("");
  setCustomExerciseName("");
  setExerciseModalVisible(true);
}

// Add the selected exercise to its category.
function addExercise(exercise: Exercise) {
  setCategoryExercises((current) => ({
    ...current,
    [activeCategory]: [
      ...(current[activeCategory] || []),
      exercise,
    ],
  }));

  setExerciseModalVisible(false);
}

// Create and add a custom exercise.
function addCustomExercise() {
  const name = customExerciseName.trim();

  if (!name) {
    Alert.alert("Missing Name", "Enter an exercise name.");
    return;
  }

  const customExercise: Exercise = {
    id: `custom-${Date.now()}`,
    name,
    muscleGroup: "Custom",
  };

  addExercise(customExercise);
}

// Remove an exercise from its category.
function removeExercise(categoryTitle: string, exerciseIndex: number) {
  setCategoryExercises((current) => ({
    ...current,
    [categoryTitle]: (current[categoryTitle] || []).filter(
      (_, index) => index !== exerciseIndex
    ),
  }));
}

// Filter exercises by muscle group and search text.
const filteredExercises = EXERCISE_LIBRARY.filter((exercise) => {
  const matchesMuscleGroup =
    selectedMuscleGroup === "All" ||
    exercise.muscleGroup === selectedMuscleGroup;

  const matchesSearch = exercise.name
    .toLowerCase()
    .includes(searchText.toLowerCase());

  return matchesMuscleGroup && matchesSearch;
});

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#3478f6" />
      </View>
    );
  }

  if (!program || !workoutDay) {
    return (
      <View style={styles.centered}>
        <Text style={styles.description}>
          Unable to load this workout.
        </Text>

        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.link}>‹ Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isPrimary = workoutDay.primary_session !== null;

  return (
    <>
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <TouchableOpacity onPress={() => router.back()}>
        <Text style={styles.back}>‹ Weekly Workout Plan</Text>
      </TouchableOpacity>

      <Text style={styles.eyebrow}>
        WEEK {week} ·{" "}
        {WEEKDAYS[workoutDay.day_of_week].toUpperCase()}
      </Text>

      <Text style={styles.title}>
        {workoutDay.workout_name}
      </Text>

      <Text style={styles.description}>
        Your workout categories and exercises will appear here.
        Exercise logging is coming next.
      </Text>

      {/* Required primary lift category. */}
      {isPrimary && (
        <View
          style={[styles.category, styles.primaryCategory]}
        >
          <View style={styles.categoryHeader}>
            <Text style={styles.primaryTitle}>
              1. Primary Lift
            </Text>

            <Text style={styles.locked}>Required</Text>
          </View>

          <ExerciseSetLogger
            exerciseName={program.lift}
            isPrimary
            />

          <Text style={styles.description}>
            Primary Session {workoutDay.primary_session} ·
            Working-set target: 1–2 RIR
          </Text>

          <Text style={styles.hint}>
            Set-by-set weight, reps, RIR, and warm-up tracking
            will be added next.
          </Text>
        </View>
      )}

      
    {/* Default workout categories. */}
    {DEFAULT_CATEGORIES.map((category, index) => (
    <View style={styles.category} key={category.title}>
        <Text style={styles.categoryTitle}>
        {index + (isPrimary ? 2 : 1)}. {category.title}
        </Text>

        <Text style={styles.description}>
        {category.description}
        </Text>

        {/* Exercises added to this category. */}
        {(categoryExercises[category.title] || []).map(
        (exercise, exerciseIndex) => (
            <View
            key={`${exercise.id}-${exerciseIndex}`}
            style={styles.exerciseRow}
            >
            <View style={styles.exerciseInfo}>
                <ExerciseSetLogger exerciseName={exercise.name} />

                <Text style={styles.exerciseMuscleGroup}>
                {exercise.muscleGroup}
                </Text>
            </View>

            <TouchableOpacity
                onPress={() =>
                removeExercise(category.title, exerciseIndex)
                }
            >
                <Text style={styles.removeExerciseText}>Remove</Text>
            </TouchableOpacity>
            </View>
        )
        )}

        <TouchableOpacity
        style={styles.addExerciseButton}
        onPress={() => openExerciseSelector(category.title)}
        >
        <Text style={styles.addExerciseText}>+ Add Exercise</Text>
        </TouchableOpacity>
    </View>
    ))}


      {/* Muscle groups from the weekly workout schedule. */}
      {workoutDay.muscle_groups.length > 0 && (
        <Text style={styles.muscleGroups}>
          Scheduled muscle groups:{" "}
          {workoutDay.muscle_groups.join(", ")}
        </Text>
      )}

      <Text style={styles.footer}>
        Category editing, exercise selection, and Finish Workout
        will be enabled with workout logging.
      </Text>
    </ScrollView>


        {/* Exercise selection window. */}
        <Modal
        visible={exerciseModalVisible}
        animationType="slide"
        onRequestClose={() => setExerciseModalVisible(false)}
        >
        <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add Exercise</Text>

            <TouchableOpacity
                onPress={() => setExerciseModalVisible(false)}
            >
                <Text style={styles.modalClose}>Close</Text>
            </TouchableOpacity>
            </View>

            <TextInput
            style={styles.searchInput}
            placeholder="Search exercises..."
            placeholderTextColor="#777777"
            value={searchText}
            onChangeText={setSearchText}
            />

            {/* Muscle group filters. */}
            <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.muscleGroupScroll}
            >
            {["All", ...EXERCISE_MUSCLE_GROUPS].map((group) => (
                <TouchableOpacity
                key={group}
                style={[
                    styles.muscleGroupButton,
                    selectedMuscleGroup === group &&
                    styles.selectedMuscleGroupButton,
                ]}
                onPress={() => setSelectedMuscleGroup(group)}
                >
                <Text style={styles.muscleGroupText}>{group}</Text>
                </TouchableOpacity>
            ))}
            </ScrollView>

            {/* Available exercises. */}
            <ScrollView style={styles.exerciseList}>
            {filteredExercises.map((exercise) => (
                <TouchableOpacity
                key={exercise.id}
                style={styles.exerciseOption}
                onPress={() => addExercise(exercise)}
                >
                <Text style={styles.selectedExerciseName}>
                    {exercise.name}
                </Text>

                <Text style={styles.exerciseMuscleGroup}>
                    {exercise.muscleGroup}
                </Text>
                </TouchableOpacity>
            ))}

            {filteredExercises.length === 0 && (
                <Text style={styles.description}>
                No matching exercises found.
                </Text>
            )}
            </ScrollView>

            {/* Custom exercise entry. */}
            <View style={styles.customExerciseSection}>
            <Text style={styles.categoryTitle}>Custom Exercise</Text>

            <TextInput
                style={styles.searchInput}
                placeholder="Enter exercise name"
                placeholderTextColor="#777777"
                value={customExerciseName}
                onChangeText={setCustomExerciseName}
            />

            <TouchableOpacity
                style={styles.addExerciseButton}
                onPress={addCustomExercise}
            >
                <Text style={styles.addExerciseText}>
                + Add Custom Exercise
                </Text>
            </TouchableOpacity>
            </View>
        </View>
        </Modal>
    </>
    );

}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#111111",
  },

  content: {
    paddingHorizontal: 24,
    paddingTop: 65,
    paddingBottom: 50,
  },

  centered: {
    flex: 1,
    backgroundColor: "#111111",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },

  back: {
    color: "#3478f6",
    fontSize: 18,
    marginBottom: 28,
  },

  eyebrow: {
    color: "#aaaaaa",
    fontSize: 12,
    marginBottom: 8,
  },

  title: {
    color: "#ffffff",
    fontSize: 29,
    fontWeight: "bold",
    marginBottom: 10,
  },

  description: {
    color: "#aaaaaa",
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },

  category: {
    backgroundColor: "#222222",
    padding: 20,
    borderRadius: 14,
    marginTop: 14,
  },

  primaryCategory: {
    backgroundColor: "#1c2b42",
  },

  categoryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  primaryTitle: {
    color: "#80aaff",
    fontSize: 19,
    fontWeight: "bold",
  },

  locked: {
    color: "#80aaff",
    fontSize: 12,
  },

  exerciseName: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "600",
    marginTop: 20,
  },

  categoryTitle: {
    color: "#ffffff",
    fontSize: 19,
    fontWeight: "bold",
  },

  hint: {
    color: "#80aaff",
    fontSize: 13,
    marginTop: 16,
  },

  muscleGroups: {
    color: "#aaaaaa",
    fontSize: 13,
    marginTop: 24,
  },

  footer: {
    color: "#777777",
    fontSize: 12,
    textAlign: "center",
    marginTop: 28,
    lineHeight: 19,
  },

  link: {
    color: "#3478f6",
    fontSize: 16,
    marginTop: 15,
  },


    exerciseRow: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#333333",
    },

    exerciseInfo: {
    width: "100%",
    },

  selectedExerciseName: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },

  exerciseMuscleGroup: {
    color: "#888888",
    fontSize: 12,
    marginTop: 4,
  },

  removeExerciseText: {
    color: "#ff5c5c",
    fontSize: 13,
    marginLeft: 12,
  },

  addExerciseButton: {
    backgroundColor: "#303a50",
    borderRadius: 10,
    padding: 14,
    alignItems: "center",
    marginTop: 16,
  },

  addExerciseText: {
    color: "#80aaff",
    fontSize: 15,
    fontWeight: "600",
  },

  modalContainer: {
    flex: 1,
    backgroundColor: "#111111",
    paddingHorizontal: 20,
    paddingTop: 65,
  },

  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
  },

  modalTitle: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "bold",
  },

  modalClose: {
    color: "#3478f6",
    fontSize: 16,
  },

  searchInput: {
    backgroundColor: "#222222",
    color: "#ffffff",
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    marginBottom: 15,
  },

  muscleGroupScroll: {
    flexGrow: 0,
    marginBottom: 18,
  },

  muscleGroupButton: {
    backgroundColor: "#333333",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginRight: 8,
  },

  selectedMuscleGroupButton: {
    backgroundColor: "#3478f6",
  },

  muscleGroupText: {
    color: "#ffffff",
    fontSize: 13,
  },

  exerciseList: {
    flex: 1,
  },

  exerciseOption: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#333333",
  },

  customExerciseSection: {
    borderTopWidth: 1,
    borderTopColor: "#333333",
    paddingTop: 18,
    paddingBottom: 25,
  },

});
