from datetime import date, datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


# Data required to create a new user account.
class UserCreate(BaseModel):
    email: EmailStr
    password: str


# Data required to log in.
class UserLogin(BaseModel):
    email: EmailStr
    password: str


# User information that is safe to return to the frontend.
# The password hash is intentionally not included.
class UserResponse(BaseModel):
    id: int
    email: EmailStr
    created_at: datetime

    model_config = {
        "from_attributes": True
    }


# Response returned after a successful login.
class TokenResponse(BaseModel):
    access_token: str
    token_type: str


# Data used when updating account information.
# Email and new_password are optional because the user may
# update either one without changing the other.
class AccountUpdate(BaseModel):
    current_password: str
    email: EmailStr | None = None
    new_password: str | None = None


# Current password is required before an account can be deleted.
class AccountDelete(BaseModel):
    password: str


# Data required to create a new strength progression program.
class ProgramCreate(BaseModel):
    lift: str
    starting_pr: float
    goal_pr: float
    goal_increase_percent: float
    recommended_weeks: int
    selected_weeks: int
    initial_attainability: int
    start_date: date | None = None
    template_id: str | None = None


# Data that can be changed after a program has been created.
# Starting PR and current week are intentionally not editable here.
class ProgramUpdate(BaseModel):
    goal_pr: float | None = None
    selected_weeks: int | None = None
    status: str | None = None
    start_date: date | None = None


# Program information returned to the frontend.
class ProgramResponse(BaseModel):
    id: int
    user_id: int
    lift: str
    starting_pr: float
    goal_pr: float
    goal_increase_percent: float
    recommended_weeks: int
    selected_weeks: int
    current_week: int
    start_date: date
    template_id: str | None = None
    initial_attainability: int
    current_attainability: int
    status: str
    created_at: datetime

    model_config = {
        "from_attributes": True
    }


# Data required to create or update one day in a weekly workout split.
class WorkoutDayCreate(BaseModel):
    day_of_week: int
    workout_name: str
    muscle_groups: list[str]
    primary_session: str | None = None


# Workout day information returned to the frontend.
class WorkoutDayResponse(BaseModel):
    id: int
    program_id: int
    day_of_week: int
    workout_name: str
    muscle_groups: list[str]
    primary_session: str | None

    model_config = {
        "from_attributes": True
    }


# Data required to save a complete weekly workout split.
class WorkoutSplitSave(BaseModel):
    days: list[WorkoutDayCreate]


# Data for one set when saving a workout.
class WorkoutSetSave(BaseModel):
    set_order: int = Field(ge=0)
    set_type: str
    weight: float | None = Field(default=None, ge=0)
    reps: int | None = Field(default=None, ge=0)
    rir: float | None = Field(default=None, ge=-1, le=10, strict=True)
    completed: bool = False

    @field_validator("rir")
    @classmethod
    def validate_failed_rir(cls, value):
        if value is not None and -1 < value < 0:
            raise ValueError("Negative RIR must be -1 for a failed set")
        return value


# Data for one exercise and its sets.
class WorkoutExerciseSave(BaseModel):
    exercise_id: str = Field(min_length=1, max_length=100)
    exercise_name: str = Field(min_length=1, max_length=150)
    muscle_group: str = Field(min_length=1, max_length=50)
    category_name: str = Field(min_length=1, max_length=100)
    exercise_order: int = Field(ge=0)
    is_primary: bool = False
    sets: list[WorkoutSetSave] = Field(default_factory=list)


# One editable category in an individual workout.
class WorkoutCategorySave(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    category_order: int = Field(ge=0)


class WorkoutCategoryResponse(WorkoutCategorySave):
    id: int
    session_id: int
    model_config = {"from_attributes": True}


# Data required to save an individual workout.
class WorkoutSessionSave(BaseModel):
    categories: list[WorkoutCategorySave] | None = None
    workout_name: str = Field(min_length=1, max_length=100)
    primary_session: str | None = None
    exercises: list[WorkoutExerciseSave] = Field(
        default_factory=list
    )


# Saved set information returned to the frontend.
class WorkoutSetResponse(WorkoutSetSave):
    id: int
    workout_exercise_id: int

    model_config = {
        "from_attributes": True
    }


# Saved exercise information returned to the frontend.
class WorkoutExerciseResponse(BaseModel):
    id: int
    session_id: int
    exercise_id: str
    exercise_name: str
    muscle_group: str
    category_name: str
    exercise_order: int
    is_primary: bool
    sets: list[WorkoutSetResponse] = Field(default_factory=list)

    model_config = {
        "from_attributes": True
    }


# Saved workout session returned to the frontend.
class WorkoutSessionResponse(BaseModel):
    categories: list[WorkoutCategoryResponse] = Field(default_factory=list)
    id: int
    program_id: int
    week_number: int
    day_of_week: int
    workout_name: str
    primary_session: str | None
    status: str
    created_at: datetime
    completed_at: datetime | None
    exercises: list[WorkoutExerciseResponse] = Field(
        default_factory=list
    )

    model_config = {
        "from_attributes": True
    }
