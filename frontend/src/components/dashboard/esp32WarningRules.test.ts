import { describe, expect, it } from 'vitest'
import type { Esp32SensorPacket } from '../../types/esp32Telemetry'
import { evaluateEsp32Warnings, isFreshEsp32Packet, readingAlertForPacket, thresholdAlertForValue } from './esp32WarningRules'

const base: Esp32SensorPacket = {
  type: 'aquamind_sensor', schema_version: 1, device_id: 'esp32-devkit-01',
  sequence: 5, uptime_ms: 15023,
  water_temp_c: 27.56, ph_voltage_v: 0.559, ph_unverified_estimate: null,
  ph_calibrated: true, ph: 7.0,
  tds_voltage_v: 2.435, tds_unverified_ppm: null,
  tds_calibrated: true, tds_ppm: 550,
  distance_cm: 12, water_height_cm: 30, water_level_pct: 90,
  air_temp_c: 27.67, humidity_pct: 84.6,
}

describe('ESP32 advisory warning rules', () => {
  it('flags the agreed thresholds', () => {
    const warnings = evaluateEsp32Warnings({ ...base, ph: 7.9, tds_ppm: 1201, water_level_pct: 74.9 })
    expect(warnings.map(warning => warning.id)).toEqual([
      'water-level-low', 'ph-out-of-range', 'tds-high',
    ])
  })
  it('does not treat null or uncalibrated values as valid readings', () => {
    expect(evaluateEsp32Warnings({
      ...base, ph_calibrated: false, ph: 17.45,
      tds_calibrated: false, tds_ppm: 1249, water_level_pct: null,
    })).toEqual([])
  })
  it('reports actual sensor errors and suppresses thresholds from faulty reads', () => {
    const warnings = evaluateEsp32Warnings({
      ...base,
      ph: 9.0,
      water_level_pct: 10,
      raw_readings: {
        ph: { status: 'read_error', error_code: 'bad_ph' },
        ultrasonic: { status: 'timeout' },
      },
    })
    expect(warnings.map(item => item.id)).toEqual(['fault-ph', 'fault-ultrasonic'])
  })
  it('does not trust numeric values when raw status says not configured', () => {
    const warnings = evaluateEsp32Warnings({
      ...base, ph: 9.0, tds_ppm: 1500, water_level_pct: 20,
      raw_readings: {
        ph: { status: 'not_configured' },
        tds: { status: 'not_configured' },
        ultrasonic: { status: 'not_configured' },
      },
    })
    expect(warnings).toEqual([])
  })

  it('does not warn when startup measurements have not yet been sampled', () => {
    const startup = {
      ...base, ph_calibrated: false, ph: null,
      tds_calibrated: false, tds_ppm: null,
      raw_readings: {
        ph: { status: 'not_sampled' as const },
        tds: { status: 'not_sampled' as const },
      },
    }
    expect(evaluateEsp32Warnings(startup)).toEqual([])
    expect(readingAlertForPacket(startup, 'ph')).toBeNull()
  })

  it('shares exact threshold boundaries between live and archived cells', () => {
    expect(readingAlertForPacket({ ...base, water_level_pct: 74.9 }, 'water_level_pct')?.severity).toBe('low')
    expect(readingAlertForPacket({ ...base, water_level_pct: 75 }, 'water_level_pct')).toBeNull()
    expect(readingAlertForPacket({ ...base, ph: 6.4 }, 'ph')?.severity).toBe('low')
    expect(readingAlertForPacket({ ...base, ph: 7.6 }, 'ph')?.severity).toBe('high')
    expect(readingAlertForPacket({ ...base, ph: 6.5 }, 'ph')).toBeNull()
    expect(readingAlertForPacket({ ...base, ph: 7.5 }, 'ph')).toBeNull()
    expect(readingAlertForPacket({ ...base, tds_ppm: 1000 }, 'tds_ppm')).toBeNull()
    expect(readingAlertForPacket({ ...base, tds_ppm: 1001 }, 'tds_ppm')?.severity).toBe('high')
  })
  it('never colors uncalibrated or non-working sensors as high or low', () => {
    expect(readingAlertForPacket({ ...base, ph: 17.5, ph_calibrated: false }, 'ph')).toBeNull()
    expect(readingAlertForPacket({ ...base, tds_ppm: 1500, tds_calibrated: false }, 'tds_ppm')).toBeNull()
    expect(readingAlertForPacket({
      ...base, water_level_pct: 10, raw_readings: { ultrasonic: { status: 'not_configured' } },
    }, 'water_level_pct')).toBeNull()
    expect(readingAlertForPacket({
      ...base, water_level_pct: 10, raw_readings: { ultrasonic: { status: 'timeout' } },
    }, 'water_level_pct')?.severity).toBe('fault')
    expect(thresholdAlertForValue('water_temp_c', 45)).toBeNull()
    expect(thresholdAlertForValue('humidity_pct', 99)).toBeNull()
  })

  it('never uses old or future timestamps for live warnings', () => {
    const now = Date.parse('2026-11-22T10:00:00Z')
    expect(isFreshEsp32Packet('2026-11-22T09:59:30Z', now)).toBe(true)
    expect(isFreshEsp32Packet('2026-11-22T09:58:00Z', now)).toBe(false)
    expect(isFreshEsp32Packet('invalid', now)).toBe(false)
  })
})
