"""Read-only progress statistics for a user's program."""
from collections import defaultdict

from database import SessionLocal
from dependencies import get_current_user
from fastapi import APIRouter, Depends, HTTPException, Query
from models import (Program, WorkoutDay, WorkoutExercise, WorkoutMLCheckIn,
                    WorkoutSession)
from sqlalchemy import select
from sqlalchemy.orm import selectinload

router = APIRouter()


# Program progress endpoint
@router.get('/programs/{program_id}/progress')
def get_progress(
    program_id: int,
    user=Depends(get_current_user),
    start_week: int = Query(1, ge=1),
    end_week: int | None = Query(None, ge=1),
):
    with SessionLocal() as db:
        # Find the program and verify that it belongs to the signed-in user.
        program = db.scalar(select(Program).where(
            Program.id == program_id, Program.user_id == user.id))
        if program is None:
            raise HTTPException(404, 'Program not found')
        # Limit statistics to the requested program weeks.
        end_week = program.selected_weeks if end_week is None else end_week
        if start_week > end_week or end_week > program.selected_weeks:
            raise HTTPException(400, 'Invalid program week range')

        # Load completed workouts and their exercise logs within the selected weeks.
        sessions = db.scalars(select(WorkoutSession).where(
            WorkoutSession.program_id == program_id, WorkoutSession.status == 'completed',
            WorkoutSession.week_number >= start_week,
            WorkoutSession.week_number <= end_week
        ).options(selectinload(WorkoutSession.exercises).selectinload(WorkoutExercise.sets))
            .order_by(WorkoutSession.week_number, WorkoutSession.day_of_week)).all()
        # Count scheduled workouts using the weekly split, excluding rest days.
        days = db.scalars(select(WorkoutDay).where(
            WorkoutDay.program_id == program_id)).all()
        scheduled = sum(d.workout_name.strip().lower() !=
                        'rest' for d in days) * (end_week - start_week + 1)
        # Load saved readiness check-ins for completed workouts.
        checkins = {c.session_id: c for c in db.scalars(select(WorkoutMLCheckIn).join(
            WorkoutSession, WorkoutSession.id == WorkoutMLCheckIn.session_id).where(
            WorkoutSession.program_id == program_id, WorkoutSession.status == 'completed',
            WorkoutSession.week_number >= start_week,
            WorkoutSession.week_number <= end_week)).all()}
        # Initialize the chart data and set counters.
        weekly = defaultdict(float)
        session_volume = []
        exercises = {}
        strength, recovery = [], []
        logged = failed = 0
        # Only completed working sets count; warm-ups and unlogged prescriptions do not.
        for session in sessions:
            label = f'W{session.week_number} D{session.day_of_week + 1}'
            total_volume = 0
            best = None
            session_weights = {}
            weekly[session.week_number] += 0
            for exercise in session.exercises:
                for st in exercise.sets:
                    if st.set_type != 'working' or not st.completed or st.weight is None or st.reps is None:
                        continue
                    # Count logged and failed sets and calculate volume as weight times reps.
                    logged += 1
                    failed += int(st.rir == -1)
                    weekly[session.week_number] += st.weight * st.reps
                    total_volume += st.weight * st.reps
                    if st.reps <= 0 or st.weight <= 0:
                        continue
                    # Track the heaviest completed weight for each exercise in this session.
                    key = exercise.exercise_id
                    exercises.setdefault(
                        key, {'id': key, 'name': exercise.exercise_name, 'points': []})
                    session_weights[key] = max(
                        session_weights.get(key, 0), st.weight)
                    # Epley estimate with RIR, excluding failed sets and high-rep estimates.
                    if exercise.is_primary and st.rir is not None and 0 <= st.rir < 10 and st.reps + st.rir <= 12:
                        effective = st.reps + st.rir
                        estimate = st.weight if effective == 1 else st.weight * \
                            (1 + effective / 30)
                        best = max(best or 0, estimate)
            # Save total workout volume and the heaviest weight for each exercise.
            session_volume.append(
                {'label': label, 'value': round(total_volume, 1)})
            for key, weight in session_weights.items():
                exercises[key]['points'].append(
                    {'label': label, 'value': round(weight, 1)})
            # Save the best estimated 1RM for the primary lift.
            if best is not None:
                strength.append({'label': label, 'value': round(best, 1)})
            # Include recovery data when a saved check-in exists.
            c = checkins.get(session.id)
            if c:
                recovery.append({'label': label, 'sleep': c.sleep_hours,
                                'fatigue': c.fatigue_1_5, 'soreness': c.soreness_1_5})
        # Return the statistics and chart data to the frontend.
        return {'lift': program.lift, 'start': program.starting_pr, 'goal': program.goal_pr,
                'program_weeks': program.selected_weeks, 'completed': len(sessions), 'scheduled': scheduled, 'logged': logged, 'failed': failed,
                'strength': strength, 'exercises': sorted(exercises.values(), key=lambda e: e['name']),
                'volume': [{'label': f'W{w}', 'value': round(v, 1)} for w, v in sorted(weekly.items())],
                'session_volume': session_volume, 'recovery': recovery}
