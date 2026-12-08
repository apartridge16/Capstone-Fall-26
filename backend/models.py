# SQLAlchemy models for the Strength AI database.

from datetime import date, datetime, timezone

from sqlalchemy import (JSON, Boolean, CheckConstraint, Date, DateTime, Float,
                        ForeignKey, Integer, String, UniqueConstraint)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


# Database base model
# -------------------
# Base class for our database models.
class Base(DeclarativeBase):
    pass


# User accounts
# -------------
# Store registered Strength AI users.
class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
    )

    password_hash: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


# Strength progression programs
# -----------------------------
# Store strength progression programs created by users.
class Program(Base):
    __tablename__ = "programs"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    # Connect this program to the user who created it.
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Store the target lift and the starting and goal personal records.
    lift: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
    )

    starting_pr: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )

    goal_pr: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )

    goal_increase_percent: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )

    # Store the recommended and selected program durations.
    recommended_weeks: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    selected_weeks: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Calendar date the program begins; week 1 contains this date.
    start_date: Mapped[date] = mapped_column(
        Date, default=lambda: datetime.now(timezone.utc).date(), nullable=False
    )

    # Versioned program template; null indicates a legacy custom-length program.
    template_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    current_week: Mapped[int] = mapped_column(
        Integer,
        default=1,
        nullable=False,
    )

    # Keep the original and current attainability scores separate.
    initial_attainability: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    current_attainability: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Track whether the program is saved, active, paused, or completed.
    status: Mapped[str] = mapped_column(
        String(20),
        default="saved",
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

# Weekly workout schedules
# ------------------------
# Store the weekly workout split for a strength progression program.


class WorkoutDay(Base):
    __tablename__ = "workout_days"

    __table_args__ = (
        # A program can only have one schedule entry per weekday.
        UniqueConstraint(
            "program_id",
            "day_of_week",
            name="uq_workout_day_program_weekday",
        ),

        # Monday = 0, Sunday = 6.
        CheckConstraint(
            "day_of_week >= 0 AND day_of_week <= 6",
            name="ck_workout_day_weekday",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    # Connect this workout day to its strength progression program.
    program_id: Mapped[int] = mapped_column(
        ForeignKey("programs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # The day this workout is scheduled.
    day_of_week: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Example: Bench A, Back + Biceps, or Rest.
    workout_name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    # Store multiple muscle groups for combined workouts.
    # Example: ["Back", "Biceps"].
    muscle_groups: Mapped[list] = mapped_column(
        JSON,
        default=list,
        nullable=False,
    )

    # A, B, or C for primary progression sessions.
    # None for other workouts and rest days.
    primary_session: Mapped[str | None] = mapped_column(
        String(1),
        nullable=True,
    )


# Individual workout sessions
# ---------------------------
# Store an individual workout for a specific program, week, and day.
class WorkoutSession(Base):
    __tablename__ = "workout_sessions"

    __table_args__ = (
        # Only one workout can exist for each program, week, and day.
        UniqueConstraint(
            "program_id",
            "week_number",
            "day_of_week",
            name="uq_workout_session_program_week_day",
        ),

        CheckConstraint(
            "week_number >= 1",
            name="ck_workout_session_week",
        ),

        CheckConstraint(
            "day_of_week >= 0 AND day_of_week <= 6",
            name="ck_workout_session_weekday",
        ),

        CheckConstraint(
            "status IN ('in_progress', 'completed')",
            name="ck_workout_session_status",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    # Connect the workout to its strength progression program.
    program_id: Mapped[int] = mapped_column(
        ForeignKey("programs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    week_number: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Monday = 0, Sunday = 6.
    day_of_week: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Save the workout name so history does not change
    # when the user edits their weekly schedule.
    workout_name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    primary_session: Mapped[str | None] = mapped_column(
        String(1),
        nullable=True,
    )

    status: Mapped[str] = mapped_column(
        String(20),
        default="in_progress",
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Load categories and exercises in their saved display order.
    categories: Mapped[list["WorkoutCategory"]] = relationship(
        "WorkoutCategory", cascade="all, delete-orphan",
        order_by="WorkoutCategory.category_order",
    )

    exercises: Mapped[list["WorkoutExercise"]] = relationship(
        "WorkoutExercise",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="WorkoutExercise.exercise_order",
    )


# Workout exercises
# -----------------
# Store each exercise added to an individual workout.
class WorkoutExercise(Base):
    __tablename__ = "workout_exercises"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    # Delete exercises if their workout session is deleted.
    session_id: Mapped[int] = mapped_column(
        ForeignKey("workout_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Exercise ID from the frontend exercise library.
    # Custom exercises can use their generated IDs.
    exercise_id: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    exercise_name: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
    )

    muscle_group: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
    )

    # Examples: Primary Lift, Secondary Lifts, Accessory Work.
    category_name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    # Preserve the order of exercises within the workout.
    exercise_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    session: Mapped["WorkoutSession"] = relationship(
        "WorkoutSession",
        back_populates="exercises",
    )

    sets: Mapped[list["WorkoutSet"]] = relationship(
        "WorkoutSet",
        back_populates="exercise",
        cascade="all, delete-orphan",
        order_by="WorkoutSet.set_order",
    )

    # Identify the required primary lift.
    is_primary: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )


# Exercise sets
# -------------
# Store individual warm-up and working sets for each exercise.
class WorkoutSet(Base):
    __tablename__ = "workout_sets"

    __table_args__ = (
        CheckConstraint(
            "set_type IN ('warmup', 'working')",
            name="ck_workout_set_type",
        ),

        CheckConstraint(
            "weight IS NULL OR weight >= 0",
            name="ck_workout_set_weight",
        ),

        CheckConstraint(
            "reps IS NULL OR reps >= 0",
            name="ck_workout_set_reps",
        ),

        # RIR of -1 represents a failed set; null means no RIR was entered.
        CheckConstraint(
            "rir IS NULL OR (rir = -1 OR (rir >= 0 AND rir <= 10))",
            name="ck_workout_set_rir",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    # Delete sets if their parent exercise is deleted.
    workout_exercise_id: Mapped[int] = mapped_column(
        ForeignKey("workout_exercises.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Preserve the display order of all sets.
    set_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Warm-up sets do not require RIR.
    set_type: Mapped[str] = mapped_column(
        String(10),
        default="working",
        nullable=False,
    )

    # Nullable because users may not have entered values yet.
    weight: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    reps: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    rir: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    completed: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )

    exercise: Mapped["WorkoutExercise"] = relationship(
        "WorkoutExercise",
        back_populates="sets",
    )


# Workout categories
# ------------------
# Persist editable category names, including categories without exercises.
class WorkoutCategory(Base):
    __tablename__ = "workout_categories"

    __table_args__ = (
        UniqueConstraint("session_id", "category_order",
                         name="uq_workout_category_order"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("workout_sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    category_order: Mapped[int] = mapped_column(Integer, nullable=False)


# ML readiness check-ins
# ----------------------
# Store one pre-workout check-in per workout without changing existing tables.
class WorkoutMLCheckIn(Base):
    __tablename__ = "workout_ml_checkins"

    # Use the workout session ID as the primary key to allow one check-in per workout.
    session_id: Mapped[int] = mapped_column(
        ForeignKey("workout_sessions.id", ondelete="CASCADE"), primary_key=True)
    # Store the readiness values entered by the user.
    sleep_hours: Mapped[float] = mapped_column(Float, nullable=False)
    fatigue_1_5: Mapped[int] = mapped_column(Integer, nullable=False)
    soreness_1_5: Mapped[int] = mapped_column(Integer, nullable=False)
    # Store the remaining inputs used by the model.
    estimated_1rm: Mapped[float] = mapped_column(Float, nullable=False)
    prescribed_reps: Mapped[int] = mapped_column(Integer, nullable=False)
    target_rir: Mapped[int] = mapped_column(Integer, nullable=False)
    previous_completion_rate: Mapped[float] = mapped_column(
        Float, nullable=False)
    # Store the recommendation and its estimated probability of success.
    weight_lb: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_success_probability: Mapped[float] = mapped_column(
        Float, nullable=False)
    meets_threshold: Mapped[bool] = mapped_column(Boolean, nullable=False)
    threshold: Mapped[float] = mapped_column(Float, nullable=False)
    # Track whether the user applied the recommended weight.
    applied_to_workout: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False)
