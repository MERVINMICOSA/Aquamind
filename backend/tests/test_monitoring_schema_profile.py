"""Reduced PostgreSQL schema compatibility and API-boundary regression tests.

These tests never alter or need access to a Raspberry Pi database.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys

import httpx
import pytest
from sqlalchemy import create_engine as create_sync_engine
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.dependencies import get_db_session
from app.core.config import settings
from app.db.base import Base
from app.db.enums import UserRole
from app.db.monitoring_schema import (
    MONITORING_APPLICATION_TABLES,
    MONITORING_DATABASE_TABLES,
    validate_monitoring_schema,
    validate_exact_monitoring_schema,
)
from app.db.session import create_engine
from app.main import app
from app.models.esp32_telemetry import Esp32Telemetry
from app.models.system import AquaponicsSystem, User
from app.services.security_service import hash_password

ROOT = Path(__file__).resolve().parents[1]
KEY = "aquamind-monitoring-profile-test-secret-" + "abcdef0123456789" * 4


def create_minimal_schema(connection, omit: str | None = None) -> None:
    chosen_tables = sorted(MONITORING_APPLICATION_TABLES - ({omit} if omit else set()))
    Base.metadata.create_all(
        connection,
        tables=[Base.metadata.tables[name] for name in chosen_tables],
    )
    connection.exec_driver_sql("CREATE TABLE alembic_version (version_num varchar(32))")


def test_exact_reduced_schema_passes_read_only_compatibility_check():
    engine = create_sync_engine("sqlite:///:memory:")
    try:
        with engine.begin() as connection:
            create_minimal_schema(connection)
            validate_monitoring_schema(connection)
            validate_exact_monitoring_schema(connection)
            from sqlalchemy import inspect
            assert set(inspect(connection).get_table_names()) == MONITORING_DATABASE_TABLES
    finally:
        engine.dispose()


def test_extra_retired_table_is_rejected_only_by_exact_clean_schema_preflight():
    engine = create_sync_engine("sqlite:///:memory:")
    try:
        with engine.begin() as connection:
            create_minimal_schema(connection)
            connection.exec_driver_sql("CREATE TABLE retired_feeding_events (id int)")
            # Regular startup may temporarily run against a compatible
            # full-schema database while a safe cutover is being prepared.
            validate_monitoring_schema(connection)
            with pytest.raises(RuntimeError, match="retired_feeding_events"):
                validate_exact_monitoring_schema(connection)
    finally:
        engine.dispose()


def test_missing_monitoring_table_fails_preflight_without_writes():
    engine = create_sync_engine("sqlite:///:memory:")
    try:
        with engine.begin() as connection:
            create_minimal_schema(connection, omit="esp32_capture_state")
            with pytest.raises(RuntimeError, match="esp32_capture_state"):
                validate_monitoring_schema(connection)
    finally:
        engine.dispose()


def test_missing_orm_columns_fail_preflight_without_migration():
    engine = create_sync_engine("sqlite:///:memory:")
    try:
        with engine.begin() as connection:
            create_minimal_schema(connection, omit="esp32_telemetry")
            connection.exec_driver_sql(
                "CREATE TABLE esp32_telemetry (id varchar(36) primary key)"
            )
            with pytest.raises(RuntimeError, match="esp32_telemetry"):
                validate_monitoring_schema(connection)
    finally:
        engine.dispose()


def test_monitoring_profile_disables_retired_endpoints_and_actuator_writes():
    environment = os.environ.copy()
    environment["AQUAMIND_MONITORING_ONLY"] = "true"
    environment["HARDWARE_ENABLED"] = "false"
    environment["ESP32_SERIAL_ENABLED"] = "false"
    program = (
        "import json; from app.main import app; "
        "print(json.dumps({p: list(m.keys()) "
        "for p, m in app.openapi()['paths'].items()}))"
    )
    process = subprocess.run(
        [sys.executable, "-c", program],
        cwd=ROOT, env=environment,
        check=True, capture_output=True, text=True, timeout=30,
    )
    paths: dict[str, list[str]] = json.loads(process.stdout.strip())
    required = {
        "/api/v1/auth/login",
        "/api/v1/auth/me",
        "/api/v1/systems",
        "/api/v1/system-settings",
        "/api/v1/sensors",
        "/api/v1/sensor-readings/latest",
        "/api/v1/alerts",
        "/api/v1/alert-thresholds",
        "/api/v1/esp32/telemetry/search",
        "/api/v1/esp32/capture",
        "/api/v1/actuators",
    }
    assert not required - paths.keys(), required - paths.keys()
    for prefix in (
        "/api/v1/actuator-events",
        "/api/v1/automation-rules",
        "/api/v1/automation-runs",
        "/api/v1/feeding",
        "/api/v1/refill",
        "/api/v1/tanks",
        "/api/v1/grow-beds",
        "/api/v1/reservoirs",
        "/api/v1/system-events",
    ):
        assert not any(path.startswith(prefix) for path in paths), prefix
    assert set(paths["/api/v1/actuators"]) == {"get"}


@pytest.mark.asyncio
async def test_login_history_and_monitoring_endpoints_work_with_only_thirteen_tables(
    monkeypatch,
):
    """Full app's supported endpoint logic needs no removed tables."""
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", KEY)
    engine = create_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    try:
        async with engine.begin() as connection:
            await connection.run_sync(create_minimal_schema)
        factory = async_sessionmaker(
            engine, class_=AsyncSession, expire_on_commit=False
        )
        async with factory() as session:
            user = User(
                username="admin",
                password_hash=hash_password("AquaMindTestPassword123!"),
                role=UserRole.ADMIN,
                is_active=True,
            )
            system = AquaponicsSystem(
                name="AquaMind Tilapia and Lettuce",
                timezone="Asia/Manila",
                is_active=True,
            )
            session.add_all([user, system])
            await session.flush()
            session.add(Esp32Telemetry(
                system_id=system.id,
                device_id="esp32-devkit-01",
                sequence=123,
                uptime_ms=123456,
                packet={
                    "type": "aquamind_sensor",
                    "schema_version": 1,
                    "device_id": "esp32-devkit-01",
                    "sequence": 123,
                    "uptime_ms": 123456,
                    "water_temp_c": 27.56,
                    "ph_calibrated": False,
                    "ph": None,
                    "tds_calibrated": False,
                    "tds_ppm": None,
                },
            ))
            system_id = str(system.id)
            await session.commit()

        async def override_get_db_session():
            async with factory() as session:
                yield session

        app.dependency_overrides[get_db_session] = override_get_db_session
        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(
                transport=transport, base_url="http://test"
            ) as client:
                login = await client.post("/api/v1/auth/login", json={
                    "username": "admin", "password": "AquaMindTestPassword123!",
                })
                assert login.status_code == 200, login.text
                headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
                cases = [
                    ("/api/v1/auth/me", {}),
                    ("/api/v1/systems", {}),
                    ("/api/v1/sensors", {"system_id": system_id}),
                    ("/api/v1/sensor-readings/latest", {"system_id": system_id}),
                    ("/api/v1/actuators", {"system_id": system_id}),
                    ("/api/v1/alerts", {"system_id": system_id}),
                    ("/api/v1/alert-thresholds", {}),
                    ("/api/v1/system-settings", {"system_id": system_id}),
                    ("/api/v1/esp32/capture", {"system_id": system_id}),
                    ("/api/v1/esp32/telemetry/search", {
                        "system_id": system_id, "field": "all",
                    }),
                ]
                for url, params in cases:
                    result = await client.get(url, params=params, headers=headers)
                    assert result.status_code == 200, (url, result.text)
                history = await client.get(
                    "/api/v1/esp32/telemetry/search",
                    params={"system_id": system_id, "field": "all"},
                    headers=headers,
                )
                assert history.json()["total"] == 1
                assert history.json()["items"][0]["packet"]["water_temp_c"] == 27.56
        finally:
            app.dependency_overrides.clear()
    finally:
        await engine.dispose()
