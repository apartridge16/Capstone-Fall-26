"""Generate training examples and train the Strength AI Random Forest model."""

import csv
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import train_test_split

# The feature order must match the order used when making recommendations.
FEATURES = [
    "relative_load", "prescribed_reps", "target_rir", "sleep_hours",
    "fatigue_1_5", "soreness_1_5", "previous_completion_rate",
]

# Use the same seed each time so training results are reproducible.
SEED = 42
DATASET_PATH = Path(__file__).resolve().parent / "synthetic_training_data.csv"
LABEL = "success"


def generate(n=250000, seed=SEED):
    # Create the synthetic training examples using a seeded random generator.
    rng = np.random.default_rng(seed)

    # Generate workout weights relative to a lifter's estimated one-rep max.
    relative_load = rng.uniform(0.55, 1.10, n)

    # Generate the workout prescription and pre-workout check-in values.
    reps = rng.integers(2, 11, n)
    rir = rng.integers(1, 5, n)
    sleep = rng.uniform(4, 10, n)
    fatigue = rng.integers(1, 6, n)
    soreness = rng.integers(1, 6, n)
    completion = rng.uniform(0.3, 1.0, n)

    # Estimate how many reps a lifter could perform at the selected load.
    # Combine that estimate with reps, RIR, recovery, and past completion.
    estimated_reps_capacity = 35 * (1 / relative_load - 1)
    score = (
        (estimated_reps_capacity - reps - rir) * 0.65
        + (sleep - 7) * 0.35
        - (fatigue - 3) * 0.35
        - (soreness - 3) * 0.18
        + (completion - 0.65) * 1.7
    )

    # Convert the score to a probability between 0 and 1.
    # Then generate a success (1) or failure (0) outcome for each example.
    p = 1 / (1 + np.exp(-np.clip(score, -30, 30)))
    y = rng.binomial(1, p)

    # Put all seven inputs into the same column order as FEATURES.
    X = np.column_stack([
        relative_load, reps, rir, sleep, fatigue, soreness, completion,
    ])
    return X, y


def save_dataset(path, X, y):
    # Write each workout example to a CSV with the seven inputs and outcome.
    # Saving the dataset makes it possible to inspect or reuse the same data.
    with path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(FEATURES + [LABEL])
        for features, outcome in zip(X, y):
            writer.writerow([*features, int(outcome)])


def load_dataset(path):
    # Read the saved CSV back into arrays for the Random Forest.
    # Keep the feature columns in the same order used by the prediction API.
    with path.open("r", newline="", encoding="utf-8") as file:
        reader = csv.DictReader(file)
        if reader.fieldnames != FEATURES + [LABEL]:
            raise ValueError(
                "Training CSV columns do not match the model features")
        rows = list(reader)

    if not rows:
        raise ValueError("Training CSV is empty")

    X = np.array([[float(row[name]) for name in FEATURES] for row in rows])
    y = np.array([int(row[LABEL]) for row in rows], dtype=int)
    return X, y


def main():
    # Generate the examples and save them to a CSV.
    X_generated, y_generated = generate()
    save_dataset(DATASET_PATH, X_generated, y_generated)
    print(f"Saved {len(y_generated)} examples to {DATASET_PATH}")

    # Train from the CSV, not from the arrays used to generate the data.
    # Reserve 20% of the loaded examples for testing.
    X, y = load_dataset(DATASET_PATH)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=SEED, stratify=y,
    )

    # Train 200 decision trees. Random Forest combines their predictions.
    # Minimum leaf size of 12 helps limit overly specific tree splits.
    model = RandomForestClassifier(
        n_estimators=200, min_samples_leaf=12,
        random_state=SEED, n_jobs=-1,
    )
    model.fit(X_train, y_train)

    # Evaluate predictions on the examples that were not used for training.
    p = model.predict_proba(X_test)[:, 1]
    metrics = {
        "synthetic_test_accuracy": round(float(accuracy_score(y_test, p >= 0.5)), 4),
        "synthetic_test_roc_auc": round(float(roc_auc_score(y_test, p)), 4),
        "synthetic_test_brier_score": round(float(brier_score_loss(y_test, p)), 4),
        "training_examples": len(X_train),
        "test_examples": len(X_test),
    }

    # Save the trained model and feature names for the recommendation API.
    # Save the evaluation results separately so they are easy to review.
    out = Path(__file__).resolve().parent
    joblib.dump(
        {"model": model, "features": FEATURES, "version": 1},
        out / "strength_rf.joblib",
    )
    (out / "metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    # Train the model when this file is run directly.
    main()
