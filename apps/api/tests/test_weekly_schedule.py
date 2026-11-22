import re

import pytest
from pydantic import ValidationError

from ai_platform_api.models.weekly_schedule import WeeklySchedule


def period(start: int, end: int) -> dict[str, int]:
    return {"start_minute": start, "end_minute": end}


def test_weekly_openings_and_regular_breaks_have_half_open_boundaries() -> None:
    schedule = WeeklySchedule.model_validate(
        {
            "days": [
                {
                    "weekday": 1,
                    "opening_periods": [period(780, 1020), period(540, 780)],
                    "breaks": [period(720, 750), period(690, 720)],
                }
            ]
        }
    )

    assert [
        schedule.is_open_at(1, minute)
        for minute in (
            539,
            540,
            689,
            690,
            719,
            720,
            749,
            750,
            779,
            780,
            1019,
            1020,
        )
    ] == [False, True, True, False, False, False, False, True, True, True, True, False]


def test_omitted_and_explicit_closed_days_do_not_inherit_other_days_hours() -> None:
    schedule = WeeklySchedule.model_validate(
        {
            "days": [
                {"weekday": 1, "opening_periods": [period(0, 1440)]},
                {"weekday": 7, "opening_periods": []},
            ]
        }
    )

    assert schedule.is_open_at(1, 0)
    assert schedule.is_open_at(1, 1439)
    assert not schedule.is_open_at(2, 0)
    assert not schedule.is_open_at(7, 0)
    assert not WeeklySchedule(days=()).is_open_at(1, 0)


@pytest.mark.parametrize(
    "opening", [period(600, 600), period(1380, 60), period(-1, 600), period(0, 1441)]
)
def test_invalid_opening_period_is_rejected(opening: dict[str, int]) -> None:
    with pytest.raises(ValidationError) as error:
        WeeklySchedule.model_validate(
            {"days": [{"weekday": 1, "opening_periods": [opening]}]}
        )

    assert error.value.errors()[0]["loc"][:4] == ("days", 0, "opening_periods", 0)


def test_overlapping_openings_are_rejected_even_when_unsorted() -> None:
    with pytest.raises(ValidationError, match="opening periods must not overlap"):
        WeeklySchedule.model_validate(
            {
                "days": [
                    {
                        "weekday": 1,
                        "opening_periods": [period(720, 780), period(540, 721)],
                    }
                ]
            }
        )


@pytest.mark.parametrize(
    ("openings", "breaks"),
    [
        ([], [period(600, 630)]),
        ([period(540, 720)], [period(530, 550)]),
        ([period(540, 720), period(720, 900)], [period(710, 730)]),
    ],
)
def test_each_break_must_fit_inside_one_opening_period(
    openings: list[dict[str, int]],
    breaks: list[dict[str, int]],
) -> None:
    with pytest.raises(
        ValidationError, match="each break must fit inside one opening period"
    ):
        WeeklySchedule.model_validate(
            {
                "days": [
                    {
                        "weekday": 1,
                        "opening_periods": openings,
                        "breaks": breaks,
                    }
                ]
            }
        )


def test_overlapping_breaks_are_rejected() -> None:
    with pytest.raises(ValidationError, match="breaks must not overlap"):
        WeeklySchedule.model_validate(
            {
                "days": [
                    {
                        "weekday": 1,
                        "opening_periods": [period(540, 900)],
                        "breaks": [period(620, 660), period(600, 630)],
                    }
                ]
            }
        )


def test_duplicate_weekday_is_rejected() -> None:
    with pytest.raises(ValidationError, match="weekdays must be unique"):
        WeeklySchedule.model_validate({"days": [{"weekday": 1}, {"weekday": 1}]})


@pytest.mark.parametrize("weekday", [0, 8, True, "1"])
def test_schedule_rejects_invalid_weekday(weekday: int | str) -> None:
    with pytest.raises(ValidationError) as error:
        WeeklySchedule.model_validate({"days": [{"weekday": weekday}]})

    assert error.value.errors()[0]["loc"] == ("days", 0, "weekday")


@pytest.mark.parametrize(
    ("weekday", "minute", "message"),
    [
        (0, 540, "weekday must be an ISO weekday from 1 to 7"),
        (1, 1440, "minute must be a local minute from 0 to 1439"),
    ],
)
def test_open_lookup_rejects_invalid_local_coordinates(
    weekday: int, minute: int, message: str
) -> None:
    with pytest.raises(ValueError, match=re.escape(message)):
        WeeklySchedule(days=()).is_open_at(weekday, minute)
