"""Authenticated dashboard access to saved USB serial ESP32 telemetry.

No public ESP32 HTTP ingestion endpoint is exposed: the Pi reads
the attached USB device locally in Esp32SerialWorker.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_current_user, get_db_session, require_admin
from app.models.esp32_capture import Esp32CaptureState
from app.models.esp32_telemetry import Esp32Telemetry
from app.models.system import AquaponicsSystem
from app.schemas.esp32_telemetry import (
    Esp32TelemetryResponse, Esp32TelemetrySearchResponse, Esp32HistoryWarningSummary,
    Esp32CaptureUpdate, Esp32CaptureResponse,
)

router = APIRouter(
    prefix="/esp32", tags=["ESP32 telemetry"],
    dependencies=[Depends(get_current_user)],
)


def _capture_view(system_id: UUID, state: Esp32CaptureState | None) -> dict:
    if state is None:
        return {"system_id": system_id, "mode": "live", "interval_minutes": 5}
    return {
        "system_id": system_id,
        "device_id": state.device_id,
        "mode": state.mode,
        "interval_minutes": state.interval_minutes,
        "latest_received_at": state.latest_received_at,
        "last_saved_at": state.last_saved_at,
        "last_saved_scheduled_at": state.last_saved_scheduled_at,
        "next_save_at": state.next_save_at,
    }


async def _check_system(session: AsyncSession, system_id: UUID) -> None:
    system = await session.get(AquaponicsSystem, system_id)
    if system is None or system.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Aquaponics system not found")


@router.get("/capture", response_model=Esp32CaptureResponse)
async def get_esp32_capture(
    system_id: UUID, session: AsyncSession = Depends(get_db_session),
) -> dict:
    await _check_system(session, system_id)
    state = await session.get(Esp32CaptureState, system_id)
    return _capture_view(system_id, state)


@router.put(
    "/capture", response_model=Esp32CaptureResponse,
    dependencies=[Depends(require_admin)],
)
async def update_esp32_capture(
    system_id: UUID,
    update: Esp32CaptureUpdate,
    session: AsyncSession = Depends(get_db_session),
) -> dict:
    """Only administrators may change collection; never accepts arbitrary keys."""
    await _check_system(session, system_id)
    state = await session.get(Esp32CaptureState, system_id, with_for_update=True)
    if state is None:
        state = Esp32CaptureState(system_id=system_id, mode="live", interval_minutes=5)
        session.add(state)

    if state.mode != update.mode or state.interval_minutes != update.interval_minutes:
        now = datetime.now(timezone.utc)
        state.mode = update.mode
        state.interval_minutes = update.interval_minutes
        # A changed setting starts a NEW interval. Old packets cannot count
        # toward it, and the timer never fabricates a missed reading.
        state.window_started_at = now if update.mode == "timed" else None
        state.next_save_at = (
            now + timedelta(minutes=update.interval_minutes)
            if update.mode == "timed" else None
        )
    await session.commit()
    await session.refresh(state)
    return _capture_view(system_id, state)


# Search only supported numeric measurements. The wire protocol may contain
# unverified estimates; deliberately omit them from normal history search.
# Historical pH/TDS values are device claims, never server calibration proof.
HistoricalField = Literal[
    "all", "water_temp_c", "ph", "tds_ppm", "water_level_pct",
    "water_height_cm", "distance_cm", "air_temp_c", "humidity_pct",
]


@router.get(
    "/telemetry/search",
    response_model=Esp32TelemetrySearchResponse,
)
async def search_esp32_telemetry(
    system_id: UUID,
    field: HistoricalField = "all",
    start_at: datetime | None = None,
    end_at: datetime | None = None,
    min_value: float | None = Query(default=None, allow_inf_nan=False),
    max_value: float | None = Query(default=None, allow_inf_nan=False),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1000000),
    session: AsyncSession = Depends(get_db_session),
) -> dict:
    """Authenticated, system-scoped search of all archived ESP32 measurements.

    Imported validation schedules use validation_at; other records use receipt time.
    Date range is [start, end).
    "all" returns complete archived packets, with missing fields preserved.
    Results are deterministically ordered newest first, with a total count.
    """
    for name, value in (("start_at", start_at), ("end_at", end_at)):
        if value is not None and (value.tzinfo is None or value.utcoffset() is None):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{name} must include a timezone offset",
            )
    if start_at is not None and end_at is not None and start_at >= end_at:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="start_at must be earlier than end_at",
        )
    if min_value is not None and max_value is not None and min_value > max_value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="min_value must be less than or equal to max_value",
        )

    history_time = func.coalesce(Esp32Telemetry.validation_at, Esp32Telemetry.received_at)
    # "all" shows all stored packets for the system, including packets where
    # some probes returned null. Never put a user-supplied SQL key into JSON.
    filters = [Esp32Telemetry.system_id == system_id]
    numeric = None
    if field != "all":
        numeric = Esp32Telemetry.packet[field].as_float()
        filters.append(numeric.is_not(None))
    if start_at is not None:
        filters.append(history_time >= start_at.astimezone(timezone.utc))
    if end_at is not None:
        filters.append(history_time < end_at.astimezone(timezone.utc))
    if min_value is not None and numeric is not None:
        filters.append(numeric >= min_value)
    if max_value is not None and numeric is not None:
        filters.append(numeric <= max_value)
    if field == "all" and (min_value is not None or max_value is not None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Value filters require an individual sensor field",
        )

    total = (
        await session.execute(
            select(func.count()).select_from(Esp32Telemetry).where(*filters)
        )
    ).scalar_one()

    rows = (
        await session.execute(
            select(Esp32Telemetry)
            .where(*filters)
            .order_by(history_time.desc(), Esp32Telemetry.id.desc())
            .offset(offset)
            .limit(limit)
        )
    ).scalars().all()
    return {
        "items": rows,
        "total": total,
        "limit": limit,
        "offset": offset,
    }



@router.get(
    "/telemetry/warnings/summary",
    response_model=Esp32HistoryWarningSummary,
)
async def summarize_history_warnings(
    system_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> dict:
    """Count saved packets with at least one red History cell, not alert rows.

    This applies the History page's advisory pH (6.5-7.5), TDS (>1000 ppm)
    and water level (<75%) limits, plus ESP32 sensor-read faults. One saved
    packet is counted once even if several fields are flagged. No records
    are created, changed, or reclassified.
    """
    await _check_system(session, system_id)
    packet = Esp32Telemetry.packet

    def raw_status(sensor: str):
        return packet["raw_readings"][sensor]["status"].as_string()

    def raw_usable(sensor: str):
        value = raw_status(sensor)
        return or_(value.is_(None), value == "ok")

    def raw_fault(sensor: str):
        value = raw_status(sensor)
        return and_(value.is_not(None), value.notin_(("ok", "not_configured")))

    threshold_flag = or_(
        and_(
            raw_usable("ultrasonic"),
            packet["water_level_pct"].as_float() < 75,
        ),
        and_(
            raw_usable("ph"),
            packet["ph_calibrated"].as_boolean().is_(True),
            or_(packet["ph"].as_float() < 6.5, packet["ph"].as_float() > 7.5),
        ),
        and_(
            raw_usable("tds"),
            packet["tds_calibrated"].as_boolean().is_(True),
            packet["tds_ppm"].as_float() > 1000,
        ),
    )
    fault_flag = or_(*(
        raw_fault(sensor)
        for sensor in (
            "water_temperature", "air_temperature", "humidity",
            "ultrasonic", "ph", "tds",
        )
    ))
    counts = (await session.execute(
        select(
            func.count().label("total_packets"),
            func.count().filter(or_(threshold_flag, fault_flag)).label("warning_packets"),
            func.count().filter(threshold_flag).label("threshold_packets"),
            func.count().filter(fault_flag).label("fault_packets"),
        ).where(Esp32Telemetry.system_id == system_id)
    )).one()
    return {
        "total_packets": counts.total_packets,
        "warning_packets": counts.warning_packets,
        "threshold_packets": counts.threshold_packets,
        "fault_packets": counts.fault_packets,
    }


@router.get(
    "/telemetry/latest",
    response_model=Esp32TelemetryResponse | None,
)
async def latest_esp32_telemetry(
    system_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> Esp32Telemetry | dict | None:
    # Current monitoring must not depend on the selected archive frequency.
    state = await session.get(Esp32CaptureState, system_id)
    if (
        state is not None and state.latest_packet is not None
        and state.latest_received_at is not None
        and state.latest_packet_id is not None
    ):
        return {
            "id": state.latest_packet_id,
            "system_id": system_id,
            "received_at": state.latest_received_at,
            "packet": state.latest_packet,
        }
    # Upgrade compatibility: show pre-migration archived packets until
    # the first new USB packet is received.
    query = (
        select(Esp32Telemetry)
        .where(Esp32Telemetry.system_id == system_id,
               Esp32Telemetry.device_id != 'test-esp32-devkit-01')
        .order_by(Esp32Telemetry.received_at.desc(), Esp32Telemetry.id.desc())
        .limit(1)
    )
    return (await session.execute(query)).scalar_one_or_none()


@router.get(
    "/telemetry",
    response_model=list[Esp32TelemetryResponse],
)
async def history_esp32_telemetry(
    system_id: UUID,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_db_session),
) -> list[Esp32Telemetry]:
    query = (
        select(Esp32Telemetry)
        .where(Esp32Telemetry.system_id == system_id)
        .order_by(Esp32Telemetry.received_at.desc(), Esp32Telemetry.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return list((await session.execute(query)).scalars().all())
