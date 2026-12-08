"""ML weight recommendation API for the selected target lift."""
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
from database import SessionLocal
from dependencies import get_current_user
from fastapi import APIRouter, Depends, HTTPException
from models import (Program, WorkoutDay, WorkoutExercise, WorkoutMLCheckIn,
                    WorkoutSession, WorkoutSet)
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import selectinload

router = APIRouter(prefix="/ml", tags=["ML Recommendations"])
MODEL_PATH = Path(__file__).resolve().parent.parent / \
    "ml" / "strength_rf.joblib"


# Model inputs and loading
# ------------------------
class RecommendationRequest(BaseModel):
    # Inputs used to evaluate candidate weights with the trained model.
    target_lift: str = Field(min_length=1)
    estimated_1rm: float = Field(gt=0, le=2000)
    prescribed_reps: int = Field(ge=1, le=20)
    target_rir: int = Field(ge=0, le=10)
    sleep_hours: float = Field(ge=0, le=24)
    fatigue_1_5: int = Field(ge=1, le=5)
    soreness_1_5: int = Field(ge=1, le=5)
    previous_completion_rate: float = Field(ge=0, le=1)
    threshold: float = Field(default=0.8, gt=0, le=1)


@lru_cache(maxsize=1)
def load_model():
    # Only load a model artifact created locally by our training script.
    artifact = joblib.load(MODEL_PATH)
    # Verify that the saved model uses the expected feature order.
    expected = ["relative_load", "prescribed_reps", "target_rir", "sleep_hours",
                "fatigue_1_5", "soreness_1_5", "previous_completion_rate"]
    if artifact.get("features") != expected:
        raise ValueError("Model feature schema does not match the API")
    return artifact["model"]


# Weight prediction
# -----------------
@router.post("/recommend")
def recommend_weight(request: RecommendationRequest, user=Depends(get_current_user)):
    # This endpoint is read-only: it never changes workouts or stored sets.
    # Generate candidate weights from 55% to 100% of the reference 1RM.
    low = max(5, int(np.ceil(request.estimated_1rm * 0.55 / 5) * 5))
    high = int(np.floor(request.estimated_1rm / 5) * 5)
    weights = np.arange(low, high + 1, 5)
    if not len(weights):
        raise HTTPException(
            status_code=422, detail="No candidate weights for this 1RM")
    try:
        model = load_model()
        # Build one feature row for each candidate weight.
        features = np.array([
            [weight / request.estimated_1rm, request.prescribed_reps,
             request.target_rir, request.sleep_hours, request.fatigue_1_5,
             request.soreness_1_5, request.previous_completion_rate]
            for weight in weights
        ])
        # Predict the probability of success for each candidate.
        probabilities = model.predict_proba(features)[:, 1]
        accepted = np.where(probabilities >= request.threshold)[0]
        # Choose the heaviest qualifying weight, or the highest probability if none qualify.
        selected = int(
            accepted[-1]) if len(accepted) else int(np.argmax(probabilities))
        return {
            "target_lift": request.target_lift,
            "weight_lb": int(weights[selected]),
            "estimated_success_probability": round(float(probabilities[selected]), 3),
            "meets_threshold": bool(len(accepted)),
            "source": "random_forest",
            "experimental": True,
            "explanation": "Candidate weights were evaluated using your prescribed reps, RIR, readiness, and prior completion rate.",
        }
    except (FileNotFoundError, OSError, ValueError, KeyError, ImportError) as exc:
        # Phase/RIR prescriptions remain untouched; report an unavailable model
        # rather than inventing a recommendation without workout context.
        raise HTTPException(
            status_code=503, detail="ML model unavailable; use existing workout recommendation") from exc


# Workout readiness and phase prescriptions
# -----------------------------------------
class WorkoutReadiness(BaseModel):
    # Only the pre-workout check-in is entered by the user.
    sleep_hours: float = Field(ge=0, le=24)
    fatigue_1_5: int = Field(ge=1, le=5)
    soreness_1_5: int = Field(ge=1, le=5)
    threshold: float = Field(default=0.8, gt=0, le=1)


# Match the existing backend's 12-week primary lift prescription.
# This is intentionally limited to the program's TARGET lift.
_PHASES = {
    "foundation": {"A": (4, 8), "B": (4, 10), "C": (4, 9)},
    "strength": {"A": (4, 4), "B": (4, 6), "C": (4, 5)},
    "intensification": {"A": (3, 2), "B": (3, 4), "C": (3, 3)},
    "taper": {"A": (2, 3), "B": (2, 5)},
}


def _phase_for_week(week):
    # Return the phase name and target RIR for the current week.
    if week <= 4:
        return "foundation", 3
    if week <= 8:
        return "strength", 2
    if week <= 11:
        return "intensification", 1
    return "taper", 4


# Workout-specific recommendations
# --------------------------------
@router.post("/programs/{program_id}/weeks/{week}/days/{day}/recommend")
def recommend_for_workout(
    program_id: int, week: int, day: int, readiness: WorkoutReadiness,
    user=Depends(get_current_user),
):
    # Read the program and history, then save the check-in without changing workout sets.
    with SessionLocal() as database:
        program = database.scalar(select(Program).where(
            Program.id == program_id, Program.user_id == user.id))
        if program is None:
            raise HTTPException(status_code=404, detail="Program not found")
        if program.template_id != "strength_12_week_v1":
            raise HTTPException(
                status_code=400, detail="Only 12-week template programs are supported")
        if not 1 <= week <= program.selected_weeks or not 0 <= day <= 6:
            raise HTTPException(status_code=400, detail="Invalid week or day")
        scheduled = database.scalar(select(WorkoutDay).where(
            WorkoutDay.program_id == program_id, WorkoutDay.day_of_week == day))
        if scheduled is None or scheduled.primary_session not in ("A", "B", "C"):
            raise HTTPException(
                status_code=400, detail="This day is not a target-lift workout")
        phase, target_rir = _phase_for_week(week)
        prescription = _PHASES[phase].get(scheduled.primary_session)
        if prescription is None:
            raise HTTPException(
                status_code=400, detail="This session has no prescribed target lift")

        # Verify any existing workout still targets the program lift.
        current = database.scalar(select(WorkoutSession).options(
            selectinload(WorkoutSession.exercises).selectinload(
                WorkoutExercise.sets)
        ).where(WorkoutSession.program_id == program_id,
                WorkoutSession.week_number == week,
                WorkoutSession.day_of_week == day))
        if current is not None:
            if current.status == "completed":
                raise HTTPException(
                    status_code=409, detail="Workout already completed")
            if current.primary_session != scheduled.primary_session or not any(
                exercise.is_primary and exercise.exercise_name.strip(
                ).lower() == program.lift.strip().lower()
                for exercise in current.exercises
            ):
                raise HTTPException(
                    status_code=409, detail="Workout target lift does not match program")

        # Check-ins can be revised until the workout is finished.
        if current is None:
            raise HTTPException(409, "Open the workout before checking in")
        saved = database.get(WorkoutMLCheckIn, current.id)

        # Use the most recent completed matching target-lift session, never future workouts.
        history = database.scalars(select(WorkoutSession).options(
            selectinload(WorkoutSession.exercises).selectinload(
                WorkoutExercise.sets)
        ).where(
            WorkoutSession.program_id == program_id,
            WorkoutSession.status == "completed",
            (WorkoutSession.week_number * 7 +
             WorkoutSession.day_of_week) < (week * 7 + day),
        ).order_by(WorkoutSession.week_number.desc(),
                   WorkoutSession.day_of_week.desc())).all()

        # Neutral bootstrap when no prior target-lift data exists.
        completion_rate = 0.5
        history_week = None
        for session in history:
            primary = next((exercise for exercise in session.exercises
                            if exercise.is_primary and exercise.exercise_name.strip().lower() == program.lift.strip().lower()), None)
            if primary is None:
                continue
            working = [st for st in primary.sets if st.set_type == "working"]
            if not working:
                continue
            # Count prescribed reps as achieved only when the set is complete.
            prior_phase, _ = _phase_for_week(session.week_number)
            prior_rx = _PHASES[prior_phase].get(session.primary_session, None)
            required_reps = prior_rx[1] if prior_rx else None
            if required_reps is None:
                continue
            completion_rate = sum(bool(st.completed and st.rir != -1 and st.reps is not None and st.reps >= required_reps)
                                  for st in working) / len(working)
            history_week = session.week_number
            break

        # Use the program's starting PR as the 1RM reference, consistent with
        # its phase prescription. Do not infer a new max from a single set.
        if program.starting_pr <= 0:
            raise HTTPException(status_code=422, detail="Invalid starting PR")
        result = recommend_weight(RecommendationRequest(
            target_lift=program.lift,
            estimated_1rm=program.starting_pr,
            prescribed_reps=prescription[1],
            target_rir=target_rir,
            sleep_hours=readiness.sleep_hours,
            fatigue_1_5=readiness.fatigue_1_5,
            soreness_1_5=readiness.soreness_1_5,
            previous_completion_rate=completion_rate,
            threshold=readiness.threshold,
        ), user=user)
        # Save the exact inputs used by the model for future training and charts.
        if saved is None:
            saved = WorkoutMLCheckIn(session_id=current.id)
            database.add(saved)
        values = dict(sleep_hours=readiness.sleep_hours,
                      fatigue_1_5=readiness.fatigue_1_5,
                      soreness_1_5=readiness.soreness_1_5,
                      estimated_1rm=program.starting_pr,
                      prescribed_reps=prescription[1], target_rir=target_rir,
                      previous_completion_rate=completion_rate,
                      threshold=readiness.threshold, weight_lb=result["weight_lb"],
                      estimated_success_probability=result["estimated_success_probability"],
                      meets_threshold=result["meets_threshold"], applied_to_workout=False)
        for name, value in values.items():
            setattr(saved, name, value)
        database.commit()
        return {
            **result,
            "program_id": program_id,
            "week": week,
            "day": day,
            "phase": phase,
            "primary_session": scheduled.primary_session,
            "prescribed_sets": prescription[0],
            "prescribed_reps": prescription[1],
            "target_rir": target_rir,
            "previous_completion_rate": round(completion_rate, 3),
            "history_source_week": history_week,
            "applied_to_workout": False,
        }


# Apply a saved recommendation
# ----------------------------
class ApplyMLWeight(BaseModel):
    weight_lb: int = Field(ge=5, le=2000)


@router.post("/programs/{program_id}/weeks/{week}/days/{day}/apply")
def apply_ml_weight(program_id: int, week: int, day: int, payload: ApplyMLWeight,
                    user=Depends(get_current_user)):
    # Apply only to unfinished working sets in an unfinished workout.
    if payload.weight_lb % 5:
        raise HTTPException(
            status_code=422, detail="Weight must be a multiple of 5 lb")
    with SessionLocal() as database:
        program = database.scalar(select(Program).where(
            Program.id == program_id, Program.user_id == user.id))
        if program is None:
            raise HTTPException(status_code=404, detail="Program not found")
        if program.template_id != "strength_12_week_v1" or not 1 <= week <= program.selected_weeks or not 0 <= day <= 6:
            raise HTTPException(
                status_code=400, detail="Invalid template, week, or day")
        scheduled = database.scalar(select(WorkoutDay).where(
            WorkoutDay.program_id == program_id, WorkoutDay.day_of_week == day))
        phase, _ = _phase_for_week(week)
        rx = _PHASES[phase].get(
            scheduled.primary_session) if scheduled else None
        if rx is None:
            raise HTTPException(
                status_code=400, detail="No target-lift prescription for this day")
        session = database.scalar(select(WorkoutSession).options(
            selectinload(WorkoutSession.exercises).selectinload(
                WorkoutExercise.sets)
        ).where(WorkoutSession.program_id == program_id,
                WorkoutSession.week_number == week, WorkoutSession.day_of_week == day))
        if session is None or session.status == "completed" or session.primary_session != scheduled.primary_session:
            raise HTTPException(
                status_code=409, detail="Open an unfinished target-lift workout first")
        primary = next((ex for ex in session.exercises if ex.is_primary and
                        ex.exercise_name.strip().lower() == program.lift.strip().lower()), None)
        if primary is None:
            raise HTTPException(
                status_code=409, detail="Target lift not found")
        working = sorted((s for s in primary.sets if s.set_type ==
                         "working"), key=lambda s: s.set_order)
        if len(working) != rx[0]:
            raise HTTPException(
                status_code=409, detail="Working-set count does not match prescription")
        # Only accept the recommendation actually saved for this workout.
        checkin = database.get(WorkoutMLCheckIn, session.id)
        if checkin is None or checkin.weight_lb != payload.weight_lb:
            raise HTTPException(409, "Request a current recommendation first")
        checkin.applied_to_workout = True
        # Update only working sets that have not been completed.
        updated_sets = 0
        for s in working:
            if s.completed:
                continue
            s.weight = payload.weight_lb
            # An unfinished set has not been confirmed at this new weight.
            s.rir = None
            s.reps = rx[1]
            updated_sets += 1
        database.commit()
        return {"applied": True, "weight_lb": payload.weight_lb,
                "updated_sets": updated_sets,
                "prescribed_reps": rx[1], "prescribed_sets": rx[0]}


# Retrieve a saved check-in
# -------------------------
@router.get("/programs/{program_id}/weeks/{week}/days/{day}/check-in")
def get_check_in(program_id: int, week: int, day: int,
                 user=Depends(get_current_user)):
    # Restore the saved check-in only for the signed-in owner's workout.
    with SessionLocal() as database:
        checkin = database.scalar(select(WorkoutMLCheckIn)
                                  .join(WorkoutSession, WorkoutSession.id == WorkoutMLCheckIn.session_id)
                                  .join(Program, Program.id == WorkoutSession.program_id)
                                  .where(Program.id == program_id, Program.user_id == user.id,
                                         WorkoutSession.week_number == week, WorkoutSession.day_of_week == day))
        if checkin is None:
            return None
        return {name: getattr(checkin, name) for name in (
            "sleep_hours", "fatigue_1_5", "soreness_1_5", "weight_lb",
            "estimated_success_probability", "meets_threshold", "applied_to_workout",
            "threshold", "previous_completion_rate", "target_rir", "prescribed_reps")}
