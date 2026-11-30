# ESP32 calibration configuration versus measurement availability

## Why this change is needed

The AquaMind v1 fields `ph_calibrated` and `tds_calibrated` have always
meant a **usable calibrated value accompanies this packet**. The deployed
backend validates `ph_calibrated == (ph is not null)` and
`tds_calibrated == (tds_ppm is not null)`. Therefore, a transient read
failure previously made the firmware send `*_calibrated=false` even when
its saved calibration coefficients had not been erased.

This is not proof that a physical calibration was lost. Likewise, a
firmware flag cannot establish independent reference-standard verification.
The website now describes unavailable measurements separately from the
firmware's calibration configuration.

## New optional schema-v1 fields

| Field | Meaning |
|---|---|
| `ph_calibration_configured` | Firmware pH calibration is configured independent of read success |
| `tds_calibration_configured` | TDS coefficient loaded from device Preferences, or explicitly recovered fallback |
| `measurement_completed_ms` | ESP32 monotonic `millis()` timestamp when the last full physical sensor cycle ended |
| `measurement_age_ms` | Elapsed ESP32 milliseconds since that cycle, at USB report time |

All fields are optional for **old** packets. No database migration is needed,
because `esp32_telemetry.packet` stores the JSON document. Do **not**
infer `*_calibration_configured=false` from absence of a field in an older
record. Old packets are labeled `Calibration configuration not reported`
when they contain no usable reading and lack the new field.

The old `ph_calibrated` and `tds_calibrated` fields remain unchanged:
true only with an actual good numeric calibrated value, false with null.
This preserves strict old-packet ingestion and prevents inventing measurements.
Backend rejects contradictory combinations such as
`tds_calibration_configured=false` and `tds_calibrated=true`.

An optional raw sensor diagnostic `status=not_sampled` denotes an initial
heartbeat before a measurement cycle has completed. Existing `read_error`
and `not_configured` meanings are unchanged.

## Firmware source

See `firmware/AquaMind_ESP32_Calibration_Availability_Updated.ino`.
It is based on the uploaded physical-tank sketch, preserving:

- ESP32 GPIO35 pH, GPIO34 TDS, both electrode-switching relay inputs
  GPIO27 / GPIO25 (active low; suitable external 12V coil supply)
- pH 4.01/6.86/9.18 calibration points and saved TDS coefficient handling
- 5-second serial reporting independent of the roughly 30-second
  relay-safe physical measurement cycle
- 32-cm maximum operational water depth (100%) and original ultrasonic
  tank geometry

The `tds_calibration_configured` flag may be true even when the ADC
returns a fault. It records a loaded coefficient, **not independently
verified measurement accuracy**. If an NVS entry is absent, the sketch may
recover the previously measured fallback coefficient; verify that against
reference solution if the physical circuit has changed.

## Safe Raspberry Pi / ESP32 rollout

**Do not flash this firmware before the updated backend is deployed.**
The previous backend forbids unknown packet fields and would reject it.

1. Pull the updated GitHub branch after merge. From
   `~/Desktop/Aquamind/backend`, install any required project dependencies
   already used by your deployment, then restart and check `aquamind.service`.
   Do not change the production `DATABASE_URL`, migration history, or
   `AQUAMIND_MONITORING_ONLY` setting for this telemetry fix.
2. Confirm `curl http://127.0.0.1:8000/health` returns OK.
3. Rebuild the frontend with `npm ci && npm run build`, then publish the
   `dist/` files into `/var/www/aquamind/` using your normal safe backup
   procedure.
4. Open the new `.ino` in Arduino IDE, select your real ESP32 DevKit board,
   check OneWire and DallasTemperature dependencies, verify the relay
   module inputs/voltage, then compile and upload.
5. Confirm new USB packets include `ph_calibration_configured`,
   `tds_calibration_configured`, `measurement_completed_ms`, and
   `measurement_age_ms`, and that the backend no longer reports schema
   rejection. Verify unavailable readings do not appear as good values.
6. Verify real pH buffers and the TDS reference solution before interpreting
   readings as accurate. No physical probe or relay behavior can be certified
   by automated tests alone.

The website displays `Calibrated (ESP32)` only for a usable value;
`Calibration configured (ESP32)` for missing values when the firmware
explicitly reports configured calibration; `Calibration configuration not
reported` for legacy records whose configuration cannot be inferred;
and independent verification separately through registered sensor
calibration records.

## Thesis / data integrity notes

- This change does not update, backfill, relabel, or interpolate any existing
  `esp32_telemetry` rows.
- Do not treat 5-second reporting as independent 5-second physical pH/TDS
  measurements: a relay-safe snapshot can be reused across multiple packets.
- `measurement_age_ms` identifies reused physical cycles prospectively; it
  does **not** reconstruct missing age data in old records.
- Existing PostgreSQL historical timestamps may differ from ESP32 uptime
  increments. This rollout does not repair historical timestamps; compare
  original exports and acquisition logs before claiming observation times.
- No server-created verified calibration records are fabricated. A record in
  `sensor_calibrations` must be created from actual reference measurements,
  calibration dates and real reviewer attribution. The registered sensor
  bridge continues to require its separate verification gate.
