from datetime import datetime, timezone

from auth import create_access_token, hash_password, verify_password
from database import SessionLocal, engine, test_connection
from dependencies import get_current_user
from fastapi import Depends, FastAPI, HTTPException
from models import (Base, Program, User, WorkoutDay, WorkoutExercise,
                    WorkoutSession, WorkoutSet)
from schemas import (AccountDelete, AccountUpdate, ProgramCreate,
                     ProgramResponse, ProgramUpdate, TokenResponse, UserCreate,
                     UserLogin, UserResponse, WorkoutDayResponse,
                     WorkoutSessionResponse, WorkoutSessionSave,
                     WorkoutSplitSave)
from sqlalchemy import select
from sqlalchemy.orm import selectinload

# Create the FastAPI application.
app = FastAPI()

# Create database tables that do not already exist.
Base.metadata.create_all(bind=engine)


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


# Create a new strength progression program.
@app.post("/programs", response_model=ProgramResponse, status_code=201)
def create_program(
    program_data: ProgramCreate,
    current_user: User = Depends(get_current_user),
):
    with SessionLocal() as database:
        new_program = Program(
            user_id=current_user.id,
            lift=program_data.lift,
            starting_pr=program_data.starting_pr,
            goal_pr=program_data.goal_pr,
            goal_increase_percent=program_data.goal_increase_percent,
            recommended_weeks=program_data.recommended_weeks,
            selected_weeks=program_data.selected_weeks,
            initial_attainability=program_data.initial_attainability,
            current_attainability=program_data.initial_attainability,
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
            allowed_statuses = ["active", "completed"]

            if program_data.status not in allowed_statuses:
                raise HTTPException(
                    status_code=400,
                    detail="Program status must be active or completed",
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
        program.current_attainability = calculated_attainability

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
                detail="Workout not found",
            )

        return session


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
                    if item.weight is None or item.reps is None or item.reps < 1:
                        raise HTTPException(
                            status_code=400,
                            detail="Completed sets require weight and positive reps",
                        )

                    if item.set_type == "working" and item.rir is None:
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

        if session is not None:
            # Completed workouts must remain unchanged.
            if session.status == "completed":
                raise HTTPException(
                    status_code=409,
                    detail="Completed workouts cannot be edited",
                )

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
                selectinload(WorkoutSession.exercises)
                .selectinload(WorkoutExercise.sets)
            )
            .where(WorkoutSession.id == session.id)
        )

        return saved_session


# Finish a workout and preserve its exercise history.
@app.post(
    "/programs/{program_id}/weeks/{week}/days/{day}/workout/complete",
    response_model=WorkoutSessionResponse,
)
def complete_individual_workout(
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

        # Load the workout and all of its recorded exercises and sets.
        session = database.scalar(
            select(WorkoutSession)
            .options(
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

        # Mark the workout as completed and record the timestamp.
        session.status = "completed"
        session.completed_at = datetime.now(timezone.utc)

        database.commit()

        # Return the completed workout with all exercises and sets.
        completed_session = database.scalar(
            select(WorkoutSession)
            .options(
                selectinload(WorkoutSession.exercises)
                .selectinload(WorkoutExercise.sets)
            )
            .where(WorkoutSession.id == session.id)
        )

        return completed_session
