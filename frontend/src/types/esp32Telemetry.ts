/** Device-reported status, not inferred from a nullable processed measurement. */
export type Esp32RawReadStatus =
  | 'ok'
  | 'not_configured'
  | 'not_sampled'
  | 'disconnected'
  | 'timeout'
  | 'read_error'

export type Esp32RawUnit =
  | 'adc_count'
  | 'microseconds'
  | 'celsius'
  | 'percent'
  | 'sensor_ticks'
  | 'volts'

export interface Esp32RawSensorReading {
  status: Esp32RawReadStatus
  value?: number | null
  unit?: Esp32RawUnit | null
  error_code?: string | null
}

export interface Esp32RawReadings {
  water_temperature?: Esp32RawSensorReading | null
  ph?: Esp32RawSensorReading | null
  tds?: Esp32RawSensorReading | null
  ultrasonic?: Esp32RawSensorReading | null
  air_temperature?: Esp32RawSensorReading | null
  humidity?: Esp32RawSensorReading | null
  reservoir_level?: Esp32RawSensorReading | null
  raft2_level?: Esp32RawSensorReading | null
}

/** One complete packet from ESP32 firmware, schema version 1. */
export interface Esp32SensorPacket {
  type: 'aquamind_sensor'
  schema_version: 1
  device_id: string
  sequence: number
  uptime_ms: number
  water_temp_c: number | null
  ph_voltage_v: number | null
  ph_unverified_estimate: number | null
  ph_calibrated: boolean
  ph: number | null
  /** Firmware calibration state, independent of reading availability. */
  ph_calibration_configured?: boolean | null
  tds_voltage_v: number | null
  tds_unverified_ppm: number | null
  tds_calibrated: boolean
  tds_ppm: number | null
  tds_calibration_configured?: boolean | null
  /** Completed physical cycle and age in ESP32 uptime milliseconds. */
  measurement_completed_ms?: number | null
  measurement_age_ms?: number | null
  distance_cm: number | null
  water_height_cm: number | null
  water_level_pct: number | null
  air_temp_c: number | null
  humidity_pct: number | null
  reservoir_water_present?: boolean | null
  raft2_water_present?: boolean | null
  /** Omitted by older firmware; null/absent never means the sensor failed. */
  raw_readings?: Esp32RawReadings | null
}

export interface Esp32Correction {
  field: 'water_temp_c' | 'ph' | 'tds_ppm' | 'water_level_pct' | 'water_height_cm' | 'distance_cm' | 'air_temp_c' | 'humidity_pct'
  value: number
  reason: string
  original_value: number | null
  corrected_at: string
  editor_id: string
}

/** Import metadata from historical records; distinct from a manual value correction. */
export interface Esp32CsvImportProvenance {
  type: 'csv_import'
  source_file?: string | null
  sensor_statuses?: Record<string, string>
  raw_measurements_unavailable?: boolean | null
  [key: string]: unknown
}

export interface Esp32Telemetry {
  id: string
  system_id: string
  received_at: string
  validation_at?: string | null
  correction_log?: (Esp32Correction | Esp32CsvImportProvenance)[] | null
  packet: Esp32SensorPacket
}
