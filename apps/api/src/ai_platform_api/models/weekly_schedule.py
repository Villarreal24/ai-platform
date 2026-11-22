"""Recurring business hours in local wall-clock minutes, not dated slots."""

from itertools import pairwise
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

_MINUTES_PER_DAY = 24 * 60


class LocalPeriod(BaseModel):
    """A same-day [start, end) period; 1440 is an end boundary only."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    start_minute: Annotated[int, Field(strict=True, ge=0, lt=_MINUTES_PER_DAY)]
    end_minute: Annotated[int, Field(strict=True, gt=0, le=_MINUTES_PER_DAY)]

    @model_validator(mode="after")
    def validate_order(self) -> Self:
        if self.start_minute >= self.end_minute:
            raise ValueError("period start must precede end on the same day")
        return self

    def contains(self, minute: int) -> bool:
        return self.start_minute <= minute < self.end_minute


def _overlaps(periods: tuple[LocalPeriod, ...]) -> bool:
    ordered = sorted(periods, key=lambda period: period.start_minute)
    return any(
        left.end_minute > right.start_minute for left, right in pairwise(ordered)
    )


class WeeklyScheduleDay(BaseModel):
    """ISO weekday (Monday=1) with zero or more opening periods and breaks."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    weekday: Annotated[int, Field(strict=True, ge=1, le=7)]
    opening_periods: tuple[LocalPeriod, ...] = ()
    breaks: tuple[LocalPeriod, ...] = ()

    @model_validator(mode="after")
    def validate_periods(self) -> Self:
        if _overlaps(self.opening_periods):
            raise ValueError("opening periods must not overlap")
        if _overlaps(self.breaks):
            raise ValueError("breaks must not overlap")
        for pause in self.breaks:
            if not any(
                opening.start_minute <= pause.start_minute
                and pause.end_minute <= opening.end_minute
                for opening in self.opening_periods
            ):
                raise ValueError("each break must fit inside one opening period")
        return self


class WeeklySchedule(BaseModel):
    """Configured weekly hours; missing weekdays are closed."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    days: tuple[WeeklyScheduleDay, ...]

    @model_validator(mode="after")
    def validate_unique_days(self) -> Self:
        if len({day.weekday for day in self.days}) != len(self.days):
            raise ValueError("weekdays must be unique")
        return self

    def is_open_at(self, weekday: int, minute: int) -> bool:
        """Check recurring hours only; does not determine booking availability."""
        if type(weekday) is not int or not 1 <= weekday <= 7:
            raise ValueError("weekday must be an ISO weekday from 1 to 7")
        if type(minute) is not int or not 0 <= minute < _MINUTES_PER_DAY:
            raise ValueError("minute must be a local minute from 0 to 1439")

        day = next((day for day in self.days if day.weekday == weekday), None)
        return (
            day is not None
            and any(period.contains(minute) for period in day.opening_periods)
            and not any(pause.contains(minute) for pause in day.breaks)
        )
