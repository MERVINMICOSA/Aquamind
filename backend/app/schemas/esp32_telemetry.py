from __future__ import annotations

from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Esp32RawSensorReading(BaseModel):
    """Device-reported read outcome and sensor-native value, not a calibration."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    status: Literal["ok", "not_configured", "not_sampled", "disconnected", "timeout", "read_error"]
    value: float | None = None
    unit: Literal[
        "adc_count", "microseconds", "celsius", "percent", "sensor_ticks", "volts"
    ] | None = None
    error_code: str | None = Field(
        default=None, min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$"
    )

    @model_validator(mode="after")
    def raw_read_consistency(self) -> Self:
        if self.status == "ok" and self.value is None:
            raise ValueError("status=ok requires a real device-reported raw value")
        if self.status != "ok" and self.value is not None:
            raise ValueError("failed/unconfigured sensor reads cannot have a raw value")
        if self.value is not None and self.unit is None:
            raise ValueError("a raw value requires its unit")
        if self.value is not None and self.unit == "adc_count":
            if not self.value.is_integer() or not 0 <= self.value <= 65535:
                raise ValueError("raw ADC counts must be an integer between 0 and 65535")
        if self.value is not None and self.unit == "microseconds" and self.value < 0:
            raise ValueError("raw ultrasonic echo duration cannot be negative")
        return self


class Esp32RawReadings(BaseModel):
    """Optional per-sensor diagnostics; absent entries mean *not reported*."""

    model_config = ConfigDict(extra="forbid")

    water_temperature: Esp32RawSensorReading | None = None
    ph: Esp32RawSensorReading | None = None
    tds: Esp32RawSensorReading | None = None
    ultrasonic: Esp32RawSensorReading | None = None
    air_temperature: Esp32RawSensorReading | None = None
    humidity: Esp32RawSensorReading | None = None
    # Resistive probes report ADC counts; read status != verified wet/dry.
    reservoir_level: Esp32RawSensorReading | None = None
    raft2_level: Esp32RawSensorReading | None = None


class Esp32SensorPacket(BaseModel):
    """Firmware schema v1. Unverified estimates must never become calibrated values."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    type: Literal["aquamind_sensor"]
    schema_version: Literal[1]
    device_id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$")
    sequence: int = Field(ge=0, le=2147483647)
    uptime_ms: int = Field(ge=0, le=9223372036854775807)

    water_temp_c: float | None = Field(default=None, ge=-10, le=90)
    ph_voltage_v: float | None = Field(default=None, ge=0, le=5)
    ph_unverified_estimate: float | None = Field(default=None, ge=-1000, le=1000)
    # Legacy flag: usable *calibrated reading present*, not proof that
    # calibration coefficients were erased when a read was unavailable.
    ph_calibrated: bool
    ph: float | None = Field(default=None, ge=0, le=14)
    # Explicit firmware configuration, independent of current read success.
    # None for archived packets that predate this optional v1 extension.
    ph_calibration_configured: bool | None = None

    tds_voltage_v: float | None = Field(default=None, ge=0, le=5)
    tds_unverified_ppm: float | None = Field(default=None, ge=0, le=100000)
    tds_calibrated: bool
    tds_ppm: float | None = Field(default=None, ge=0, le=100000)
    tds_calibration_configured: bool | None = None

    # One physical sensor cycle may be included in multiple 5-second USB
    # reports. This is ESP32 monotonic uptime, not an absolute timestamp.
    measurement_completed_ms: int | None = Field(default=None, ge=0, le=4294967295)
    measurement_age_ms: int | None = Field(default=None, ge=0, le=4294967295)

    distance_cm: float | None = Field(default=None, ge=0, le=100000)
    water_height_cm: float | None = Field(default=None, ge=0, le=100000)
    water_level_pct: float | None = Field(default=None, ge=0, le=100)
    air_temp_c: float | None = Field(default=None, ge=-50, le=90)
    humidity_pct: float | None = Field(default=None, ge=0, le=100)

    # Optional wet/dry flags; null until actual thresholds are calibrated.
    reservoir_water_present: bool | None = None
    raft2_water_present: bool | None = None

    # Optional v1 extension: firmware must report these, never inferred from null.
    raw_readings: Esp32RawReadings | None = None

    @model_validator(mode="after")
    def calibration_consistency(self) -> Self:
        if self.ph_calibrated != (self.ph is not None):
            raise ValueError("ph requires ph_calibrated=true; uncalibrated ph must be null")
        if self.tds_calibrated != (self.tds_ppm is not None):
            raise ValueError("tds_ppm requires tds_calibrated=true; unavailable tds_ppm must be null")
        if self.ph_calibration_configured is False and self.ph_calibrated:
            raise ValueError("calibrated pH reading requires configured pH calibration")
        if self.tds_calibration_configured is False and self.tds_calibrated:
            raise ValueError("calibrated TDS reading requires configured TDS calibration")
        if (self.measurement_completed_ms is None) != (self.measurement_age_ms is None):
            raise ValueError("measurement_completed_ms and measurement_age_ms must be reported together")
        return self


CorrectionField = Literal["water_temp_c", "ph", "tds_ppm", "water_level_pct",
                          "water_height_cm", "distance_cm", "air_temp_c", "humidity_pct"]
CORRECTION_RANGES = {
    "water_temp_c": (-10, 90), "ph": (0, 14), "tds_ppm": (0, 100000),
    "water_level_pct": (0, 100), "water_height_cm": (0, 100000),
    "distance_cm": (0, 100000), "air_temp_c": (-50, 90), "humidity_pct": (0, 100),
}


class Esp32CorrectionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    field: CorrectionField
    value: float
    reason: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def check_value(self) -> Self:
        low, high = CORRECTION_RANGES[self.field]
        if not low <= self.value <= high:
            raise ValueError("Correction is outside the supported sensor range")
        self.reason = self.reason.strip()
        if len(self.reason) < 3:
            raise ValueError("A correction reason is required")
        return self


class Esp32CorrectionEntry(Esp32CorrectionRequest):
    original_value: float | None
    corrected_at: datetime
    editor_id: UUID


class Esp32CsvImportProvenance(BaseModel):
    """Preserved CSV import metadata; not a manual sensor-value correction.

    Historical importers wrote provenance into correction_log. Keep the
    archive unchanged and support these older entries in read-only responses.
    """

    model_config = ConfigDict(extra="allow")

    type: Literal["csv_import"]
    source_file: str | None = None
    sensor_statuses: dict[str, str] = Field(default_factory=dict)
    raw_measurements_unavailable: bool | None = None


class Esp32TelemetryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    system_id: UUID
    received_at: datetime
    packet: Esp32SensorPacket
    validation_at: datetime | None = None
    correction_log: list[Esp32CorrectionEntry | Esp32CsvImportProvenance] | None = None


class Esp32TelemetrySearchResponse(BaseModel):
    """Server-paginated history search; count is over the full matching range."""

    items: list[Esp32TelemetryResponse]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)


class Esp32CaptureUpdate(BaseModel):
    mode: Literal["live", "timed"]
    interval_minutes: int = Field(default=5, ge=1, le=1440)


class Esp32CaptureResponse(BaseModel):
    system_id: UUID
    device_id: str | None = None
    mode: Literal["live", "timed"] = "live"
    interval_minutes: int = Field(default=5, ge=1, le=1440)
    latest_received_at: datetime | None = None
    last_saved_at: datetime | None = None
    last_saved_scheduled_at: datetime | None = None
    next_save_at: datetime | None = None
