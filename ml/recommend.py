"""Standalone script for testing the Random Forest weight recommendation."""

from pathlib import Path

import joblib
import numpy as np


def recommend(estimated_1rm, reps, target_rir, sleep_hours, fatigue_1_5,
              soreness_1_5, previous_completion_rate, threshold=0.8):
    # Make sure the user's estimated max and past completion rate are valid.
    if estimated_1rm <= 0 or not 0 <= previous_completion_rate <= 1:
        raise ValueError("Invalid 1RM or completion rate")

    # Load the model that was saved by train_model.py.
    # Only load model files created locally by our training script.
    artifact = joblib.load(Path(__file__).with_name("strength_rf.joblib"))
    model = artifact["model"]

    # Create possible working weights from 55% to 100% of the estimated max.
    # Round each candidate to a 5-pound increment.
    low = max(5, int(np.ceil(estimated_1rm * 0.55 / 5) * 5))
    high = int(np.floor(estimated_1rm / 5) * 5)
    candidates = np.arange(low, high + 1, 5)

    # There is nothing to recommend if the weight range is empty.
    if not len(candidates):
        return None

    # Build one row of model inputs for each possible weight.
    # Relative load is the candidate weight divided by the estimated max.
    X = np.array([
        [w / estimated_1rm, reps, target_rir, sleep_hours,
         fatigue_1_5, soreness_1_5, previous_completion_rate]
        for w in candidates
    ])

    # Predict the estimated chance of completing the prescribed workout.
    probs = model.predict_proba(X)[:, 1]

    # Choose the heaviest weight that meets the requested probability.
    # If none qualify, choose the weight with the highest probability.
    acceptable = np.where(probs >= threshold)[0]
    idx = int(acceptable[-1]) if len(acceptable) else int(np.argmax(probs))

    # Return the weight, model probability, and whether it met the threshold.
    return {
        "weight_lb": int(candidates[idx]),
        "estimated_success_probability": round(float(probs[idx]), 3),
        "meets_threshold": bool(len(acceptable)),
    }


if __name__ == "__main__":
    # Example values for testing this script without running the mobile app.
    print(recommend(
        estimated_1rm=225, reps=6, target_rir=2,
        sleep_hours=7.5, fatigue_1_5=2, soreness_1_5=2,
        previous_completion_rate=0.8,
    ))
