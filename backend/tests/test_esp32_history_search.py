"""Server-side history search over PostgreSQL-compatible archived packet JSON."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from app.models.esp32_telemetry import Esp32Telemetry
from app.models.system import AquaponicsSystem

pytestmark = pytest.mark.asyncio


async def populate_history(session):
    system = AquaponicsSystem(name="Searchable archive test", timezone="UTC")
    other = AquaponicsSystem(name="Separate system", timezone="UTC")
    session.add_all([system, other])
    await session.flush()

    base = datetime(2026, 11, 1, 12, 0, tzinfo=timezone.utc)
    for i in range(5):
        session.add(Esp32Telemetry(
            system_id=system.id,
            device_id="esp32-devkit-01",
            sequence=i,
            uptime_ms=i * 1000,
            received_at=base + timedelta(days=i),
            packet={
                "type": "aquamind_sensor",
                "schema_version": 1,
                "device_id": "esp32-devkit-01",
                "sequence": i,
                "uptime_ms": i * 1000,
                "water_temp_c": 25.0 + i if i != 2 else None,
                "ph_calibrated": False,
                "ph": None,
                "tds_calibrated": False,
                "tds_ppm": None,
                "humidity_pct": 80.0 - i,
            },
        ))
    session.add(Esp32Telemetry(
        system_id=other.id,
        device_id="esp32-devkit-01",
        sequence=200,
        uptime_ms=200000,
        received_at=base + timedelta(days=5),
        packet={
            "type": "aquamind_sensor",
            "schema_version": 1,
            "device_id": "esp32-devkit-01",
            "sequence": 200, "uptime_ms": 200000,
            "water_temp_c": 88.0,
            "ph_calibrated": False, "ph": None,
            "tds_calibrated": False, "tds_ppm": None,
        },
    ))
    await session.commit()
    return system.id, other.id


async def test_search_filters_numeric_values_server_side_and_pages(client, test_session):
    system_id, _ = await populate_history(test_session)
    url = "/api/v1/esp32/telemetry/search"

    response = await client.get(url, params={
        "system_id": str(system_id), "field": "water_temp_c",
        "limit": 2, "offset": 0,
    })
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["total"] == 4
    assert data["limit"] == 2
    assert [x["packet"]["water_temp_c"] for x in data["items"]] == [29.0, 28.0]

    next_page = await client.get(url, params={
        "system_id": str(system_id), "field": "water_temp_c",
        "limit": 2, "offset": 2,
    })
    assert next_page.status_code == 200, next_page.text
    assert next_page.json()["total"] == 4
    assert [x["packet"]["water_temp_c"] for x in next_page.json()["items"]] == [26.0, 25.0]


async def test_search_date_bounds_and_value_bounds_apply_before_pagination(
    client, test_session,
):
    system_id, _ = await populate_history(test_session)
    url = "/api/v1/esp32/telemetry/search"
    response = await client.get(url, params={
        "system_id": str(system_id), "field": "humidity_pct",
        "start_at": "2026-11-02T00:00:00+08:00",
        "end_at": "2026-11-05T00:00:00+08:00",
        "min_value": 78, "max_value": 79,
    })
    assert response.status_code == 200, response.text
    values = [x["packet"]["humidity_pct"] for x in response.json()["items"]]
    assert values == [78.0, 79.0]
    assert response.json()["total"] == 2


async def test_search_rejects_invalid_filters(client, test_session):
    system_id, _ = await populate_history(test_session)
    url = "/api/v1/esp32/telemetry/search"
    cases = [
        {"field": "ph_unverified_estimate"},
        {"field": "arbitrary_sql_column"},
        {"field": "water_temp_c", "limit": 101},
        {"field": "water_temp_c", "offset": -1},
        {"field": "water_temp_c", "min_value": 10, "max_value": 9},
        {"field": "water_temp_c", "start_at": "2026-11-01T00:00:00"},
        {"field": "water_temp_c", "end_at": "2026-11-01T00:00:00"},
        {"field": "water_temp_c", "start_at": "2026-11-05T00:00:00Z",
         "end_at": "2026-11-04T00:00:00Z"},
    ]
    for invalid in cases:
        response = await client.get(url, params={"system_id": str(system_id), **invalid})
        assert response.status_code == 422, (invalid, response.text)


async def test_search_restricts_system_and_does_not_modify_archive(client, test_session):
    system_id, other_id = await populate_history(test_session)
    response = await client.get("/api/v1/esp32/telemetry/search", params={
        "system_id": str(other_id),
        "field": "water_temp_c",
    })
    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["packet"]["water_temp_c"] == 88.0
    assert (await test_session.execute(select(Esp32Telemetry))).scalars().all().__len__() == 6

    empty = await client.get("/api/v1/esp32/telemetry/search", params={
        "system_id": str(uuid4()),
        "field": "water_temp_c",
    })
    assert empty.status_code == 200
    assert empty.json()["total"] == 0
    assert empty.json()["items"] == []



async def test_all_data_returns_every_archived_packet_including_missing_measurements(
    client, test_session,
):
    system_id, other_id = await populate_history(test_session)
    url = "/api/v1/esp32/telemetry/search"
    first = await client.get(url, params={
        "system_id": str(system_id), "field": "all", "limit": 2,
    })
    assert first.status_code == 200, first.text
    assert first.json()["total"] == 5
    assert [entry["packet"]["sequence"] for entry in first.json()["items"]] == [4, 3]

    second = await client.get(url, params={
        "system_id": str(system_id), "field": "all", "limit": 2, "offset": 2,
    })
    assert second.status_code == 200, second.text
    assert [entry["packet"]["sequence"] for entry in second.json()["items"]] == [2, 1]
    # The missing water-temperature value must not remove an entire packet.
    assert second.json()["items"][0]["packet"]["water_temp_c"] is None

    other = await client.get(url, params={
        "system_id": str(other_id), "field": "all",
    })
    assert other.status_code == 200
    assert other.json()["total"] == 1
    assert other.json()["items"][0]["packet"]["water_temp_c"] == 88.0


async def test_all_data_filters_dates_and_rejects_numeric_range_without_sensor(
    client, test_session,
):
    system_id, _ = await populate_history(test_session)
    url = "/api/v1/esp32/telemetry/search"
    response = await client.get(url, params={
        "system_id": str(system_id),
        "field": "all",
        "start_at": "2026-11-02T00:00:00Z",
        "end_at": "2026-11-04T00:00:00Z",
    })
    assert response.status_code == 200, response.text
    assert response.json()["total"] == 2
    assert [entry["packet"]["sequence"] for entry in response.json()["items"]] == [2, 1]
    invalid = await client.get(url, params={
        "system_id": str(system_id), "field": "all", "min_value": 25.0,
    })
    assert invalid.status_code == 422


async def test_omitted_field_defaults_to_all_packets(client, test_session):
    system_id, _ = await populate_history(test_session)
    response = await client.get("/api/v1/esp32/telemetry/search", params={
        "system_id": str(system_id),
    })
    assert response.status_code == 200
    assert response.json()["total"] == 5


async def test_imported_schedule_search_preserves_original_timestamp(client, test_session):
    system_id, _ = await populate_history(test_session)
    row = (await test_session.execute(select(Esp32Telemetry).where(
        Esp32Telemetry.system_id == system_id, Esp32Telemetry.sequence == 0
    ))).scalar_one()
    row.device_id = "test-esp32-devkit-01"
    row.packet = {**row.packet, "device_id": row.device_id}
    row.validation_at = datetime(2026, 11, 1, 4, tzinfo=timezone.utc)
    await test_session.commit()
    response = await client.get("/api/v1/esp32/telemetry/search", params={
        "system_id": str(system_id), "start_at": "2026-11-01T11:00:00+08:00",
        "end_at": "2026-11-01T13:00:00+08:00",
    })
    assert response.status_code == 200, response.text
    assert response.json()["total"] == 1
    item = response.json()["items"][0]
    assert datetime.fromisoformat(item["received_at"]).hour == 12
    assert datetime.fromisoformat(item["validation_at"]).hour == 4
    assert item["packet"]["device_id"] == "test-esp32-devkit-01"


async def test_history_is_read_only_and_preserves_existing_corrections(client, test_session):
    system_id, _ = await populate_history(test_session)
    row = (await test_session.execute(select(Esp32Telemetry).where(
        Esp32Telemetry.system_id == system_id, Esp32Telemetry.sequence == 0
    ))).scalar_one()
    row.correction_log = [{
        "field": "water_temp_c", "value": 25.3, "reason": "Reference thermometer",
        "original_value": 25.0, "editor_id": str(uuid4()),
        "corrected_at": datetime.now(timezone.utc).isoformat(),
    }]
    await test_session.commit()
    response = await client.post(
        f"/api/v1/esp32/telemetry/{row.id}/corrections",
        params={"system_id": str(system_id)},
        json={"field": "water_temp_c", "value": 25.4, "reason": "Reference thermometer"},
    )
    assert response.status_code in (404, 405)
    history = await client.get("/api/v1/esp32/telemetry/search", params={
        "system_id": str(system_id),
    })
    assert history.status_code == 200
    item = next(x for x in history.json()["items"] if x["id"] == str(row.id))
    assert item["packet"]["water_temp_c"] == 25.0
    assert len(item["correction_log"]) == 1
    assert item["correction_log"][0]["value"] == 25.3


async def test_history_accepts_csv_import_provenance_without_rewriting_archive(
    client, test_session,
):
    """Import provenance is not a value correction; both must serialize."""
    system_id, _ = await populate_history(test_session)
    rows = (await test_session.execute(
        select(Esp32Telemetry).where(Esp32Telemetry.system_id == system_id)
        .order_by(Esp32Telemetry.sequence)
    )).scalars().all()
    provenance = {
        "type": "csv_import",
        "source_file": "water_monitoring_postgres(1).csv",
        "sensor_statuses": {
            "ph_status": "Device reported; calibration not independently verified",
            "tds_status": "Device reported; calibration not independently verified",
        },
        "raw_measurements_unavailable": True,
    }
    correction = {
        "field": "water_temp_c",
        "value": 25.3,
        "reason": "Reference thermometer",
        "original_value": 25.0,
        "corrected_at": "2026-11-01T13:00:00+00:00",
        "editor_id": str(uuid4()),
    }
    rows[0].correction_log = [provenance]
    rows[1].correction_log = [correction, provenance]
    await test_session.commit()

    resp = await client.get("/api/v1/esp32/telemetry/search", params={
        "system_id": str(system_id), "field": "all", "limit": 25,
    })
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["total"] == 5
    by_seq = {item["packet"]["sequence"]: item for item in body["items"]}
    assert by_seq[0]["correction_log"] == [provenance]
    returned_correction, returned_provenance = by_seq[1]["correction_log"]
    assert returned_correction["field"] == correction["field"]
    assert returned_correction["value"] == correction["value"]
    assert returned_correction["reason"] == correction["reason"]
    assert returned_correction["original_value"] == correction["original_value"]
    assert returned_correction["editor_id"] == correction["editor_id"]
    assert datetime.fromisoformat(returned_correction["corrected_at"].replace("Z", "+00:00")) == datetime.fromisoformat(correction["corrected_at"])
    assert returned_provenance == provenance
    assert by_seq[0]["packet"]["water_temp_c"] == 25.0
    assert by_seq[1]["packet"]["water_temp_c"] == 26.0

    # No provenance is removed, and the database stays unchanged by search.
    await test_session.refresh(rows[0])
    await test_session.refresh(rows[1])
    assert rows[0].correction_log == [provenance]
    assert rows[1].correction_log == [correction, provenance]
