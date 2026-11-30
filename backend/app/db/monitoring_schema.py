"""Read-only compatibility checks for AquaMind's reduced monitoring database.

The trimmed database is derived from a verified complete backup. It keeps
only tables that support the current login, dashboard, sensor, history,
warnings, and settings flows. This module NEVER creates, alters or drops data.
"""
from __future__ import annotations

from sqlalchemy import inspect
from sqlalchemy.engine import Connection

from app.db.base import Base

# Register the existing ORM models. Only the listed tables are required on a
# monitoring-only deployment; legacy model modules remain defined for the
# full profile and the existing migration history.
from app.models import actuators, alerts, esp32_capture, esp32_telemetry, other, sensors, system  # noqa: F401

MONITORING_APPLICATION_TABLES: frozenset[str] = frozenset({
    "users",
    "refresh_tokens",
    "audit_logs",
    "aquaponics_systems",
    "esp32_telemetry",
    "esp32_capture_state",
    "sensors",
    "sensor_readings",
    "sensor_calibrations",
    "system_settings",
    "alerts",
    "alert_thresholds",
    "actuators",
})

# A preserved Alembic marker is needed to describe the snapshot's migration
# baseline. The default Alembic upgrade path is NOT a future migration plan
# for a manually pruned schema.
MONITORING_DATABASE_TABLES = MONITORING_APPLICATION_TABLES | {"alembic_version"}


def validate_monitoring_schema(connection: Connection) -> None:
    """Fail closed if a required monitoring table or ORM column is missing.

    This prevents a misleading HTTP 200 health response when AquaMind was
    pointed at an incompatible or partially restored PostgreSQL database.
    All checks use schema introspection; no rows or DDL are modified.
    """
    inspector = inspect(connection)
    existing = set(inspector.get_table_names())
    missing_tables = MONITORING_DATABASE_TABLES - existing
    if missing_tables:
        raise RuntimeError(
            "Monitoring database is missing required tables: "
            + ", ".join(sorted(missing_tables))
        )

    missing_columns: list[str] = []
    for table in sorted(MONITORING_APPLICATION_TABLES):
        expected = set(Base.metadata.tables[table].columns.keys())
        actual = {column["name"] for column in inspector.get_columns(table)}
        if absent := expected - actual:
            missing_columns.append(f"{table}: {', '.join(sorted(absent))}")

    if missing_columns:
        raise RuntimeError(
            "Monitoring database is missing required columns: "
            + "; ".join(missing_columns)
        )



def validate_exact_monitoring_schema(connection: Connection) -> None:
    """Require exactly the planned 13 application tables plus Alembic marker.

    This stricter check is for the PRE-SWITCH CLI on aquamind_clean only.
    Normal service startup accepts a compatible database containing legacy
    tables, so this check is deliberately separate from the base validator.
    """
    validate_monitoring_schema(connection)
    extra_tables = set(inspect(connection).get_table_names()) - MONITORING_DATABASE_TABLES
    if extra_tables:
        raise RuntimeError(
            "Monitoring-only database still has retired tables: "
            + ", ".join(sorted(extra_tables))
            + ". Review the clean copy before changing the website database."
        )
