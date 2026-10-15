
import { useState } from "react";
import {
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
};

type Props = {
  exerciseName: string;
  isPrimary?: boolean;
};

let nextSetId = 0;

function createSet(type: "warmup" | "working"): WorkoutSet {
  nextSetId += 1;

  return {
    id: `set-${nextSetId}`,
    type,
    weight: "",
    reps: "",
    rir: "",
    completed: false,
  };
}

export default function ExerciseSetLogger({
  exerciseName,
  isPrimary = false,
}: Props) {
  const [sets, setSets] = useState<WorkoutSet[]>(() => [
    ...(isPrimary ? [createSet("warmup")] : []),
    createSet("working"),
    createSet("working"),
    createSet("working"),
  ]);

  // Update one field without changing the other sets.
  function updateSet(
    id: string,
    field: "weight" | "reps" | "rir",
    value: string
  ) {
    setSets((current) =>
      current.map((set) =>
        set.id === id
          ? { ...set, [field]: value, completed: false }
          : set
      )
    );
  }

  // A completed set must have valid weight and reps.
  function toggleCompleted(id: string) {
    setSets((current) =>
      current.map((set) => {
        if (set.id !== id) return set;

        if (set.completed) {
          return { ...set, completed: false };
        }

        const weight = Number(set.weight);
        const reps = Number(set.reps);
        const rir = Number(set.rir);

        const validWeight =
          set.weight.trim() !== "" &&
          Number.isFinite(weight) &&
          weight >= 0;

        const validReps =
          set.reps.trim() !== "" &&
          Number.isInteger(reps) &&
          reps > 0;

        const validRir =
          set.type === "warmup" ||
          (set.rir.trim() !== "" &&
            Number.isFinite(rir) &&
            rir >= 0 &&
            rir <= 10);

        if (!validWeight || !validReps || !validRir) {
          return set;
        }

        return { ...set, completed: true };
      })
    );
  }

  function addSet(type: "warmup" | "working") {
    setSets((current) => [...current, createSet(type)]);
  }

  function removeSet(id: string) {
    setSets((current) =>
      current.length > 1
        ? current.filter((set) => set.id !== id)
        : current
    );
  }

  const completedSets = sets.filter((set) => set.completed);

  const totalVolume = completedSets.reduce(
    (total, set) => total + Number(set.weight) * Number(set.reps),
    0
  );

  return (
    <View style={styles.container}>
      <Text style={styles.exerciseTitle}>{exerciseName}</Text>

      {isPrimary && (
        <Text style={styles.target}>Working-set target: 1–2 RIR</Text>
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
              onChangeText={(value) =>
                updateSet(set.id, "reps", value)
              }
            />

            <TextInput
              style={[
                styles.setInput,
                set.type === "warmup" && styles.disabledInput,
              ]}
              keyboardType="decimal-pad"
              placeholder={set.type === "warmup" ? "—" : "0"}
              placeholderTextColor="#777777"
              value={set.type === "warmup" ? "" : set.rir}
              editable={set.type !== "warmup"}
              onChangeText={(value) =>
                updateSet(set.id, "rir", value)
              }
            />

            <TouchableOpacity
              style={styles.removeButton}
              onPress={() => removeSet(set.id)}
            >
              <Text style={styles.removeText}>×</Text>
            </TouchableOpacity>
          </View>
        );
      })}

      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => addSet("working")}
        >
          <Text style={styles.actionText}>+ Working Set</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => addSet("warmup")}
        >
          <Text style={styles.actionText}>+ Warm-up</Text>
        </TouchableOpacity>
      </View>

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
