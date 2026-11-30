"""Read-only actuator listing for legacy Dashboard compatibility.

The monitoring-only website has no pump, servo, relay, or automation
controls. The existing Dashboard still requests the legacy actuator list;
only this safe GET endpoint is mounted in reduced-schema deployments.
"""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_db_session
from app.models.actuators import Actuator
from app.schemas.actuator import ActuatorResponse

router = APIRouter(prefix="/actuators", tags=["actuators"])


@router.get("", response_model=list[ActuatorResponse])
async def list_monitoring_actuators(
    system_id: UUID | None = Query(default=None),
    include_deleted: bool = Query(default=False),
    session: AsyncSession = Depends(get_db_session),
) -> list[Actuator]:
    statement = select(Actuator)
    if system_id is not None:
        statement = statement.where(Actuator.system_id == system_id)
    if not include_deleted:
        statement = statement.where(Actuator.deleted_at.is_(None))
    statement = statement.order_by(Actuator.created_at.desc())
    return list((await session.execute(statement)).scalars().all())
