# API endpoints for the Strength AI backend.
from datetime import datetime, timezone

from auth import create_access_token, hash_password, verify_password
from database import SessionLocal, engine, test_connection
from dependencies import get_current_user
from fastapi import Depends, FastAPI, HTTPException, Response
from ml_recommendations import router as ml_router
from models import (Base, Program, User, WorkoutCategory, WorkoutDay,
                    WorkoutExercise, WorkoutSession, WorkoutSet)
from progress import router as progress_router
from schemas import (AccountDelete, AccountUpdate, ProgramCreate,
                     ProgramResponse, ProgramUpdate, TokenResponse, UserCreate,
                     UserLogin, UserResponse, WorkoutCategorySave,
                     WorkoutDayResponse, WorkoutSessionResponse,
                     WorkoutSessionSave, WorkoutSplitSave)
from sqlalchemy import select, text
from sqlalchemy.orm import selectinload

# Create the FastAPI application.
app = FastAPI()
app.include_router(ml_router)
app.include_router(progress_router)

# Create database tables that do not already exist.
Base.metadata.create_all(bind=engine)


# Backend health checks
# ---------------------
# Basic endpoint to check that the backend is running.
@app.get("/")
def root():
    return {"message": "Strength AI backend is running"}


# Check the connection to our PostgreSQL database.
@app.get("/database-test")
def database_test():
    database_name = test_connection()

    return {
        "status": "connected",
        "database": database_name,
    }


# Authentication and account management
# -------------------------------------
# Create a new Strength AI account.
@app.post("/auth/register", response_model=UserResponse, status_code=201)
def register_user(user_data: UserCreate):
    with SessionLocal() as database:
        # Check whether the email is already registered.
        existing_user = database.scalar(
            select(User).where(User.email == user_data.email)
        )

        if existing_user:
            raise HTTPException(
                status_code=409,
                detail="Email is already registered",
            )

        # Hash the password before storing it.
        hashed_password = hash_password(user_data.password)

        new_user = User(
            email=user_data.email,
            password_hash=hashed_password,
        )

        database.add(new_user)
        database.commit()
        database.refresh(new_user)

        return new_user


# Sign in to an existing Strength AI account.
@app.post("/auth/login", response_model=TokenResponse)
def login_user(user_data: UserLogin):
    with SessionLocal() as database:
        # Find the user by email.
        user = database.scalar(
            select(User).where(User.email == user_data.email)
        )

        # Check the email and password.
        if not user or not verify_password(
            user_data.password,
            user.password_hash,
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password",
            )

        # Create a token for the signed-in user.
        access_token = create_access_token(user.id)

        return {
            "access_token": access_token,
            "token_type": "bearer",
        }


# Get information for the currently signed-in user.
@app.get("/account", response_model=UserResponse)
def get_account(
    current_user: User = Depends(get_current_user),
):
    return current_user


# Update information for the currently signed-in user.
@app.patch("/account", response_model=UserResponse)
def update_account(
    account_data: AccountUpdate,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Get the current user from the database.
        user = database.get(User, current_user.id)

        if user is None:
            raise HTTPException(
                status_code=404,
                detail="User not found",
            )

        # Verify the user's current password before making changes.
        if not verify_password(
            account_data.current_password,
            user.password_hash,
        ):
            raise HTTPException(
                status_code=401,
                detail="Current password is incorrect",
            )

        # Update the email if a new email was provided.
        if account_data.email is not None:
            existing_user = database.scalar(
                select(User).where(
                    User.email == account_data.email,
                    User.id != user.id,
                )
            )

            if existing_user:
                raise HTTPException(
                    status_code=409,
                    detail="Email is already registered",
                )

            user.email = account_data.email

        # Update the password if a new password was provided.
        if account_data.new_password is not None:
            if len(account_data.new_password) < 8:
                raise HTTPException(
                    status_code=400,
                    detail="New password must be at least 8 characters",
                )

            user.password_hash = hash_password(
                account_data.new_password
            )

        database.commit()
        database.refresh(user)

        return user


# Delete the currently signed-in user's account.
@app.delete("/account")
def delete_account(
    account_data: AccountDelete,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Get the current user from the database.
        user = database.get(User, current_user.id)

        if user is None:
            raise HTTPException(
                status_code=404,
                detail="User not found",
            )

        # Verify the user's password before deleting the account.
        if not verify_password(
            account_data.password,
            user.password_hash,
        ):
            raise HTTPException(
                status_code=401,
                detail="Password is incorrect",
            )

        # Delete the user from the database.
        database.delete(user)
        database.commit()

        return {
            "message": "Account deleted successfully"
        }


# Strength progression programs
# -----------------------------
# Create a new strength progression program.
@app.post("/programs", response_model=ProgramResponse, status_code=201)
def create_program(
    program_data: ProgramCreate,
    current_user: User = Depends(get_current_user),
):
    # Only the 12-week template is available for new programs.
    # Legacy clients without a template ID are still accepted as 12-week programs.
    if program_data.template_id not in (None, "strength_12_week_v1"):
        raise HTTPException(
            status_code=400, detail="Unsupported program template")
    if program_data.selected_weeks != 12 or program_data.recommended_weeks != 12:
        raise HTTPException(
            status_code=400, detail="New programs must use the 12-week template")

    with SessionLocal() as database:
        new_program = Program(
            user_id=current_user.id,
            template_id="strength_12_week_v1",
            start_date=program_data.start_date or datetime.now(
                timezone.utc).date(),
            lift=program_data.lift,
            starting_pr=program_data.starting_pr,
            goal_pr=program_data.goal_pr,
            goal_increase_percent=program_data.goal_increase_percent,
            recommended_weeks=program_data.recommended_weeks,
            selected_weeks=program_data.selected_weeks,
            initial_attainability=program_data.initial_attainability,
            current_attainability=program_data.initial_attainability,
            status="saved",
        )

        database.add(new_program)
        database.commit()
        database.refresh(new_program)

        return new_program


# Get all programs for the currently signed-in user.
@app.get("/programs", response_model=list[ProgramResponse])
def get_programs(
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        programs = database.scalars(
            select(Program)
            .where(Program.user_id == current_user.id)
            .order_by(Program.created_at.desc())
        ).all()

        return programs


# Return the single active program, if one exists.
@app.get("/programs/active", response_model=ProgramResponse | None)
def get_active_program(current_user: User = Depends(get_current_user)):
    with SessionLocal() as database:
        return database.scalar(select(Program).where(
            Program.user_id == current_user.id,
            Program.status == "active",
        ))


# Start or resume a saved program and pause the previously active one.
@app.post("/programs/{program_id}/activate", response_model=ProgramResponse)
def activate_program(program_id: int, current_user: User = Depends(get_current_user)):
    with SessionLocal() as database:
        # Lock the account row to serialize switches for this user.
        database.scalar(select(User).where(
            User.id == current_user.id).with_for_update())
        program = database.scalar(select(Program).where(
            Program.id == program_id, Program.user_id == current_user.id,
        ))
        if program is None:
            raise HTTPException(status_code=404, detail="Program not found")
        if program.status == "completed":
            raise HTTPException(
                status_code=409, detail="Completed programs cannot be resumed")
        if program.status not in ("saved", "paused", "active"):
            raise HTTPException(
                status_code=409, detail="Program has an unsupported status")
        # A program must have a completed weekly schedule before it can start.
        scheduled_days = database.scalars(select(WorkoutDay).where(
            WorkoutDay.program_id == program.id,
        )).all()
        if len(scheduled_days) != 7:
            raise HTTPException(
                status_code=409, detail="Save the weekly schedule before starting this program")
        for other in database.scalars(select(Program).where(
            Program.user_id == current_user.id,
            Program.status == "active",
            Program.id != program.id,
        )).all():
            other.status = "paused"
        program.status = "active"
        database.commit()
        database.refresh(program)
        return program


# Get one program for the currently signed-in user.
@app.get("/programs/{program_id}", response_model=ProgramResponse)
def get_program(
    program_id: int,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        return program


# Update one program for the currently signed-in user.
@app.patch("/programs/{program_id}", response_model=ProgramResponse)
def update_program(
    program_id: int,
    program_data: ProgramUpdate,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Find the program and make sure it belongs to the current user.
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        # Allow changing the calendar start without altering workout logs.
        if program_data.start_date is not None:
            program.start_date = program_data.start_date

        # Update the goal PR if a new goal was provided.
        if program_data.goal_pr is not None:
            if program_data.goal_pr <= program.starting_pr:
                raise HTTPException(
                    status_code=400,
                    detail="Goal PR must be greater than the starting PR",
                )

            goal_increase_percent = (
                (program_data.goal_pr - program.starting_pr)
                / program.starting_pr
            ) * 100

            # Strength AI currently supports goals between 2.5% and 25%.
            if goal_increase_percent < 2.5 or goal_increase_percent > 25:
                raise HTTPException(
                    status_code=400,
                    detail="Goal PR must be between 2.5% and 25% above the starting PR",
                )

            program.goal_pr = program_data.goal_pr
            program.goal_increase_percent = round(
                goal_increase_percent,
                1,
            )

        # Template programs have a fixed duration; legacy programs keep existing behavior.
        if (program.template_id == "strength_12_week_v1"
                and program_data.selected_weeks is not None
                and program_data.selected_weeks != 12):
            raise HTTPException(
                status_code=400, detail="12-week template duration cannot be changed")

        # Update the program length if a new length was provided.
        if program_data.selected_weeks is not None:
            allowed_weeks = [6, 8, 10, 12, 14]

            if program_data.selected_weeks not in allowed_weeks:
                raise HTTPException(
                    status_code=400,
                    detail="Program length must be 6, 8, 10, 12, or 14 weeks",
                )

            # Do not allow a program to become shorter than its current week.
            if program_data.selected_weeks < program.current_week:
                raise HTTPException(
                    status_code=400,
                    detail="Program length cannot be shorter than the current week",
                )

            program.selected_weeks = program_data.selected_weeks

        # Update the program status if a new status was provided.
        if program_data.status is not None:
            allowed_statuses = ["completed"]

            if program_data.status not in allowed_statuses:
                raise HTTPException(
                    status_code=400,
                    detail="Use Start/Resume to activate programs; only completed is allowed here",
                )

            program.status = program_data.status

        # Recalculate the current attainability using the updated
        # goal increase and program length.
        increase = program.goal_increase_percent

        # Base score ranges from about 95 for a 2.5% increase
        # to about 55 for a 25% increase.
        base_score = (
            95 - ((increase - 2.5) / (25 - 2.5)) * 40
        )

        # Determine the recommended program length for the goal.
        if increase <= 5:
            recommended_weeks = 6
        elif increase <= 10:
            recommended_weeks = 8
        elif increase <= 15:
            recommended_weeks = 10
        elif increase <= 20:
            recommended_weeks = 12
        else:
            recommended_weeks = 14

        # Compare the selected program length to the recommended length.
        week_difference = (
            program.selected_weeks - recommended_weeks
        )

        # Longer programs increase attainability while shorter
        # programs decrease attainability.
        if week_difference > 0:
            adjustment = (week_difference / 2) * 4
        elif week_difference < 0:
            adjustment = (week_difference / 2) * 5
        else:
            adjustment = 0

        calculated_attainability = round(
            base_score + adjustment
        )

        # Keep the score within the allowed range.
        calculated_attainability = max(
            20,
            min(99, calculated_attainability),
        )

        # Save the updated attainability separately from the
        # original attainability recorded when the program was created.
        program.current_attainability = (0 if program.template_id == "strength_12_week_v1"
                                         else calculated_attainability)

        database.commit()
        database.refresh(program)

        return program


# Delete one program for the currently signed-in user.
@app.delete("/programs/{program_id}")
def delete_program(
    program_id: int,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Find the program and make sure it belongs to the current user.
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        # Delete the program from the database.
        database.delete(program)
        database.commit()

        return {
            "message": "Program deleted successfully"
        }


# Weekly workout schedules
# ------------------------
# Get the weekly workout split for a strength progression program.
@app.get(
    "/programs/{program_id}/workout-split",
    response_model=list[WorkoutDayResponse],
)
def get_workout_split(
    program_id: int,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Make sure the program belongs to the current user.
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        # Return the workout days in Monday-to-Sunday order.
        workout_days = database.scalars(
            select(WorkoutDay)
            .where(WorkoutDay.program_id == program_id)
            .order_by(WorkoutDay.day_of_week)
        ).all()

        return workout_days


# Create or replace the weekly workout split for a program.
@app.put(
    "/programs/{program_id}/workout-split",
    response_model=list[WorkoutDayResponse],
)
def save_workout_split(
    program_id: int,
    split_data: WorkoutSplitSave,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Make sure the program belongs to the current user.
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        # A weekly split must contain exactly seven days.
        if len(split_data.days) != 7:
            raise HTTPException(
                status_code=400,
                detail="A workout split must contain exactly seven days",
            )

        # Make sure each weekday appears exactly once.
        weekdays = [day.day_of_week for day in split_data.days]

        if sorted(weekdays) != list(range(7)):
            raise HTTPException(
                status_code=400,
                detail="Workout split must contain Monday through Sunday exactly once",
            )

        # Require one A, one B, and one C primary lift session.
        primary_sessions = [
            day.primary_session
            for day in split_data.days
            if day.primary_session is not None
        ]

        if sorted(primary_sessions) != ["A", "B", "C"]:
            raise HTTPException(
                status_code=400,
                detail="Workout split must contain exactly one primary session A, B, and C",
            )

        # Make sure workout names and muscle groups are valid.
        for day in split_data.days:
            if not day.workout_name.strip() or len(day.workout_name) > 100:
                raise HTTPException(
                    status_code=400,
                    detail="Each workout day must have a valid name (1-100 characters)",
                )

            if any(not group.strip() for group in day.muscle_groups):
                raise HTTPException(
                    status_code=400,
                    detail="Muscle group names cannot be empty",
                )

            # Rest days should not contain primary sessions or exercises.
            if day.workout_name.strip().lower() == "rest":
                if day.primary_session is not None or day.muscle_groups:
                    raise HTTPException(
                        status_code=400,
                        detail="Rest days cannot contain muscle groups or primary sessions",
                    )

        # Remove the previous weekly template, if one exists.
        old_days = database.scalars(
            select(WorkoutDay).where(
                WorkoutDay.program_id == program_id
            )
        ).all()

        for old_day in old_days:
            database.delete(old_day)

        # Flush deletes before inserting replacement days.
        database.flush()

        # Save the new weekly workout template.
        new_days = []

        for day in split_data.days:
            workout_day = WorkoutDay(
                program_id=program_id,
                day_of_week=day.day_of_week,
                workout_name=day.workout_name.strip(),
                muscle_groups=day.muscle_groups,
                primary_session=day.primary_session,
            )

            database.add(workout_day)
            new_days.append(workout_day)

        database.commit()

        for day in new_days:
            database.refresh(day)

        return sorted(new_days, key=lambda day: day.day_of_week)

# Delete the weekly workout split without deleting the program.


@app.delete("/programs/{program_id}/workout-split")
def delete_workout_split(
    program_id: int,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Make sure the program belongs to the current user.
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        workout_days = database.scalars(
            select(WorkoutDay).where(
                WorkoutDay.program_id == program_id
            )
        ).all()

        for day in workout_days:
            database.delete(day)

        database.commit()

        return {
            "message": "Workout split deleted successfully"
        }


# Previous workout performance
# ----------------------------
# Read the latest completed matching primary session from an earlier week.
# This endpoint never changes workout history.
@app.get("/programs/{program_id}/weeks/{week}/progression-source/{session_letter}")
def get_progression_source(
    program_id: int,
    week: int,
    session_letter: str,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        program = database.scalar(select(Program).where(
            Program.id == program_id, Program.user_id == current_user.id))
        if program is None:
            raise HTTPException(status_code=404, detail="Program not found")
        if program.template_id != "strength_12_week_v1":
            raise HTTPException(
                status_code=400, detail="Progression requires a 12-week template")
        if not 1 <= week <= program.selected_weeks or session_letter not in ("A", "B", "C"):
            raise HTTPException(
                status_code=400, detail="Invalid week or session")

        sessions = database.scalars(select(WorkoutSession).options(
            selectinload(WorkoutSession.exercises).selectinload(
                WorkoutExercise.sets)
        ).where(
            WorkoutSession.program_id == program_id,
            WorkoutSession.week_number < week,
            WorkoutSession.primary_session == session_letter,
            WorkoutSession.status == "completed",
        ).order_by(WorkoutSession.week_number.desc(), WorkoutSession.completed_at.desc())).all()

        # Do not fall back to an older session if the latest completed one
        # has incomplete primary-lift data. This avoids masking poor sessions.
        if not sessions:
            return {"source": None}
        source = sessions[0]
        primary = next((ex for ex in source.exercises if ex.is_primary), None)
        if primary is None or primary.exercise_name.strip().lower() != program.lift.strip().lower():
            return {"source": None}
        sets = sorted((s for s in primary.sets if s.set_type == "working"),
                      key=lambda s: s.set_order)
        if len(sets) != _prescription(source.week_number, source.primary_session)[0] or any(not s.completed or s.weight is None or
                                                                                            s.weight <= 0 or s.reps is None or (s.reps <= 0 and s.rir != -1) or
                                                                                            s.rir is None for s in sets):
            return {"source": None}
        return {"source": {
            "week": source.week_number,
            "session": source.primary_session,
            "sets": [{"weight": s.weight, "reps": s.reps, "rir": s.rir} for s in sets],
        }}


# Primary lift prescriptions and RIR progression
# ----------------------------------------------
# All 12-week primary-lift prescriptions are owned by the backend.
_PRIMARY_PRESCRIPTIONS = {
    # (working sets, reps, starting fraction of the selected target lift's PR)
    "foundation": {"A": (4, 8, .70), "B": (4, 10, .60), "C": (4, 9, .65)},
    "strength": {"A": (4, 4, .80), "B": (4, 6, .70), "C": (4, 5, .75)},
    "intensification": {"A": (3, 2, .875), "B": (3, 4, .775), "C": (3, 3, .825)},
    "taper": {"A": (2, 3, .60), "B": (2, 5, .50)},
}


def _prescription(week, letter):
    # Find the training phase and return its session prescription.
    phase = "foundation" if week <= 4 else "strength" if week <= 8 else "intensification" if week <= 11 else "taper"
    return _PRIMARY_PRESCRIPTIONS[phase].get(letter)


def _phase_target_rir(week):
    # Return the target RIR for the current training phase.
    return 3 if week <= 4 else 2 if week <= 8 else 1 if week <= 11 else 4


def _round_five(value):
    # Round the weight to the nearest five pounds, with a five-pound minimum.
    return max(5, int(value / 5 + .5) * 5)


def _next_weight(weight, actual_rir, target_rir):
    # A failed set reduces the next weight by five percent.
    if actual_rir == -1:
        return _round_five(weight * .95)
    gap = actual_rir - target_rir
    magnitude = abs(gap)
    percentage = 0 if magnitude < .5 else (
        5 if magnitude >= 2.5 else 3 if magnitude >= 1.5 else 1.5)
    if gap < 0:
        percentage = -percentage
    return _round_five(weight * (1 + percentage / 100))


def _primary_sets(start_weight, reps, working_count):
    # Build three warm-up sets followed by the prescribed working sets.
    warmups = [(_round_five(start_weight * factor), count)
               for factor, count in ((.35, 10), (.50, 10), (.70, 10))]
    return [("warmup", w, r) for w, r in warmups] + [("working", start_weight, reps)] * working_count


def _create_primary_workout(database, program, week, day, scheduled):
    # Find the prescription for the scheduled primary session.
    prescription = _prescription(week, scheduled.primary_session)
    if prescription is None:
        return None  # Week 12 C is an optional assessment.
    adjustment = .95 if "deadlift" in program.lift.lower() else 1
    start_weight = _round_five(
        program.starting_pr * prescription[2] * adjustment)
    # Create the workout before adding its categories and exercises.
    session = WorkoutSession(program_id=program.id, week_number=week, day_of_week=day,
                             workout_name=scheduled.workout_name, primary_session=scheduled.primary_session,
                             status="in_progress")
    database.add(session)
    database.flush()
    # Add the default workout categories.
    for index, name in enumerate(("Primary Lift", "Secondary Lifts", "Accessory Work", "Additional Exercises")):
        database.add(WorkoutCategory(session_id=session.id,
                     name=name, category_order=index))
    # Create the primary exercise for the program lift.
    primary = WorkoutExercise(session_id=session.id, exercise_id=program.lift.lower().replace(" ", "-"),
                              exercise_name=program.lift, muscle_group="Primary", category_name="Primary Lift",
                              exercise_order=0, is_primary=True)
    database.add(primary)
    database.flush()
    # Save the prescribed warm-up and working sets.
    for index, (kind, weight, reps) in enumerate(_primary_sets(start_weight, prescription[1], prescription[0])):
        database.add(WorkoutSet(workout_exercise_id=primary.id, set_order=index,
                                set_type=kind, weight=weight, reps=reps, rir=None, completed=False))
    database.flush()
    return session


def _validated_primary_sets(submitted, existing, week, letter):
    """Ignore client-supplied primary weights/reps; calculate them from stored prescription."""
    prescription = _prescription(week, letter)
    if prescription is None:
        return submitted
    ordered = sorted(submitted, key=lambda item: item.set_order)
    previous = sorted(existing, key=lambda item: item.set_order)
    # Warm-ups are optional and editable; only working-set count is fixed.
    warmups = [item for item in ordered if item.set_type == "warmup"]
    working = [item for item in ordered if item.set_type == "working"]
    previous_working = [
        item for item in previous if item.set_type == "working"]
    if len(working) != prescription[0] or len(previous_working) != prescription[0]:
        raise HTTPException(
            400, f"The target lift must have {prescription[0]} working sets")
    target_rir = _phase_target_rir(week)
    for item in warmups:
        if item.weight is not None and item.weight <= 0:
            raise HTTPException(400, "Warm-up weights must be positive")
        if item.reps is not None and item.reps <= 0:
            raise HTTPException(400, "Warm-up reps must be positive")
        item.rir = None
    ordered = warmups + working
    for index, item in enumerate(ordered):
        item.set_order = index
    # Start with the first saved working weight.
    weight = previous_working[0].weight
    if weight is None or weight <= 0:
        raise HTTPException(400, "Missing saved primary-lift starting weight")
    recalculate = False
    for index, item in enumerate(working):
        old = previous_working[index]
        # Keep saved weights unless a newly completed set changes the target.
        # An accepted ML recommendation is already saved in the database.
        if old.completed or item.completed or item.rir is not None:
            weight = old.weight
            recalculate = False
        elif not recalculate:
            weight = old.weight
        item.weight = weight
        # Preserve actual reps for failed attempts, including zero reps.
        if item.rir == -1:
            if item.completed and (item.reps is None or item.reps >= prescription[1]):
                raise HTTPException(
                    400, "Failed sets require fewer reps than prescribed")
        else:
            item.reps = prescription[1]
        if item.completed:
            if item.rir is None:
                raise HTTPException(
                    400, "Completed primary working sets require RIR")
            recalculate = not old.completed or item.rir != old.rir
            weight = _next_weight(weight, item.rir, target_rir)
    return ordered


# Bring an untouched saved target lift up to the current phase prescription.
# Keep historical workouts, logged sets, and secondary/accessory exercises intact.
def _sync_unstarted_primary_prescription(database, program, session, week):
    if (program.template_id != "strength_12_week_v1" or
            session.status == "completed" or
            session.primary_session not in ("A", "B", "C")):
        return False
    prescription = _prescription(week, session.primary_session)
    if prescription is None:
        return False
    primary = next((exercise for exercise in session.exercises
                    if exercise.is_primary and
                    exercise.exercise_name.lower() == program.lift.lower()), None)
    if primary is None:
        return False
    ordered = sorted(primary.sets, key=lambda item: item.set_order)
    working = [item for item in ordered if item.set_type == "working"]
    warmups = [item for item in ordered if item.set_type == "warmup"]
    if len(working) == prescription[0] and all(
            item.reps == prescription[1] for item in working):
        return False
    # If anything has been logged anywhere in the session, leave it alone.
    if any(item.completed or item.rir is not None
           for exercise in session.exercises for item in exercise.sets):
        return False
    if not working:
        return False
    start_weight = working[0].weight
    if start_weight is None or start_weight <= 0:
        return False
    # Retain the existing warm-ups, including user-entered values.
    # Replace only the untouched target-lift working sets.
    for item in working:
        database.delete(item)
    database.flush()
    for index in range(prescription[0]):
        database.add(WorkoutSet(
            workout_exercise_id=primary.id,
            set_order=max((item.set_order for item in warmups), default=-1) + 1 + index, set_type="working",
            weight=start_weight, reps=prescription[1],
            rir=None, completed=False))
    database.flush()
    database.expire(session, ["exercises"])
    return True


# Secondary and accessory lift progression
# ----------------------------------------
# Find the latest completed working set for an exercise in earlier workouts.
def _previous_exercise_target(database, program_id, week, day, exercise_id):
    history = database.execute(
        select(WorkoutSet.weight, WorkoutSet.reps, WorkoutSet.rir)
        .join(WorkoutExercise, WorkoutSet.workout_exercise_id == WorkoutExercise.id)
        .join(WorkoutSession, WorkoutExercise.session_id == WorkoutSession.id)
        .where(
            WorkoutSession.program_id == program_id,
            WorkoutExercise.exercise_id == exercise_id,
            WorkoutExercise.is_primary == False,
            WorkoutSet.set_type == "working",
            WorkoutSet.completed == True,
            WorkoutSet.weight.is_not(None),
            WorkoutSet.reps.is_not(None),
            (WorkoutSession.week_number * 7 +
             WorkoutSession.day_of_week) < (week * 7 + day),
        )
        .order_by(WorkoutSession.week_number.desc(),
                  WorkoutSession.day_of_week.desc(), WorkoutSet.set_order.desc())
        .limit(1)
    ).first()
    if history is None:
        return None
    weight, reps, rir = history
    # Use the same accessory RIR progression as the set logger.
    if rir is None or weight <= 0 or rir == 2:
        return weight
    percentage = (-5 if rir <= 0 else -2.5 if rir == 1 else
                  2.5 if rir == 3 else 5 if rir <= 5 else 7.5)
    return _round_five(weight * (1 + percentage / 100))


# Individual workout management
# -----------------------------
# Load a previously saved workout for a specific week and day.
@app.get(
    "/programs/{program_id}/weeks/{week}/days/{day}/workout",
    response_model=WorkoutSessionResponse,
)
def get_individual_workout(
    program_id: int,
    week: int,
    day: int,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Make sure the program belongs to the signed-in user.
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        # Make sure the requested week and day are valid.
        if week < 1 or week > program.selected_weeks:
            raise HTTPException(
                status_code=400,
                detail="Invalid program week",
            )

        if day < 0 or day > 6:
            raise HTTPException(
                status_code=400,
                detail="Invalid workout day",
            )

        # Load the session, its exercises, and all recorded sets.
        session = database.scalar(
            select(WorkoutSession)
            .options(
                selectinload(WorkoutSession.categories),
                selectinload(WorkoutSession.exercises)
                .selectinload(WorkoutExercise.sets)
            )
            .where(
                WorkoutSession.program_id == program_id,
                WorkoutSession.week_number == week,
                WorkoutSession.day_of_week == day,
            )
        )

        # Initialize a missing primary workout using the backend prescription.
        if session is None and program.template_id == "strength_12_week_v1":
            scheduled = database.scalar(select(WorkoutDay).where(
                WorkoutDay.program_id == program.id, WorkoutDay.day_of_week == day))
            if scheduled is not None and scheduled.primary_session in ("A", "B", "C"):
                created = _create_primary_workout(
                    database, program, week, day, scheduled)
                if created is not None:
                    database.commit()
                    session = database.scalar(select(WorkoutSession).options(
                        selectinload(WorkoutSession.categories),
                        selectinload(WorkoutSession.exercises).selectinload(
                            WorkoutExercise.sets),
                    ).where(WorkoutSession.id == created.id))

        if session is None:
            raise HTTPException(status_code=404, detail="Workout not found")

        # Upgrade older untouched target-lift prescriptions on first open.
        # If a workout contains any logged sets, preserve it as-is.
        if _sync_unstarted_primary_prescription(database, program, session, week):
            database.commit()
            session = database.scalar(select(WorkoutSession).options(
                selectinload(WorkoutSession.categories),
                selectinload(WorkoutSession.exercises).selectinload(
                    WorkoutExercise.sets),
            ).where(WorkoutSession.id == session.id))

        # Carry exercise targets forward only into empty, uncompleted sets.
        # Existing entered weights and completed workouts are never modified.
        if session.status != "completed":
            changed = False
            for exercise in session.exercises:
                if exercise.is_primary:
                    continue
                target = _previous_exercise_target(
                    database, program_id, week, day, exercise.exercise_id)
                if target is None:
                    continue
                for item in exercise.sets:
                    if item.set_type == "working" and not item.completed and item.weight is None:
                        item.weight = target
                        changed = True
            if changed:
                database.commit()

        return session


# Apply added exercises to the remaining workouts in the current training phase.
# Existing exercises, logged sets, and primary-lift prescriptions are left alone.
@app.post("/programs/{program_id}/weeks/{week}/days/{day}/workout/apply-future")
def apply_workout_structure_to_future(
    program_id: int,
    week: int,
    day: int,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        program = database.scalar(select(Program).where(
            Program.id == program_id, Program.user_id == current_user.id
        ))
        if program is None:
            raise HTTPException(status_code=404, detail="Program not found")
        if not 1 <= week <= program.selected_weeks or not 0 <= day <= 6:
            raise HTTPException(status_code=400, detail="Invalid week or day")

        source = database.scalar(select(WorkoutSession).options(
            selectinload(WorkoutSession.categories),
            selectinload(WorkoutSession.exercises).selectinload(
                WorkoutExercise.sets)
        ).where(WorkoutSession.program_id == program_id,
                WorkoutSession.week_number == week,
                WorkoutSession.day_of_week == day))
        if source is None:
            raise HTTPException(
                status_code=404, detail="Save this workout first")

        source_categories = sorted(
            source.categories, key=lambda c: c.category_order)
        if not source_categories:
            raise HTTPException(
                status_code=400, detail="Workout has no saved categories")

        # Keep the same exercise selection within a phase, not across all 12 weeks.
        if program.template_id == "strength_12_week_v1":
            phase_end = 4 if week <= 4 else 8 if week <= 8 else 11 if week <= 11 else 12
        else:
            phase_end = program.selected_weeks
        phase_end = min(phase_end, program.selected_weeks)

        # Track which future weeks receive exercises and which are skipped.
        applied, skipped = [], []
        for future_week in range(week + 1, phase_end + 1):
            target = database.scalar(select(WorkoutSession).options(
                selectinload(WorkoutSession.categories),
                selectinload(WorkoutSession.exercises).selectinload(
                    WorkoutExercise.sets)
            ).where(WorkoutSession.program_id == program_id,
                    WorkoutSession.week_number == future_week,
                    WorkoutSession.day_of_week == day))

            # Completed workouts are history and should not be modified.
            if target is not None and target.status == "completed":
                skipped.append(future_week)
                continue

            if target is None:
                scheduled = database.scalar(select(WorkoutDay).where(
                    WorkoutDay.program_id == program_id,
                    WorkoutDay.day_of_week == day))
                if (program.template_id == "strength_12_week_v1"
                        and scheduled is not None
                        and scheduled.primary_session in ("A", "B", "C")):
                    # Let the existing backend create the correct primary prescription.
                    target = _create_primary_workout(
                        database, program, future_week, day, scheduled)
                if target is None:
                    target = WorkoutSession(
                        program_id=program_id, week_number=future_week,
                        day_of_week=day, workout_name=source.workout_name,
                        primary_session=source.primary_session, status="in_progress")
                    database.add(target)
                    database.flush()

            # Add missing categories without renaming or removing existing ones.
            existing_categories = {cat.name for cat in target.categories}
            category_aliases = {}
            for category in source_categories:
                # Reuse the old default category if this workout already has it.
                alternate = {"Additional Muscle Groups": "Additional Exercises",
                             "Additional Exercises": "Additional Muscle Groups"}.get(category.name)
                if category.name not in existing_categories and alternate in existing_categories:
                    category_aliases[category.name] = alternate
                    continue
                if category.name not in existing_categories:
                    database.add(WorkoutCategory(
                        session_id=target.id, name=category.name,
                        category_order=category.category_order))
                    existing_categories.add(category.name)

            # Add missing secondary/accessory exercises only. Never copy the primary lift.
            existing_exercise_ids = {ex.exercise_id for ex in target.exercises}
            next_order = max(
                (ex.exercise_order for ex in target.exercises), default=-1) + 1
            changed = False
            for exercise in sorted(source.exercises, key=lambda ex: ex.exercise_order):
                if exercise.is_primary or exercise.exercise_id in existing_exercise_ids:
                    continue
                new_exercise = WorkoutExercise(
                    session_id=target.id, exercise_id=exercise.exercise_id,
                    exercise_name=exercise.exercise_name,
                    muscle_group=exercise.muscle_group,
                    category_name=category_aliases.get(
                        exercise.category_name, exercise.category_name),
                    exercise_order=next_order, is_primary=False)
                database.add(new_exercise)
                database.flush()
                next_order += 1
                existing_exercise_ids.add(exercise.exercise_id)

                # Carry the planned set structure, but never copy completed logs or weights.
                for workout_set in sorted(exercise.sets, key=lambda st: st.set_order):
                    database.add(WorkoutSet(
                        workout_exercise_id=new_exercise.id,
                        set_order=workout_set.set_order,
                        set_type=workout_set.set_type,
                        weight=None, reps=workout_set.reps,
                        rir=None, completed=False))
                changed = True

            if changed:
                applied.append(future_week)

        database.commit()
        return {"applied_weeks": applied, "skipped_weeks": skipped,
                "phase_end_week": phase_end}


# Create or update a workout and its exercise logs.
@app.put(
    "/programs/{program_id}/weeks/{week}/days/{day}/workout",
    response_model=WorkoutSessionResponse,
)
def save_individual_workout(
    program_id: int,
    week: int,
    day: int,
    workout_data: WorkoutSessionSave,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Make sure the program belongs to the signed-in user.
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        if week < 1 or week > program.selected_weeks:
            raise HTTPException(
                status_code=400,
                detail="Invalid program week",
            )

        if day < 0 or day > 6:
            raise HTTPException(
                status_code=400,
                detail="Invalid workout day",
            )

        # Validate the primary session value.
        if workout_data.primary_session not in (None, "A", "B", "C"):
            raise HTTPException(
                status_code=400,
                detail="Primary session must be A, B, C, or null",
            )

        # Validate exercise order and individual sets.
        exercise_orders = [
            exercise.exercise_order
            for exercise in workout_data.exercises
        ]

        if len(exercise_orders) != len(set(exercise_orders)):
            raise HTTPException(
                status_code=400,
                detail="Exercise order values must be unique",
            )

        primary_exercises = [
            exercise
            for exercise in workout_data.exercises
            if exercise.is_primary
        ]

        if len(primary_exercises) > 1:
            raise HTTPException(
                status_code=400,
                detail="A workout cannot have multiple primary lifts",
            )

        if workout_data.primary_session is not None:
            if len(primary_exercises) != 1:
                raise HTTPException(
                    status_code=400,
                    detail="Primary workouts require exactly one primary lift",
                )
        elif primary_exercises:
            raise HTTPException(
                status_code=400,
                detail="Non-primary workouts cannot contain a primary lift",
            )

        # Legacy clients may omit categories; preserve their existing categories.
        if workout_data.categories is not None:
            names = [category.name.strip()
                     for category in workout_data.categories]
            orders = [
                category.category_order for category in workout_data.categories]
            if not names or any(not name for name in names):
                raise HTTPException(
                    status_code=400, detail="At least one named category is required")
            if len(set(names)) != len(names) or len(set(orders)) != len(orders):
                raise HTTPException(
                    status_code=400, detail="Category names and order must be unique")
            if any(exercise.category_name not in names for exercise in workout_data.exercises):
                raise HTTPException(
                    status_code=400, detail="Exercise references an unknown category")

        for exercise in workout_data.exercises:
            set_orders = [item.set_order for item in exercise.sets]

            if len(set_orders) != len(set(set_orders)):
                raise HTTPException(
                    status_code=400,
                    detail="Set order values must be unique per exercise",
                )

            for item in exercise.sets:
                if item.set_type not in ("warmup", "working"):
                    raise HTTPException(
                        status_code=400,
                        detail="Set type must be warmup or working",
                    )

                if item.set_type == "warmup" and item.rir is not None:
                    raise HTTPException(
                        status_code=400,
                        detail="Warm-up sets cannot have RIR",
                    )

                if item.completed:
                    if item.weight is None or item.reps is None or (item.reps < 1 and item.rir != -1):
                        raise HTTPException(
                            status_code=400,
                            detail="Completed sets require weight and positive reps",
                        )

                    if exercise.is_primary and item.set_type == "working" and item.rir is None:
                        raise HTTPException(
                            status_code=400,
                            detail="Completed working sets require RIR",
                        )

        # Find an existing workout for this week and day.
        session = database.scalar(
            select(WorkoutSession).where(
                WorkoutSession.program_id == program_id,
                WorkoutSession.week_number == week,
                WorkoutSession.day_of_week == day,
            )
        )

        # Validate primary sets against the saved backend prescription.
        if program.template_id == "strength_12_week_v1" and workout_data.primary_session in ("A", "B", "C") and _prescription(week, workout_data.primary_session):
            if session is None:
                raise HTTPException(
                    409, "Open the workout first to initialize its backend prescription")
            saved_primary = database.scalar(select(WorkoutExercise).options(
                selectinload(WorkoutExercise.sets)).where(
                WorkoutExercise.session_id == session.id, WorkoutExercise.is_primary == True))
            if saved_primary is None:
                raise HTTPException(
                    409, "Backend primary-lift prescription missing; recreate this test workout")
            primary_data = primary_exercises[0]
            if primary_data.exercise_name.lower() != program.lift.lower():
                raise HTTPException(
                    400, "The primary exercise must match the program lift")
            primary_data.sets = _validated_primary_sets(
                primary_data.sets, saved_primary.sets, week, workout_data.primary_session)

        if session is not None:
            # Allow editing both in-progress and completed workouts.
            # Keep the existing completion status and timestamp.
            session.workout_name = workout_data.workout_name
            session.primary_session = workout_data.primary_session

            # Replace the existing exercise logs with the new snapshot.
            old_exercises = database.scalars(
                select(WorkoutExercise).where(
                    WorkoutExercise.session_id == session.id
                )
            ).all()

            for old_exercise in old_exercises:
                old_sets = database.scalars(
                    select(WorkoutSet).where(
                        WorkoutSet.workout_exercise_id == old_exercise.id
                    )
                ).all()

                for old_set in old_sets:
                    database.delete(old_set)

                database.delete(old_exercise)

            database.flush()

        else:
            # Create the workout session if it does not exist.
            session = WorkoutSession(
                program_id=program_id,
                week_number=week,
                day_of_week=day,
                workout_name=workout_data.workout_name,
                primary_session=workout_data.primary_session,
                status="in_progress",
            )

            database.add(session)
            database.flush()

        # Replace category definitions only when supplied by the client.
        if workout_data.categories is not None:
            previous_categories = database.scalars(
                select(WorkoutCategory).where(
                    WorkoutCategory.session_id == session.id)
            ).all()
            for category in previous_categories:
                database.delete(category)
            database.flush()
            for category in workout_data.categories:
                database.add(WorkoutCategory(
                    session_id=session.id, name=category.name.strip(),
                    category_order=category.category_order,
                ))

        # Save the exercises and their individual sets.
        for exercise_data in workout_data.exercises:
            exercise = WorkoutExercise(
                session_id=session.id,
                exercise_id=exercise_data.exercise_id,
                exercise_name=exercise_data.exercise_name,
                muscle_group=exercise_data.muscle_group,
                category_name=exercise_data.category_name,
                exercise_order=exercise_data.exercise_order,
                is_primary=exercise_data.is_primary,
            )

            database.add(exercise)
            database.flush()

            for set_data in exercise_data.sets:
                workout_set = WorkoutSet(
                    workout_exercise_id=exercise.id,
                    set_order=set_data.set_order,
                    set_type=set_data.set_type,
                    weight=set_data.weight,
                    reps=set_data.reps,
                    rir=set_data.rir,
                    completed=set_data.completed,
                )

                database.add(workout_set)

        database.commit()

        # Reload the complete workout for the response.
        saved_session = database.scalar(
            select(WorkoutSession)
            .options(
                selectinload(WorkoutSession.categories),
                selectinload(WorkoutSession.exercises)
                .selectinload(WorkoutExercise.sets)
            )
            .where(WorkoutSession.id == session.id)
        )

        return saved_session


# Next-week progression
# ---------------------
def _populate_next_primary(database, program, session, week, day):
    """Update only untouched next-week primary sets; never alter logged workouts."""
    if program.template_id != "strength_12_week_v1" or week >= program.selected_weeks:
        return "skipped"
    letter = session.primary_session
    current = _prescription(week, letter) if letter in (
        "A", "B", "C") else None
    upcoming = _prescription(
        week + 1, letter) if letter in ("A", "B", "C") else None
    if not current or not upcoming:  # Week 12 C is an optional assessment.
        return "skipped"
    primary = next((e for e in session.exercises if e.is_primary and e.exercise_name.lower(
    ) == program.lift.lower()), None)
    if primary is None:
        return "skipped"
    working = sorted((st for st in primary.sets if st.set_type ==
                     "working"), key=lambda st: st.set_order)
    if len(working) != current[0] or any(not st.completed or st.weight is None or st.weight <= 0 or
                                         st.reps is None or (st.reps <= 0 and st.rir != -1) or st.rir is None for st in working):
        raise HTTPException(
            400, f"Complete all {current[0]} target-lift working sets with RIR before finishing")
    # The final working set reflects the latest intra-workout RIR adjustment.
    last = working[-1]
    target_rir = _phase_target_rir(week)
    adjusted = _next_weight(last.weight, last.rir, target_rir)
    # Carry the performance-adjusted weight into the next phase, respecting its
    # intended intensity change. Avoid extrapolating a max attempt in week 12.
    next_weight = max(5, round(adjusted * upcoming[2] / current[2] / 5) * 5)
    # Find the matching scheduled day for next week.
    next_day = database.scalar(select(WorkoutDay).where(
        WorkoutDay.program_id == program.id, WorkoutDay.day_of_week == day))
    if next_day is None or next_day.primary_session != letter:
        return "skipped"
    target = database.scalar(select(WorkoutSession).options(
        selectinload(WorkoutSession.exercises).selectinload(
            WorkoutExercise.sets),
        selectinload(WorkoutSession.categories),
    ).where(WorkoutSession.program_id == program.id,
            WorkoutSession.week_number == week + 1,
            WorkoutSession.day_of_week == day))
    if target is not None:
        if target.status == "completed":
            return "skipped"
        # Preserve any manually logged sets, even in accessory exercises.
        if any(st.completed or st.rir is not None for e in target.exercises for st in e.sets):
            return "skipped"
        target_primary = next(
            (e for e in target.exercises if e.is_primary), None)
        if target_primary is None:
            # Preserve an existing workout with an unexpected structure.
            return "skipped"
        if target_primary.exercise_name.lower() != program.lift.lower():
            return "skipped"
        for old_set in list(target_primary.sets):
            database.delete(old_set)
        database.flush()
    else:
        target = WorkoutSession(program_id=program.id, week_number=week + 1,
                                day_of_week=day, workout_name=next_day.workout_name,
                                primary_session=letter, status="in_progress")
        database.add(target)
        database.flush()
        for category_order, category_name in enumerate((
            "Primary Lift", "Secondary Lifts", "Accessory Work", "Additional Exercises"
        )):
            database.add(WorkoutCategory(session_id=target.id,
                                         name=category_name, category_order=category_order))
        target_primary = WorkoutExercise(session_id=target.id,
                                         exercise_id=primary.exercise_id, exercise_name=primary.exercise_name,
                                         muscle_group=primary.muscle_group, category_name="Primary Lift",
                                         exercise_order=0, is_primary=True)
        database.add(target_primary)
        database.flush()
    # Generate the next workout’s warm-up and working sets.
    warmups = [(round(next_weight * factor / 5) * 5, reps)
               for factor, reps in ((.4, 8), (.6, 5), (.8, 3))]
    for index, (weight, reps) in enumerate(warmups + [(next_weight, upcoming[1])] * upcoming[0]):
        database.add(WorkoutSet(workout_exercise_id=target_primary.id,
                                set_order=index, set_type="warmup" if index < 3 else "working",
                                weight=weight, reps=reps, rir=None, completed=False))
    return "applied"


# Workout completion and reopening
# --------------------------------
# Finish a workout and preserve its exercise history.
@app.post(
    "/programs/{program_id}/weeks/{week}/days/{day}/workout/complete",
    response_model=WorkoutSessionResponse,
)
def complete_individual_workout(
    program_id: int,
    week: int,
    day: int,
    response: Response,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        # Make sure the program belongs to the signed-in user.
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Program not found",
            )

        # Make sure the requested week and day are valid.
        if week < 1 or week > program.selected_weeks:
            raise HTTPException(
                status_code=400,
                detail="Invalid program week",
            )

        if day < 0 or day > 6:
            raise HTTPException(
                status_code=400,
                detail="Invalid workout day",
            )

        # Load the workout and all of its recorded exercises and sets.
        session = database.scalar(
            select(WorkoutSession)
            .options(
                selectinload(WorkoutSession.categories),
                selectinload(WorkoutSession.exercises)
                .selectinload(WorkoutExercise.sets)
            )
            .where(
                WorkoutSession.program_id == program_id,
                WorkoutSession.week_number == week,
                WorkoutSession.day_of_week == day,
            )
        )

        if session is None:
            raise HTTPException(
                status_code=404,
                detail="Workout not found. Save the workout before completing it.",
            )

        # Prevent the same workout from being completed twice.
        if session.status == "completed":
            raise HTTPException(
                status_code=409,
                detail="Workout has already been completed",
            )

        # Make sure at least one exercise has been recorded.
        if not session.exercises:
            raise HTTPException(
                status_code=400,
                detail="Cannot complete a workout without exercises",
            )

        # Make sure at least one working set has been completed.
        completed_working_sets = [
            workout_set
            for exercise in session.exercises
            for workout_set in exercise.sets
            if workout_set.set_type == "working"
            and workout_set.completed
        ]

        if not completed_working_sets:
            raise HTTPException(
                status_code=400,
                detail="Complete at least one working set before finishing the workout",
            )

        if program.template_id == "strength_12_week_v1" and session.primary_session in ("A", "B", "C") and _prescription(week, session.primary_session):
            primary = next(
                (e for e in session.exercises if e.is_primary), None)
            working = [st for st in primary.sets if st.set_type ==
                       "working"] if primary else []
            if len(working) != _prescription(week, session.primary_session)[0] or not all(st.completed and st.rir is not None for st in working):
                raise HTTPException(
                    400, "Complete every prescribed target-lift working set before finishing")

        # Mark the workout as completed and record the timestamp.
        session.status = "completed"
        session.completed_at = datetime.now(timezone.utc)

        # Populate the next primary workout before saving completion.
        progression_status = _populate_next_primary(
            database, program, session, week, day)
        response.headers["X-Progression-Status"] = progression_status or "skipped"
        database.commit()

        # Return the completed workout with all exercises and sets.
        completed_session = database.scalar(
            select(WorkoutSession)
            .options(
                selectinload(WorkoutSession.categories),
                selectinload(WorkoutSession.exercises)
                .selectinload(WorkoutExercise.sets)
            )
            .where(WorkoutSession.id == session.id)
        )

        return completed_session


# Reopen a completed workout without deleting its exercise history.
@app.post(
    "/programs/{program_id}/weeks/{week}/days/{day}/workout/reopen",
    response_model=WorkoutSessionResponse,
)
def reopen_individual_workout(
    program_id: int,
    week: int,
    day: int,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        program = database.scalar(
            select(Program).where(
                Program.id == program_id,
                Program.user_id == current_user.id,
            )
        )

        if program is None:
            raise HTTPException(status_code=404, detail="Program not found")

        if week < 1 or week > program.selected_weeks:
            raise HTTPException(status_code=400, detail="Invalid program week")

        if day < 0 or day > 6:
            raise HTTPException(status_code=400, detail="Invalid workout day")

        session = database.scalar(
            select(WorkoutSession)
            .options(
                selectinload(WorkoutSession.categories),
                selectinload(WorkoutSession.exercises)
                .selectinload(WorkoutExercise.sets)
            )
            .where(
                WorkoutSession.program_id == program_id,
                WorkoutSession.week_number == week,
                WorkoutSession.day_of_week == day,
            )
        )

        if session is None:
            raise HTTPException(status_code=404, detail="Workout not found")

        if session.status != "completed":
            raise HTTPException(
                status_code=409,
                detail="Workout is not completed",
            )

        session.status = "in_progress"
        session.completed_at = None

        database.commit()
        database.refresh(session)

        return session
