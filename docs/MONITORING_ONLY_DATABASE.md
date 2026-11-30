# AquaMind monitoring-only database profile (Raspberry Pi)

This optional deployment keeps the current **Dashboard, Sensors, History,
Water Flow, Settings, login, warnings, and ESP32 USB packet capture** while
retiring APIs for feeding, refill, automation, fish/raft/reservoir management,
system events, and actuator execution.

The normal configuration remains unchanged. Setting
`AQUAMIND_MONITORING_ONLY=true` opts into this profile **only after**
`aquamind_clean` has been created, reviewed, and validated.

## Kept tables

The reduced schema keeps 13 application tables:

| Table | Why it stays |
| --- | --- |
| `users` | Login / admin |
| `refresh_tokens` | Auth sessions |
| `audit_logs` | Login and settings audit |
| `aquaponics_systems` | System identity |
| `esp32_telemetry` | Archived packets, including 39,448 recovered readings |
| `esp32_capture_state` | Current packet and archive interval settings |
| `sensors` | Registered sensor configuration |
| `sensor_readings` | Registered measurement history |
| `sensor_calibrations` | Calibrations |
| `system_settings` | Website settings |
| `alerts` | Archived warnings |
| `alert_thresholds` | Warning thresholds |
| `actuators` | Read-only legacy Dashboard list and alert FK compatibility |

Also retain `alembic_version` (migration tracking). The unpruned
`aquamind_recovery` database and `aquamind_archive` must remain untouched.

**Do not** use `Base.metadata.create_all()` or the historical, full-profile
Alembic migration chain to rebuild this pruned database. It is a separately
maintained deployment profile. Future schema migrations must be reviewed
for compatibility with these 13 tables.

## Code behavior in monitoring-only mode

- All existing authenticated monitoring, history, calibration, warnings,
  settings, login and ESP32 capture endpoints stay available.
- Retired tank, grow-bed, reservoir, feeding, refill, system-events and
  automation endpoints are **not registered**.
- `GET /api/v1/actuators` remains for Dashboard compatibility, but actuator
  creation, editing, deletion and execution endpoints are **not registered**.
- `HARDWARE_ENABLED=true` is rejected during startup. Physical pump and relay
  controls are not part of this reduced deployment. USB ESP32 collection works
  independently with `ESP32_SERIAL_ENABLED=true`.
- On startup, a read-only schema preflight checks that all required tables
  and ORM columns exist. If they don't, the API fails closed with a clear
  error instead of presenting an empty history or a misleading healthy state.

## Raspberry Pi safe rollout

1. **First protect the working database**, for example:

   ```bash
   cd ~/Desktop/Aquamind/backend
   umask 077
   sudo -u postgres pg_dump -Fc -d aquamind_recovery \
     > ~/Desktop/Aquamind/restore/aquamind_recovery_before_clean_rollout.dump
   pg_restore -l ~/Desktop/Aquamind/restore/aquamind_recovery_before_clean_rollout.dump >/dev/null
   ```

2. Create `aquamind_clean` only if it does not already exist. Restore a
   complete, verified snapshot there, and **only on that copy** remove
   unused tables according to the agreed list using `DROP TABLE ... RESTRICT`.
   Never use `CASCADE`. Verify the resulting 14 table names (`13`
   application tables plus `alembic_version`) and ensure no remaining
   foreign key references a removed table. If PostgreSQL refuses the drop,
   stop and inspect rather than bypassing dependencies.

3. Pull the updated GitHub `main`, then run this **read-only preflight**
   from the backend directory, before changing `.env`:

   ```bash
   cd ~/Desktop/Aquamind/backend
   git -C .. pull --ff-only origin main
   .venv/bin/python deploy/check_monitoring_database.py \
     --database aquamind_clean --compare-with aquamind_recovery
   ```

   The checker **requires exactly 13 application tables plus
   \`alembic_version\` on the clean target**, and allows extra legacy tables
   only in the source database used for comparison. It prints active
   users/systems and packet counts. For the recovered 2026-11-26 snapshot
   the archive was
   39,448 packets; counts may be higher if newer genuine packets arrived.
   The script refuses a switch when packet counts differ, even if both
   databases otherwise look valid.

4. **Only after the preflight passes**, make a copy of the active backend
   `.env` and edit the copy of the deployment settings:

   ```bash
   cp -p .env ".env.backup.$(date +%Y%m%d-%H%M%S)"
   nano .env
   ```

   Retain the existing database login, password, host, port, JWT key, ESP32
   serial configuration, and original system UUID. Set or edit:

   ```dotenv
   AQUAMIND_MONITORING_ONLY=true
   HARDWARE_ENABLED=false
   ```

   Change only the database segment of `DATABASE_URL` from
   `/aquamind_recovery` to `/aquamind_clean`. If `HARDWARE_ENABLED` is
   supplied in a systemd EnvironmentFile, set it false there too. Do not
   paste secrets into a chat or ticket.

5. Restart once, then confirm the service is healthy:

   ```bash
   sudo systemctl restart aquamind
   sudo systemctl status aquamind --no-pager -l
   curl --fail http://127.0.0.1:8000/db-health
   ```

   The database health response should identify **aquamind_clean**.

6. Rebuild the frontend only if this GitHub pull includes UI changes
   that aren't deployed yet:

   ```bash
   cd ~/Desktop/Aquamind/frontend
   npm ci && npm run build
   sudo cp -a /var/www/aquamind "/var/www/aquamind.backup.$(date +%Y%m%d-%H%M%S)"
   sudo cp -a dist/. /var/www/aquamind/
   sudo nginx -t && sudo systemctl reload nginx
   ```

   Test login, History → All data (clear date filters), Sensors, Dashboard,
   warnings, Settings capture mode, and sign-out. The ESP32 can stay
   disconnected while testing archive views.

## Rollback

If any test fails, restore the **previous** `DATABASE_URL` ending in
`/aquamind_recovery` and set `AQUAMIND_MONITORING_ONLY=false` in the
working configuration, then restart AquaMind. The preserved database
remains available. Do not delete either the recovery or archive databases.

## Deliberately not changed

The profile does **not** delete old sensor records, synthesize readings,
remove ESP32 calibration flags, reset passwords, rewrite history timestamps,
or add source markers. The original archive remains the record of collected
packets. If the physical ESP32 USB port is disconnected, new live readings
will not arrive, but saved history remains searchable.
