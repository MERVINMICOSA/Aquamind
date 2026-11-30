import { describe, expect, it } from 'vitest'
import type { Esp32SensorPacket } from '../types/esp32Telemetry'
import { waterQualityStatus } from './esp32Calibration'

const packet: Esp32SensorPacket = {
  type: 'aquamind_sensor', schema_version: 1, device_id: 'esp32-devkit-01',
  sequence: 1, uptime_ms: 10000,
  water_temp_c: 27, ph_voltage_v: null, ph_unverified_estimate: null,
  ph_calibrated: false, ph: null,
  tds_voltage_v: null, tds_unverified_ppm: null,
  tds_calibrated: false, tds_ppm: null,
  distance_cm: null, water_height_cm: null, water_level_pct: null,
  air_temp_c: null, humidity_pct: null,
}

describe('ESP32 calibration and availability states', () => {
  it('does not confuse missing TDS reading with lost configured calibration', () => {
    const status = waterQualityStatus({
      ...packet, tds_calibration_configured: true,
      raw_readings: { tds: { status: 'read_error', error_code: 'tds_not_stable' } },
    }, 'tds_ppm')
    expect(status.value).toBeNull()
    expect(status.calibrationStatus).toBe('Calibration configured (ESP32)')
    expect(status.readingStatus).toBe('Sensor read: read error')
  })

  it('preserves unknown calibration configuration for older null packets', () => {
    const status = waterQualityStatus(packet, 'ph')
    expect(status.value).toBeNull()
    expect(status.calibrationStatus).toBe('Calibration configuration not reported')
    expect(status.readingStatus).toBe('Reading unavailable')
  })

  it('recognizes usable legacy calibrated measurements', () => {
    const status = waterQualityStatus({
      ...packet, ph_calibrated: true, ph: 7.82,
    }, 'ph')
    expect(status.value).toBe(7.82)
    expect(status.detail).toBe('Calibrated (ESP32)')
  })

  it('shows calibration missing when firmware explicitly reports it', () => {
    const status = waterQualityStatus({
      ...packet, tds_calibration_configured: false,
    }, 'tds_ppm')
    expect(status.calibrationStatus).toBe('Calibration not configured (ESP32)')
    expect(status.value).toBeNull()
  })

  it('does not promote a stale numeric value when the raw read failed', () => {
    const status = waterQualityStatus({
      ...packet, tds_calibrated: true, tds_ppm: 300,
      tds_calibration_configured: true,
      raw_readings: { tds: { status: 'read_error' } },
    }, 'tds_ppm')
    expect(status.value).toBeNull()
    expect(status.readingStatus).toContain('read error')
  })

  it('distinguishes a not-yet-sampled startup packet', () => {
    const status = waterQualityStatus({
      ...packet, ph_calibration_configured: true,
      raw_readings: { ph: { status: 'not_sampled', error_code: 'not_yet_measured' } },
    }, 'ph')
    expect(status.readingStatus).toBe('Not yet measured')
    expect(status.calibrationStatus).toBe('Calibration configured (ESP32)')
  })
})
