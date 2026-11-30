#!/usr/bin/env python3
"""Read-only verification before pointing AquaMind at a reduced schema.

Run from the backend directory:
    .venv/bin/python deploy/check_monitoring_database.py --database aquamind_clean --compare-with aquamind_recovery

Does not modify rows, roles, schema, environment, or the running service.
"""
from __future__ import annotations

import argparse
import asyncio
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.db.monitoring_schema import (
    MONITORING_DATABASE_TABLES,
    validate_exact_monitoring_schema,
    validate_monitoring_schema,
)
from app.db.session import create_engine


def database_name(value: str) -> str:
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", value):
        raise argparse.ArgumentTypeError("Use a simple lowercase PostgreSQL database name")
    return value


async def inspect_database(name: str, *, strict: bool = False) -> dict[str, int]:
    url = make_url(settings.DATABASE_URL).set(database=name)
    if not url.drivername.startswith("postgresql+"):
        raise RuntimeError("PostgreSQL is required for the monitoring database")

    # Preserve credentials internally; never print, log or save the URL.
    engine = create_engine(url.render_as_string(hide_password=False))
    try:
        async with engine.connect() as connection:
            await connection.run_sync(
                validate_exact_monitoring_schema if strict else validate_monitoring_schema
            )
            user_count = (await connection.execute(
                text("SELECT count(*) FROM users WHERE is_active = true")
            )).scalar_one()
            system_count = (await connection.execute(
                text("SELECT count(*) FROM aquaponics_systems WHERE deleted_at IS NULL")
            )).scalar_one()
            packet_count = (await connection.execute(
                text("SELECT count(*) FROM esp32_telemetry")
            )).scalar_one()
            print(f"{name}: valid ({len(MONITORING_DATABASE_TABLES)} required tables)")
            print(f"  Active users: {user_count}")
            print(f"  Systems: {system_count}")
            print(f"  ESP32 archived packets: {packet_count}")
            if user_count == 0 or system_count == 0:
                raise RuntimeError(
                    f"{name} has no active administrator or aquaponics system"
                )
            return {"users": user_count, "systems": system_count, "packets": packet_count}
    finally:
        await engine.dispose()


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=database_name, default="aquamind_clean")
    parser.add_argument("--compare-with", type=database_name, default=None)
    args = parser.parse_args()

    try:
        target = await inspect_database(args.database, strict=True)
        if args.compare_with is not None:
            if args.compare_with == args.database:
                raise RuntimeError("Source and target must be distinct databases")
            source = await inspect_database(args.compare_with)
            if target["packets"] != source["packets"]:
                raise RuntimeError(
                    f"Packet count mismatch: {args.database}={target['packets']} "
                    f"vs {args.compare_with}={source['packets']}. "
                    "Do not switch the running website yet."
                )
            print("Archive packet counts match.")
        print("Read-only monitoring database check passed.")
        return 0
    except Exception as exc:
        print(f"Monitoring database check FAILED: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
