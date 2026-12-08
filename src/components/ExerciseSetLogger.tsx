// Exercise Set Logger
import { useState, type Dispatch, type SetStateAction } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";

// Each set tracks its own weight, reps, and RIR.
export type WorkoutSet = {
  id: string;
  type: "warmup" | "working";
  weight: string;
  reps: string;
  rir: string;
  completed: boolean;
  weightEdited?: boolean;
};

// Properties passed in from the workout screen.
type Props = {
  exerciseName: string;
  isPrimary?: boolean;
  targetRir?: string;
  lockPrimaryPrescription?: boolean;

  // Allow the parent screen to manage the sets.
  sets?: WorkoutSet[];
  onSetsChange?: Dispatch<SetStateAction<WorkoutSet[]>>;
};

// Generate a unique ID for each new set during this app session.
let nextSetId = 0;

export function createSet(type: "warmup" | "working"): WorkoutSet {
  nextSetId += 1;

  return {
    id: `set-${nextSetId}`,
    type,
    weight: "",
    reps: "",
    rir: "",
    completed: false,
    weightEdited: false,
  };
}

// Create the initial sets for an exercise.
export function createDefaultSets(isPrimary = false): WorkoutSet[] {
  return [
    ...(isPrimary ? [createSet("warmup")] : []),
    createSet("working"),
    createSet("working"),
    createSet("working"),
  ];
}

// Display and manage the sets for one exercise.
export default function ExerciseSetLogger({
  exerciseName,
  isPrimary = false,
  targetRir,
  lockPrimaryPrescription = false,
  sets: controlledSets,
  onSetsChange,
}: Props) {
  const [rirPicker, setRirPicker] = useState<string | null>(null);
  // Keep internal state for existing usages of the component.
  const [internalSets, setInternalSets] = useState<WorkoutSet[]>(() =>
    createDefaultSets(isPrimary)
  );

  // Use parent-managed state when both props are supplied.
  const isControlled =
    controlledSets !== undefined && onSetsChange !== undefined;

  // Display warm-up sets before working sets.
  const rawSets = isControlled ? controlledSets : internalSets;
  const sets = [...rawSets.filter(s => s.type === "warmup"), ...rawSets.filter(s => s.type === "working")];

  const setSets: Dispatch<SetStateAction<WorkoutSet[]>> =
    isControlled ? onSetsChange : setInternalSets;

  // Update one field without changing the other sets.
  function updateSet(
    id: string,
    field: "weight" | "reps" | "rir",
    value: string
  ) {
    // Keep prescribed working weights and reps locked unless failed reps need to be logged.
    if (lockPrimaryPrescription && isPrimary && field !== "rir") {
      const currentSet = sets.find(item => item.id === id);
      if (!currentSet || (currentSet.type !== "warmup" && !(field === "reps" && currentSet.rir === "-1"))) return;
    }
    setSets((current) =>
      current.map((set) =>
        set.id === id
          ? { ...set, [field]: value, completed: false, ...(field === "weight" ? { weightEdited: true } : {}) }
          : set
      )
    );
  }

  // A completed set must have valid weight and reps.
  function toggleCompleted(id: string) {
    setSets((current) => {
      const index = current.findIndex(set => set.id === id);
      if (index < 0) return current;
      const set = current[index];
      if (set.completed) {
        // Undo only this set. Never rewind subsequent completed sets.
        return current.map(item => item.id === id ? { ...item, completed: false } : item);
      }
      // Validate the entered weight, reps, and RIR before completing the set.
      const weight = Number(set.weight);
      const reps = Number(set.reps);
      const rir = Number(set.rir);
      if (set.weight.trim() === "" || !Number.isFinite(weight) || weight <= 0 ||
          set.reps.trim() === "" || !Number.isInteger(reps) || reps < 0 || (reps === 0 && rir !== -1) ||
          (set.type === "working" && (set.rir.trim() === "" || !Number.isInteger(rir) || rir < -1 || rir > 10))) {
        return current;
      }
      const next = current.map(item => item.id === id ? { ...item, completed: true } : item);
      // Adjust only the immediate next working set using a target of 2 RIR.
      // Preserve manually entered weights and leave the primary lift to the backend.
      if (!isPrimary && set.type === "working") {
        const nextIndex = next.findIndex((item, i) =>
          i > index && item.type === "working"
        );
        if (nextIndex >= 0 && !next[nextIndex].completed && !next[nextIndex].weightEdited) {
          const percent = rir <= 0 ? -5 : rir === 1 ? -2.5 :
            rir === 2 ? 0 : rir === 3 ? 2.5 : rir <= 5 ? 5 : 7.5;
          const suggested = percent === 0 ? weight :
            Math.max(5, Math.round(weight * (1 + percent / 100) / 5) * 5);
          return next.map((item, i) => i === nextIndex
            ? { ...item, weight: String(suggested), weightEdited: false }
            : item);
        }
      }
      return next;
    });
  }

  // Add a set while keeping warm-ups first.
  function addSet(type: "warmup" | "working") {
    if (lockPrimaryPrescription && isPrimary && type === "working") return;
    setSets(current => {
      const next = [...current, createSet(type)];
      return [...next.filter(s => s.type === "warmup"), ...next.filter(s => s.type === "working")];
    });
  }

  // Keep at least one set and protect prescribed primary working sets.
  function removeSet(id: string) {
    if (lockPrimaryPrescription && isPrimary && sets.find(s => s.id === id)?.type === "working") return;
    setSets((current) =>
      current.length > 1
        ? current.filter((set) => set.id !== id)
        : current
    );
  }

  // Calculate workout volume using completed sets only.
  const completedSets = sets.filter((set) => set.completed);

  const totalVolume = completedSets.reduce(
    (total, set) => total + Number(set.weight) * Number(set.reps),
    0
  );

  return (
    <View style={styles.container}>
      <Text style={styles.exerciseTitle}>{exerciseName}</Text>

      {isPrimary && (
        <Text style={styles.target}>Working-set target: {targetRir ?? "1–2"} RIR</Text>
      )}

      <View style={styles.tableHeader}>
        <Text style={[styles.columnHeader, styles.setColumn]}>
          SET
        </Text>
        <Text style={[styles.columnHeader, styles.inputColumn]}>
          WEIGHT (LB)
        </Text>
        <Text style={[styles.columnHeader, styles.inputColumn]}>
          REPS
        </Text>
        <Text style={[styles.columnHeader, styles.inputColumn]}>
          RIR
        </Text>
      </View>

      {sets.map((set, index) => {
        // Number warm-up and working sets separately.
        const workingIndex =
          sets.slice(0, index + 1).filter(
            (item) => item.type === "working"
          ).length;

        const warmupIndex =
          sets.slice(0, index + 1).filter(
            (item) => item.type === "warmup"
          ).length;

        const label =
          set.type === "warmup"
            ? `W${warmupIndex}`
            : String(workingIndex);

        return (
          <View key={set.id} style={styles.setRow}>
            <TouchableOpacity
              style={[
                styles.setButton,
                set.completed && styles.completedButton,
              ]}
              onPress={() => toggleCompleted(set.id)}
            >
              <Text style={styles.setButtonText}>
                {set.completed ? "✓" : label}
              </Text>
            </TouchableOpacity>

            <TextInput
              style={styles.setInput}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor="#777777"
              value={set.weight}
              editable={!(lockPrimaryPrescription && isPrimary && set.type === "working")}
              onChangeText={(value) =>
                updateSet(set.id, "weight", value)
              }
            />

            <TextInput
              style={styles.setInput}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor="#777777"
              value={set.reps}
              editable={!(lockPrimaryPrescription && isPrimary && set.type === "working" && set.rir !== "-1")}
              onChangeText={(value) =>
                updateSet(set.id, "reps", value)
              }
            />

            {set.type === "warmup" ? (
              <View style={[styles.setInput, styles.disabledInput, styles.rirControl]}><Text style={styles.placeholder}>—</Text></View>
            ) : (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Select RIR for set ${label}`} style={[styles.setInput, styles.rirControl, set.rir === "-1" && styles.failedButton]} onPress={() => setRirPicker(set.id)}>
                <Text style={set.rir === "" ? styles.placeholder : styles.setButtonText}>{set.rir === "-1" ? "Fail" : set.rir === "10" ? "10+" : set.rir || "Select"} ▾</Text>
              </TouchableOpacity>
            )}
            {lockPrimaryPrescription && isPrimary && set.type === "working" ? <View style={styles.removeButton} /> : (
              <TouchableOpacity style={styles.removeButton} onPress={() => removeSet(set.id)} accessibilityLabel={`Remove set ${label}`}>
                <Text style={styles.removeText}>×</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      <View style={styles.actions}>
        {!(lockPrimaryPrescription && isPrimary) && (
        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => addSet("working")}
        >
          <Text style={styles.actionText}>+ Working Set</Text>
        </TouchableOpacity>)}

        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => addSet("warmup")}
        >
          <Text style={styles.actionText}>+ Warm-up</Text>
        </TouchableOpacity>
      </View>
      <Modal visible={rirPicker !== null} transparent animationType="fade" onRequestClose={() => setRirPicker(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalPanel}>
            <Text style={styles.exerciseTitle}>Select RIR</Text>
            <ScrollView style={{ flexGrow: 0 }}>
              {["-1", ...Array.from({length: 11}, (_, i) => String(i))].map(value => (
                <TouchableOpacity key={value} style={styles.option} onPress={() => {
                  if (rirPicker !== null) updateSet(rirPicker, "rir", value);
                  setRirPicker(null);
                }}><Text style={[styles.setButtonText, value === "-1" && {color: "#ff7777"}]}>{value === "-1" ? "Fail" : value === "10" ? "10+" : value}</Text></TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.option} onPress={() => setRirPicker(null)}><Text style={styles.actionText}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>

      <View style={styles.summary}>
        <Text style={styles.summaryText}>
          Completed Sets: {completedSets.length}/{sets.length}
        </Text>
        <Text style={styles.summaryText}>
          Volume: {totalVolume.toLocaleString()} lb
        </Text>
      </View>
    </View>
  );
}

// Exercise logger styles.
const styles = StyleSheet.create({
  container: {
    marginTop: 14,
  },
  exerciseTitle: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "600",
    marginBottom: 8,
  },
  target: {
    color: "#80aaff",
    fontSize: 12,
    marginBottom: 12,
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    paddingRight: 25,
  },
  columnHeader: {
    color: "#aaaaaa",
    fontSize: 10,
    textAlign: "center",
  },
  setColumn: {
    width: 38,
  },
  inputColumn: {
    flex: 1,
  },
  setRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 9,
    gap: 6,
  },
  setButton: {
    width: 38,
    height: 42,
    backgroundColor: "#333333",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  completedButton: {
    backgroundColor: "#228b5a",
  },
  setButtonText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  setInput: {
    flex: 1,
    minWidth: 0,
    height: 42,
    backgroundColor: "#333333",
    borderRadius: 8,
    color: "#ffffff",
    textAlign: "center",
    fontSize: 14,
  },
  disabledInput: {
    backgroundColor: "#252525",
  },
  rirControl: {
    alignItems: "center",
    justifyContent: "center",
  },
  placeholder: {
    color: "#999999",
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "#00000099",
    justifyContent: "center",
    padding: 24,
  },
  modalPanel: {
    backgroundColor: "#252525",
    borderRadius: 12,
    padding: 18,
    maxHeight: "80%",
  },
  option: {
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#444444",
  },
  failedButton: {
    backgroundColor: "#a52a2a",
  },
  removeButton: {
    width: 19,
    alignItems: "center",
  },
  removeText: {
    color: "#ff7777",
    fontSize: 23,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 9,
    backgroundColor: "#303a50",
    alignItems: "center",
  },
  actionText: {
    color: "#80aaff",
    fontSize: 12,
    fontWeight: "600",
  },
  summary: {
    marginTop: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#444444",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  summaryText: {
    color: "#aaaaaa",
    fontSize: 12,
  },
});
