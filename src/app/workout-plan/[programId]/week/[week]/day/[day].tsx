
import { router, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useRef, useState, type SetStateAction } from "react";
import {
  ActivityIndicator,
  Alert, Modal, ScrollView,
  StyleSheet,
  Text, TextInput, TouchableOpacity,
  View
} from "react-native";

import { API_URL } from "../../../../../../constants/api";
import { getTrainingPhase } from "../../../../../../utils/trainingPhases";
import { getWorkoutRecommendation } from "../../../../../../utils/workoutRecommendations";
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

import ExerciseSetLogger, { createDefaultSets, type WorkoutSet } from "../../../../../../components/ExerciseSetLogger";


type ProgramSummary = { lift: string; selected_weeks: number; starting_pr: number; template_id?: string | null };

type WorkoutCategory = {
  id: string;
  name: string;
  exercises: WorkoutEntry[];
};

type WorkoutEntry = {
  key: string;
  exercise: Exercise;
  isTargetLift: boolean;
  sets: WorkoutSet[];
};

const DEFAULT_CATEGORY_NAMES = [
  "Primary Lift",
  "Secondary Lifts",
  "Accessory Work",
  "Additional Muscle Groups",
];

function newCategory(name: string): WorkoutCategory {
  return { id: `category-${Date.now()}-${Math.random()}`, name, exercises: [] };
}

function newEntry(exercise: Exercise, isTargetLift = false, sets?: WorkoutSet[]): WorkoutEntry {
  return {
    key: `exercise-${Date.now()}-${Math.random()}`,
    exercise,
    isTargetLift,
    sets: sets ?? createDefaultSets(isTargetLift),
  };
}

type SavedWorkout = {
  status: string;
  categories?: Array<{ name: string; category_order: number }>;
  exercises: Array<{
    exercise_id: string;
    exercise_name: string;
    muscle_group: string;
    category_name: string;
    is_primary: boolean;
    exercise_order: number;
    sets: Array<{
      set_order: number;
      set_type: "warmup" | "working";
      weight: number | null;
      reps: number | null;
      rir: number | null;
      completed: boolean;
    }>;
  }>;
};

function restoreSets(sets: SavedWorkout["exercises"][number]["sets"]): WorkoutSet[] {
  return [...sets]
    .sort((a, b) => a.set_order - b.set_order)
    .map((set, index) => ({
      id: `restored-${index}-${Math.random().toString(36).slice(2)}`,
      type: set.set_type,
      weight: set.weight === null ? "" : String(set.weight),
      reps: set.reps === null ? "" : String(set.reps),
      rir: set.rir === null ? "" : String(set.rir),
      completed: set.completed,
    }));
}

export default function IndividualWorkout() {
  const { programId, week, day } = useLocalSearchParams<{
    programId: string;
    week: string;
    day: string;
  }>();

  const [program, setProgram] = useState<ProgramSummary | null>(null);
  const [workoutDay, setWorkoutDay] = useState<WorkoutDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<WorkoutCategory[]>([]);
  const [workoutStatus, setWorkoutStatus] = useState("in_progress");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [structurePending, setStructurePending] = useState(false);
  const [scopeDialogVisible, setScopeDialogVisible] = useState(false);
  const [scopeSaving, setScopeSaving] = useState(false);
  const saveLock = useRef(false);
  const changeVersion = useRef(0);
  const savedVersion = useRef(0);
  const [autoSaveError, setAutoSaveError] = useState(false);
  const [autoSavePaused, setAutoSavePaused] = useState(false);
  const sessionUrl = `${API_URL}/programs/${programId}/weeks/${week}/days/${day}/workout`;
  // Only legacy workouts use frontend suggestions. The 12-week template is server prescribed.
  const isBackendPrescribed = program?.template_id === "strength_12_week_v1" &&
    workoutDay?.primary_session != null && !(Number(week) === 12 && workoutDay.primary_session === "C");
  const recommendation = program && workoutDay && !isBackendPrescribed
    ? getWorkoutRecommendation(program.template_id, Number(week), workoutDay.primary_session, program.starting_pr, program.lift)
    : null;
  const primaryTargetRir = Number(week) <= 4 ? "3" : Number(week) <= 11 ? "2" : "4+";

  const [categoryEditorVisible, setCategoryEditorVisible] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [categoryDraft, setCategoryDraft] = useState("");
  const [exerciseModalVisible, setExerciseModalVisible] = useState(false);
  const [activeCategory, setActiveCategory] = useState("");
  const [selectedMuscleGroup, setSelectedMuscleGroup] = useState("All");
  const [searchText, setSearchText] = useState("");
  const [customExerciseName, setCustomExerciseName] = useState("");

  // Suggested values are editable and are never marked as completed.
  function suggestedSets(loadedProgram: ProgramSummary, selectedDay: WorkoutDay): WorkoutSet[] {
    const suggestion = getWorkoutRecommendation(loadedProgram.template_id, Number(week), selectedDay.primary_session, loadedProgram.starting_pr, loadedProgram.lift);
    if (!suggestion) return createDefaultSets(true);
    return suggestion.sets.map((set, index) => ({
      id: `suggested-${index}-${Math.random().toString(36).slice(2)}`,
      type: set.type,
      weight: String(set.weight),
      reps: String(set.reps),
      rir: "", // Target RIR is guidance, not a recorded measurement.
      completed: false,
    }));
  }

  function markDirty(structural = false) {
    if (structural) setStructurePending(true);
    changeVersion.current += 1;
    setAutoSavePaused(false);
    setDirty(true);
  }

  function changeEntrySets(categoryId: string, entryKey: string, updater: SetStateAction<WorkoutSet[]>) {
    setCategories(current => current.map(category =>
      category.id !== categoryId ? category : {
        ...category,
        exercises: category.exercises.map(entry =>
          entry.key !== entryKey ? entry : {
            ...entry,
            sets: typeof updater === "function" ? updater(entry.sets) : updater,
          }
        ),
      }
    ));
    markDirty();
  }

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

        const [programResponse, splitResponse, workoutResponse] = await Promise.all([
          fetch(`${API_URL}/programs/${programId}`, { headers }),
          fetch(`${API_URL}/programs/${programId}/workout-split`, {
            headers,
          }),
          fetch(sessionUrl, { headers }),
        ]);

        if (!programResponse.ok || !splitResponse.ok) {
          throw new Error("Unable to load workout.");
        }

        if (!workoutResponse.ok && workoutResponse.status !== 404) {
          throw new Error("Unable to retrieve saved workout.");
        }

        const savedWorkout: SavedWorkout | null = workoutResponse.ok
          ? await workoutResponse.json()
          : null;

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
          if (savedWorkout) {
            setWorkoutStatus(savedWorkout.status);
            const categoryNames = savedWorkout.categories?.length
              ? [...savedWorkout.categories].sort((a, b) => a.category_order - b.category_order).map(c => c.name)
              : Array.from(new Set([...DEFAULT_CATEGORY_NAMES, ...savedWorkout.exercises.map(e => e.category_name)]));
            const restored = categoryNames.map(name => newCategory(name));
            for (const exercise of [...savedWorkout.exercises].sort((a,b) => a.exercise_order - b.exercise_order)) {
              let target = restored.find(c => c.name === exercise.category_name);
              if (!target) {
                target = newCategory(exercise.category_name);
                restored.push(target);
              }
              target.exercises.push(newEntry({
                id: exercise.exercise_id,
                name: exercise.exercise_name,
                muscleGroup: exercise.muscle_group,
              }, exercise.is_primary, restoreSets(exercise.sets)));
            }
            // Older saved workouts may not have a stored primary exercise.
            if (selectedDay.primary_session !== null && !restored.some(c => c.exercises.some(e => e.isTargetLift))) {
              const lift = EXERCISE_LIBRARY.find(e => e.name === loadedProgram.lift)
                ?? { id: loadedProgram.lift.toLowerCase().replace(/\\s+/g, "-"), name: loadedProgram.lift, muscleGroup: "Primary" };
              restored[0].exercises.unshift(newEntry(lift, true));
            }
            // Apply recommendations only to untouched, blank primary sets.
            // Any entered weight/reps/RIR or completed set protects the entire exercise.
            for (const category of restored) {
              for (const entry of category.exercises) {
                if (!entry.isTargetLift || !entry.sets.length) continue;
                const untouched = entry.sets.every(s => !s.completed &&
                  s.weight === "" && s.reps === "" && s.rir === "");
                if (untouched && entry.sets.length === 6) {
                  const generated = suggestedSets(loadedProgram, selectedDay);
                  if (generated.length === 6 && generated.every((s, i) => s.type === entry.sets[i].type)) {
                    entry.sets = generated;
                  }
                }
              }
            }
            setCategories(restored);
          } else {
            setWorkoutStatus("in_progress");
            const initial = DEFAULT_CATEGORY_NAMES.map(newCategory);
            if (selectedDay.primary_session !== null && loadedProgram.template_id === "strength_12_week_v1" && !(Number(week) === 12 && selectedDay.primary_session === "C")) {
              throw new Error("Backend did not return the primary-lift prescription. Restart the backend and reload this workout.");
            }
            if (selectedDay.primary_session !== null) {
              const lift = EXERCISE_LIBRARY.find(e => e.name === loadedProgram.lift)
                ?? { id: loadedProgram.lift.toLowerCase().replace(/\\s+/g, "-"), name: loadedProgram.lift, muscleGroup: "Primary" };
              initial[0].exercises.push(newEntry(lift, true, suggestedSets(loadedProgram, selectedDay)));
            }
            setCategories(initial);
          }
          setDirty(false);
          setStructurePending(false);
          setScopeDialogVisible(false);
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
  }, [programId, week, day]);

  // Add or rename categories, preserving exercise logs.
  function openCategoryEditor(category?: WorkoutCategory) {
    setEditingCategoryId(category?.id ?? null);
    setCategoryDraft(category?.name ?? "");
    setCategoryEditorVisible(true);
  }

  function confirmCategoryEditor() {
    const name = categoryDraft.trim();
    if (!name || name.length > 100) {
      Alert.alert("Invalid Category", "Enter a category name up to 100 characters.");
      return;
    }
    if (categories.some(c => c.name.toLowerCase() === name.toLowerCase() && c.id !== editingCategoryId)) {
      Alert.alert("Duplicate Category", "Each category needs a unique name.");
      return;
    }
    setCategories(current => editingCategoryId
      ? current.map(c => c.id === editingCategoryId ? { ...c, name } : c)
      : [...current, newCategory(name)]);
    setCategoryEditorVisible(false);
    markDirty(true);
  }

  function removeCategory(categoryId: string) {
    if (categories.length === 1) {
      Alert.alert("Category Required", "Each workout must have at least one category.");
      return;
    }
    const category = categories.find(c => c.id === categoryId);
    if (!category) return;
    Alert.alert("Delete Category", `Delete "${category.name}"? Other exercises and their logs in this category will be deleted. The program's target lift, if present, will be moved to another category.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => {
        setCategories(current => {
          const remaining = current.filter(c => c.id !== categoryId);
          const target = current.find(c => c.id === categoryId)?.exercises.filter(e => e.isTargetLift) ?? [];
          if (target.length && remaining.length) {
            remaining[0] = { ...remaining[0], exercises: [...target, ...remaining[0].exercises] };
          }
          return remaining;
        });
        markDirty(true);
      }},
    ]);
  }

  function openExerciseSelector(categoryId: string) {
    setActiveCategory(categoryId);
    setSelectedMuscleGroup("All");
    setSearchText("");
    setCustomExerciseName("");
    setExerciseModalVisible(true);
  }

  function addExercise(exercise: Exercise) {
    setCategories(current => current.map(c => c.id === activeCategory
      ? { ...c, exercises: [...c.exercises, newEntry(exercise)] } : c));
    setExerciseModalVisible(false);
    markDirty(true);
  }

  function addCustomExercise() {
    const name = customExerciseName.trim();
    if (!name) {
      Alert.alert("Missing Name", "Enter an exercise name.");
      return;
    }
    addExercise({ id: `custom-${Date.now()}`, name, muscleGroup: "Custom" });
  }

  function removeExercise(categoryId: string, entryKey: string) {
    const entry = categories.find(c => c.id === categoryId)?.exercises.find(e => e.key === entryKey);
    if (entry?.isTargetLift) {
      Alert.alert("Target Lift", "The program's progression lift must remain in the workout. You can move it by deleting its category.");
      return;
    }
    setCategories(current => current.map(c => c.id === categoryId
      ? { ...c, exercises: c.exercises.filter(e => e.key !== entryKey) } : c));
    markDirty(true);
  }

// Convert the UI's string values into the backend's numeric set fields.
function serializeSets(sets: WorkoutSet[]) {
  return sets.map((set, index) => {
    const weight = set.weight.trim() === "" ? null : Number(set.weight);
    const reps = set.reps.trim() === "" ? null : Number(set.reps);
    const rir = set.type === "warmup" || set.rir.trim() === ""
      ? null
      : Number(set.rir);

    if (
      (weight !== null && (!Number.isFinite(weight) || weight < 0)) ||
      (reps !== null && (!Number.isInteger(reps) || reps < 0)) ||
      (rir !== null && (!Number.isFinite(rir) || rir < 0 || rir > 10))
    ) {
      throw new Error("Check your set entries. Weight, reps, or RIR is invalid.");
    }

    if (set.completed && (
      weight === null ||
      reps === null || reps <= 0 ||
      (set.type === "working" && rir === null)
    )) {
      throw new Error("Completed sets require weight, reps, and working-set RIR.");
    }

    return {
      set_order: index,
      set_type: set.type,
      weight,
      reps,
      rir,
      completed: set.completed,
    };
  });
}

// Save the entire workout snapshot, including all exercises and sets.
async function saveWorkoutSnapshot(): Promise<boolean> {
  if (saveLock.current || !program || !workoutDay) return false;

  saveLock.current = true;
  const savingVersion = changeVersion.current;
  setSaving(true);

  try {
    const token = await SecureStore.getItemAsync("access_token");
    if (!token) throw new Error("Please sign in again.");

    const exercises: Array<{
      exercise_id: string;
      exercise_name: string;
      muscle_group: string;
      category_name: string;
      exercise_order: number;
      is_primary: boolean;
      sets: ReturnType<typeof serializeSets>;
    }> = [];

    for (const category of categories) {
      for (const entry of category.exercises) {
        exercises.push({
          exercise_id: entry.exercise.id,
          exercise_name: entry.exercise.name,
          muscle_group: entry.exercise.muscleGroup,
          category_name: category.name,
          exercise_order: exercises.length,
          is_primary: entry.isTargetLift,
          sets: serializeSets(entry.sets),
        });
      }
    }

    const response = await fetch(sessionUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categories: categories.map((category, index) => ({ name: category.name, category_order: index })),
        workout_name: workoutDay.workout_name,
        primary_session: workoutDay.primary_session,
        exercises,
      }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.detail
        ? typeof error.detail === "string" ? error.detail : JSON.stringify(error.detail)
        : `Unable to save workout (HTTP ${response.status}).`);
    }

    if (savingVersion === changeVersion.current) {
      if (isBackendPrescribed) {
        const persisted: SavedWorkout = await response.json();
        const authoritative = persisted.exercises.find(ex => ex.is_primary);
        if (authoritative) {
          setCategories(current => current.map(category => ({
            ...category,
            exercises: category.exercises.map(entry => entry.isTargetLift ? {
              ...entry,
              sets: entry.sets.map((set, index) => {
                const serverSet = [...authoritative.sets].sort((a,b) => a.set_order - b.set_order)[index];
                return serverSet ? { ...set,
                  weight: serverSet.weight === null ? "" : String(serverSet.weight),
                  reps: serverSet.reps === null ? "" : String(serverSet.reps),
                } : set;
              }),
            } : entry),
          })));
        }
      }
      setDirty(false);
    }
    savedVersion.current = savingVersion;
    setAutoSaveError(false);
    return true;
  } catch (error) {
    setAutoSaveError(true);
    setAutoSavePaused(true);
    Alert.alert("Save Failed", error instanceof Error ? error.message : "Unable to save workout.");
    return false;
  } finally {
    saveLock.current = false;
    setSaving(false);
  }
}

// Finish only after the latest workout snapshot was saved successfully.
async function finishWorkout() {
  if (saveLock.current || structurePending || workoutStatus === "completed") return;

  const saved = await saveWorkoutSnapshot();
  if (!saved || changeVersion.current !== savedVersion.current) return;

  saveLock.current = true;
  setSaving(true);
  try {
    const token = await SecureStore.getItemAsync("access_token");
    if (!token) throw new Error("Please sign in again.");

    const response = await fetch(`${sessionUrl}/complete`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.detail
        ? typeof error.detail === "string" ? error.detail : JSON.stringify(error.detail)
        : `Unable to finish workout (HTTP ${response.status}).`);
    }

    setWorkoutStatus("completed");
    const progression = response.headers.get("X-Progression-Status");
    Alert.alert("Workout Completed", progression === "applied"
      ? "Your next week's matching primary session has been calculated and saved."
      : isBackendPrescribed && Number(week) < 12
        ? "Workout saved. Next-week progression was not applied; check whether that workout already has recorded data."
        : "Workout saved successfully.");
  } catch (error) {
    Alert.alert("Finish Failed", error instanceof Error ? error.message : "Unable to finish workout.");
  } finally {
    saveLock.current = false;
    setSaving(false);
  }
}

// Reopen a completed workout without deleting its recorded sets.
async function markNotCompleted() {
  if (saveLock.current || structurePending) return;
  // Ensure any pending edits have reached the database first.
  if (dirty) {
    const saved = await saveWorkoutSnapshot();
    if (!saved || changeVersion.current !== savedVersion.current) return;
  }
  saveLock.current = true;
  setSaving(true);
  try {
    const token = await SecureStore.getItemAsync("access_token");
    if (!token) throw new Error("Please sign in again.");
    const response = await fetch(`${sessionUrl}/reopen`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(typeof error?.detail === "string" ? error.detail : `Unable to reopen workout (HTTP ${response.status}).`);
    }
    setWorkoutStatus("in_progress");
  } catch (error) {
    Alert.alert("Reopen Failed", error instanceof Error ? error.message : "Unable to reopen workout.");
  } finally {
    saveLock.current = false;
    setSaving(false);
  }
}

// Save 1 second after the last edit. Never run overlapping PUT requests.
useEffect(() => {
  if (loading || !program || !workoutDay || !dirty || saving || autoSavePaused || structurePending) return;

  const timer = setTimeout(() => {
    void saveWorkoutSnapshot();
  }, 1000);

  return () => clearTimeout(timer);
}, [loading, program, workoutDay, dirty, saving, autoSavePaused,
    categories, structurePending]);

// Show the scope confirmation immediately after a structural edit.
useEffect(() => {
  if (!structurePending || loading || scopeSaving || scopeDialogVisible) return;
  setScopeDialogVisible(true);
}, [structurePending, loading, scopeSaving, scopeDialogVisible]);

async function confirmStructureScope(includeFuture: boolean) {
  if (scopeSaving || saveLock.current) return;
  setScopeSaving(true);
  try {
    // Save this week's structure and its existing logs first.
    const saved = await saveWorkoutSnapshot();
    if (!saved || savedVersion.current !== changeVersion.current) return;
    if (includeFuture) {
      const token = await SecureStore.getItemAsync("access_token");
      if (!token) throw new Error("Please sign in again.");
      const response = await fetch(`${sessionUrl}/apply-future`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(typeof error?.detail === "string" ? error.detail : "Unable to apply changes to future weeks.");
      }
      const result: { applied_weeks: number[]; skipped_weeks: number[] } = await response.json();
      Alert.alert("Future Workouts Updated",
        `Updated ${result.applied_weeks.length} future workout(s).` +
        (result.skipped_weeks.length ? ` Skipped weeks ${result.skipped_weeks.join(", ")} to protect recorded workouts.` : ""));
    }
    setStructurePending(false);
    setScopeDialogVisible(false);
  } catch (error) {
    Alert.alert("Update Failed", error instanceof Error ? error.message : "Unable to update workouts.");
  } finally {
    setScopeSaving(false);
  }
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

  const phase = getTrainingPhase(program.template_id, Number(week));

  return (
    <>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Weekly Workout Plan</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>WEEK {week} · {WEEKDAYS[workoutDay.day_of_week].toUpperCase()}</Text>
        <Text style={styles.title}>{workoutDay.workout_name}</Text>
        {phase && (
          <View style={styles.phaseCard}>
            <Text style={styles.phaseLabel}>TRAINING PHASE · WEEKS {phase.startWeek}–{phase.endWeek}</Text>
            <Text style={styles.phaseName}>{phase.name}</Text>
            <Text style={styles.phaseDescription}>{phase.description}</Text>
          </View>
        )}
        <Text style={styles.description}>
          {workoutStatus === "completed" ? "Completed · You can still edit this workout." : "Your changes save automatically."}
          {dirty ? " · Unsaved changes" : ""}
        </Text>

        {categories.map((category, index) => (
          <View style={styles.category} key={category.id}>
            <View style={styles.categoryHeader}>
              <Text style={[styles.categoryTitle, { flex: 1, paddingRight: 12 }]}>{index + 1}. {category.name}</Text>
              <TouchableOpacity
                accessibilityLabel={`Options for ${category.name}`}
                style={styles.categoryMenuButton}
                onPress={() => Alert.alert(category.name, "Category options", [
                  { text: "Rename Category", onPress: () => openCategoryEditor(category) },
                  { text: "Delete Category", style: "destructive", onPress: () => removeCategory(category.id) },
                  { text: "Cancel", style: "cancel" },
                ])}
              >
                <Text style={styles.categoryMenuText}>⋯</Text>
              </TouchableOpacity>
            </View>
            {category.exercises.map(entry => (
              <View key={entry.key} style={styles.exerciseRow}>
                <ExerciseSetLogger
                  exerciseName={entry.exercise.name}
                  isPrimary={entry.isTargetLift}
                  targetRir={entry.isTargetLift ? (isBackendPrescribed ? primaryTargetRir : recommendation?.targetRir) : undefined}
                  lockPrimaryPrescription={entry.isTargetLift && isBackendPrescribed}
                  sets={entry.sets}
                  onSetsChange={updater => changeEntrySets(category.id, entry.key, updater)}
                />
                {entry.isTargetLift && <Text style={styles.hint}>Program target lift · Session {workoutDay.primary_session}</Text>}
                {entry.isTargetLift && isBackendPrescribed && <Text style={styles.description}>Weights and reps are calculated and saved by Strength AI. Enter actual RIR and complete each working set; the next weight updates after autosave.</Text>}
                 {entry.isTargetLift && !isBackendPrescribed && recommendation && <Text style={styles.description}>{recommendation.note}</Text>}
                <Text style={styles.exerciseMuscleGroup}>{entry.exercise.muscleGroup}</Text>
                {!entry.isTargetLift && (
                  <TouchableOpacity onPress={() => removeExercise(category.id, entry.key)}>
                    <Text style={styles.removeExerciseText}>Remove Exercise</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
            {!category.exercises.some(entry => entry.isTargetLift) && (
              <TouchableOpacity style={styles.addExerciseButton} onPress={() => openExerciseSelector(category.id)}>
                <Text style={styles.addExerciseText}>+ Add Exercise</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}

        <TouchableOpacity style={styles.addExerciseButton} onPress={() => openCategoryEditor()}>
          <Text style={styles.addExerciseText}>+ Add Category</Text>
        </TouchableOpacity>

      {/* Muscle groups from the weekly workout schedule. */}
      {workoutDay.muscle_groups.length > 0 && (
        <Text style={styles.muscleGroups}>
          Scheduled muscle groups:{" "}
          {workoutDay.muscle_groups.join(", ")}
        </Text>
      )}

      <TouchableOpacity
        style={[styles.addExerciseButton, { backgroundColor: workoutStatus === "completed" ? "#494049" : "#22583f" }]}
        disabled={saving || dirty || structurePending}
        onPress={() => void (workoutStatus === "completed" ? markNotCompleted() : finishWorkout())}
      >
        <Text style={[styles.addExerciseText, { color: "#ffffff" }]}>
          {workoutStatus === "completed" ? "Mark as Not Completed" : "Finish Workout"}
        </Text>
      </TouchableOpacity>
      <Text style={styles.footer}>
        {saving ? "Saving workout..." : autoSaveError ? "Auto-save failed. Edit a field to retry." : dirty ? "Unsaved changes · auto-save pending" : "All changes saved"}
      </Text>
    </ScrollView>


        <Modal visible={scopeDialogVisible} transparent animationType="fade" onRequestClose={() => {}}>
          <View style={[styles.modalContainer, { justifyContent: "center", backgroundColor: "rgba(0,0,0,0.94)" }]}>
            <Text style={styles.modalTitle}>Apply Workout Changes</Text>
            <Text style={[styles.description, { marginBottom: 20 }]}>
              Where should your category and exercise changes apply? Existing completed workouts and recorded set data will be protected.
            </Text>
            <TouchableOpacity disabled={scopeSaving} style={styles.addExerciseButton} onPress={() => void confirmStructureScope(false)}>
              <Text style={styles.addExerciseText}>This Workout Only</Text>
            </TouchableOpacity>
            <TouchableOpacity disabled={scopeSaving} style={styles.addExerciseButton} onPress={() => void confirmStructureScope(true)}>
              <Text style={styles.addExerciseText}>This and All Future Matching Workouts</Text>
            </TouchableOpacity>
            {scopeSaving && <ActivityIndicator style={{ marginTop: 20 }} color="#80aaff" />}
          </View>
        </Modal>

        <Modal visible={categoryEditorVisible} transparent animationType="fade" onRequestClose={() => setCategoryEditorVisible(false)}>
          <View style={[styles.modalContainer, { justifyContent: "center", backgroundColor: "rgba(0,0,0,0.9)" }]}>
            <Text style={styles.modalTitle}>{editingCategoryId ? "Rename Category" : "Add Category"}</Text>
            <TextInput
              style={[styles.searchInput, { marginTop: 20 }]}
              value={categoryDraft}
              onChangeText={setCategoryDraft}
              placeholder="Category name"
              placeholderTextColor="#777777"
              maxLength={100}
              autoFocus
            />
            <TouchableOpacity style={styles.addExerciseButton} onPress={confirmCategoryEditor}>
              <Text style={styles.addExerciseText}>Save Category</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.addExerciseButton} onPress={() => setCategoryEditorVisible(false)}>
              <Text style={styles.addExerciseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </Modal>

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

  phaseCard: { backgroundColor: "#1c2b42", borderRadius: 12, padding: 15, marginBottom: 12 },
  phaseLabel: { color: "#80aaff", fontSize: 11, fontWeight: "bold" },
  phaseName: { color: "#ffffff", fontSize: 17, fontWeight: "bold", marginTop: 5 },
  phaseDescription: { color: "#bbbbbb", fontSize: 13, lineHeight: 19, marginTop: 5 },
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

  categoryMenuButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  categoryMenuText: { color: "#80aaff", fontSize: 30, fontWeight: "bold" },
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
