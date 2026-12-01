"""Dashboard history warnings use the same advisory criteria as red History cells."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models.esp32_telemetry import Esp32Telemetry
from app.models.system import AquaponicsSystem

pytestmark = pytest.mark.asyncio


def packet(sequence: int, **changes) -> dict:
    value = {
        "type": "aquamind_sensor",
        "schema_version": 1,
        "device_id": "esp32-devkit-01",
        "sequence": sequence,
        "uptime_ms": sequence * 1000,
        "water_temp_c": 26.0,
        "ph_calibrated": True,
        "ph": 7.0,
        "tds_calibrated": True,
        "tds_ppm": 500,
        "water_level_pct": 90.0,
        "air_temp_c": 27.0,
        "humidity_pct": 70.0,
    }
    value.update(changes)
    return value


async def test_history_warnings_are_system_scoped_and_count_packets_once(
    client, test_session,
):
    system = AquaponicsSystem(name="Warning summary", timezone="Asia/Manila")
    other = AquaponicsSystem(name="Different system", timezone="Asia/Manila")
    test_session.add_all([system, other])
    await test_session.flush()

    base = datetime(2026, 11, 12, 8, tzinfo=timezone.utc)
    entries = [
        # Two threshold cells and a device read fault in ONE packet.
        packet(1, ph=8.1, tds_ppm=1200,
               raw_readings={"humidity": {"status": "read_error"}}),
        packet(2, water_level_pct=74.9),  # strict lower bound
        # A faulty ultrasonic sensor masks even an apparent low water value.
        packet(3, water_level_pct=20.0,
               raw_readings={"ultrasonic": {"status": "timeout"}}),
        packet(4, ph=6.5, tds_ppm=1000, water_level_pct=75.0),
        # Missing or uncalibrated values are not historical warnings.
        packet(5, ph_calibrated=False, ph=None, tds_calibrated=False,
               tds_ppm=None,
               raw_readings={"ph": {"status": "not_configured"}}),
    ]
    for i, data in enumerate(entries):
        test_session.add(Esp32Telemetry(
            system_id=system.id, device_id=data["device_id"],
            sequence=data["sequence"], uptime_ms=data["uptime_ms"],
            received_at=base + timedelta(seconds=i),
            packet=data,
        ))
    foreign_packet = packet(6, water_level_pct=30.0)
    test_session.add(Esp32Telemetry(
        system_id=other.id, device_id=foreign_packet["device_id"],
        sequence=6, uptime_ms=6000,
        received_at=base, packet=foreign_packet,
    ))
    await test_session.commit()

    url = "/api/v1/esp32/telemetry/warnings/summary"
    response = await client.get(url, params={"system_id": str(system.id)})
    assert response.status_code == 200, response.text
    assert response.json() == {
        "total_packets": 5,
        "warning_packets": 3,
        "threshold_packets": 2,
        "fault_packets": 2,
    }
    other_result = await client.get(url, params={"system_id": str(other.id)})
    assert other_result.status_code == 200, other_result.text
    assert other_result.json()["warning_packets"] == 1

    # Summary is read-only; do not manufacture records in the alerts table.
    rows = (await test_session.execute(select(Esp32Telemetry))).scalars().all()
    assert len(rows) == 6
    assert rows[0].packet is not None


async def test_history_warnings_reject_unknown_system(client):
    response = await client.get(
        "/api/v1/esp32/telemetry/warnings/summary",
        params={"system_id": str(uuid4())},
    )
    assert response.status_code == 404
