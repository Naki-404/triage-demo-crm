"""Office time of the training centre: the database keeps UTC, timetables are written in Almaty time (UTC+5, no DST)."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta

ALMATY_UTC_OFFSET = 5
_OFFSET = timedelta(hours=ALMATY_UTC_OFFSET)


def to_utc(day: date, at: time) -> datetime:
    return datetime.combine(day, at) - _OFFSET


def to_local(moment: datetime) -> datetime:
    return moment + _OFFSET
