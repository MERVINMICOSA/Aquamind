import { describe, expect, it } from 'vitest'
import type { Esp32Telemetry } from '../types/esp32Telemetry'
import { buildEsp32HistoryCsv } from './esp32CsvExport'

const item: Esp32Telemetry = {
  id: 'packet-one', system_id: 'system-1', received_at: '2026-11-22T10:00:00Z',
  packet: {
    type: 'aquamind_sensor', schema_version: 1, device_id: 'esp32-devkit-01',
    sequence: 12, uptime_ms: 30000,
    water_temp_c: 27.1, ph_voltage_v: .5, ph_unverified_estimate: 17.4,
    ph_calibrated: false, ph: null,
    tds_voltage_v: 2.4, tds_unverified_ppm: 1249,
    tds_calibrated: false, tds_ppm: null,
    distance_cm: null, water_height_cm: null, water_level_pct: null,
    air_temp_c: 29, humidity_pct: 65,
    raw_readings: { ultrasonic: { status: 'read_error', error_code: 'no_echo' } },
  },
}

describe('ESP32 history CSV export', () => {
  it('matches the supplied back up database workbook A:V header order', () => {
    const header = buildEsp32HistoryCsv([item], 'all').split('\r\n')[0]
    const expected = [
      'DATE', 'TIME', 'Received at (UTC)', 'Device ID', 'Sequence', 'Uptime (ms)',
      'Water temperature (C)', 'Water temperature (C) status',
      'Air temperature (C)', 'Air temperature (C) status',
      'Humidity (%)', 'Humidity (%) status',
      'Water level (%)', 'Water level (%) status',
      'Water height (cm)', 'Water height (cm) status',
      'Ultrasonic distance (cm)', 'Ultrasonic distance (cm) status',
      'pH (device reported)', 'pH (device reported) status',
      'TDS (ppm, device reported)', 'TDS (ppm, device reported) status',
    ]
    expect(expected).toHaveLength(22)
    expect(header).toBe(expected.map(value => `"${value}"`).join(','))
    expect(header).not.toContain('Manual correction log')
    expect(header).not.toContain('Data source')
    expect(header).not.toContain('Display time (PHT)')
  })
  it('derives DATE and TIME from received_at in UTC, not PHT', () => {
    const test = { ...item, received_at: '2026-11-25T23:59:59.000000Z' }
    expect(buildEsp32HistoryCsv([test], 'all')).toContain(
      '"11/25/2026","11:59:59 PM","2026-11-25T23:59:59.000000Z"',
    )
  })
  it('exports all measurements, missing readings, and raw read failures', () => {
    const csv = buildEsp32HistoryCsv([item], 'all')
    expect(csv).toContain('"Water temperature (C)"')
    expect(csv).toContain('"TDS (ppm, device reported) status"')
    expect(csv).toContain('"11/22/2026","10:00:00 AM","2026-11-22T10:00:00Z"')
    expect(csv).toContain('"No reading"')
    expect(csv).toContain('"Sensor read: read error"')
    expect(csv).not.toContain('1249')
    expect(csv).not.toContain('17.4')
  })
  it('exports calibrated ESP32 pH and TDS with calibrated status', () => {
    const calibrated = { ...item, packet: {
      ...item.packet, ph_calibrated: true, ph: 7.82,
      tds_calibrated: true, tds_ppm: 210,
    } }
    const csv = buildEsp32HistoryCsv([calibrated], 'all')
    expect(csv).toContain('7.82,"Device reported"')
    expect(csv).toContain('210,"Device reported"')
    expect(csv).not.toContain('calibration not independently verified')
  })
  it('exports missing TDS readings as unavailable with configured calibration intact', () => {
    const updated = { ...item, packet: {
      ...item.packet, tds_calibration_configured: true,
      raw_readings: { tds: { status: 'read_error' as const, error_code: 'tds_not_stable' } },
    } }
    const csv = buildEsp32HistoryCsv([updated], 'tds_ppm')
    expect(csv).toContain('Sensor read: read error')
    expect(csv).not.toContain('Not calibrated')
  })
  it('exports only the chosen measurement for an individual sensor filter', () => {
    const csv = buildEsp32HistoryCsv([item], 'humidity_pct')
    expect(csv).toContain('"Humidity (%)"')
    expect(csv).not.toContain('"Water temperature (C)"')
    expect(csv).toContain(',65,"Recorded"')
  })
  it('escapes commas, quotes and potentially dangerous spreadsheet values', () => {
    const csv = buildEsp32HistoryCsv([
      { ...item, packet: { ...item.packet, device_id: '=HYPERLINK("example","test"),extra' } },
    ], 'all')
    expect(csv).toContain('"\'=HYPERLINK(""example"",""test""),extra"')
  })
})
