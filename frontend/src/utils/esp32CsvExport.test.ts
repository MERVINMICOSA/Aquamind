import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Esp32Telemetry } from '../types/esp32Telemetry'
import { buildEsp32HistoryCsv, downloadEsp32HistoryCsv } from './esp32CsvExport'
import { philippineDateStamp } from './esp32HistoryTime'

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

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ESP32 history CSV export', () => {
  it('formats the filename date using Philippine time, including the UTC day boundary', () => {
    expect(philippineDateStamp(new Date('2026-12-01T15:59:59Z'))).toBe('2026-12-01')
    expect(philippineDateStamp(new Date('2026-12-01T16:00:00Z'))).toBe('2026-12-02')
    expect(philippineDateStamp(new Date('2026-12-02T15:59:59Z'))).toBe('2026-12-02')
  })

  it('downloads with the Philippine date while retaining the original UTC receipt data', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T21:17:00Z'))
    const createObjectURL = vi.fn(() => 'blob:aquamind-test')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })

    downloadEsp32HistoryCsv([item], 'all')

    expect(downloads).toEqual(['aquamind-esp32-all-2026-12-02.csv'])
    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:aquamind-test')
    expect(buildEsp32HistoryCsv([item], 'all')).toContain('"2026-11-22T10:00:00Z"')
  })

  it('exports all measurements, missing calibration, and raw read failures', () => {
    const csv = buildEsp32HistoryCsv([item], 'all')
    expect(csv).toContain('"Water temperature (C)"')
    expect(csv).toContain('"TDS (ppm, device reported) status"')
    expect(csv).toContain('"2026-11-22T10:00:00Z"')
    expect(csv).toContain('"Not calibrated"')
    expect(csv).toContain('"Sensor read: read error"')
    expect(csv).not.toContain('1249')
    expect(csv).not.toContain('17.4')
  })
  it('exports calibrated ESP32 pH/TDS with explicit device calibration status', () => {
    const calibrated = { ...item, packet: {
      ...item.packet, ph_calibrated: true, ph: 7.1,
      tds_calibrated: true, tds_ppm: 225,
    } }
    const csv = buildEsp32HistoryCsv([calibrated], 'all')
    expect(csv).toContain('7.1,"Calibrated (ESP32)"')
    expect(csv).toContain('225,"Calibrated (ESP32)"')
    expect(csv).not.toContain('calibration not independently verified')
  })
  it('preserves CSV import metadata without claiming automatic receipt', () => {
    const csv = buildEsp32HistoryCsv([{ ...item, correction_log: [{
      type: 'csv_import', source_file: 'water_monitoring_postgres(1).csv',
      sensor_statuses: { water_temperature_status: 'Recorded' },
      raw_measurements_unavailable: true,
    }] }], 'all')
    expect(csv).toContain('"Restored CSV history"')
    expect(csv).toContain('water_monitoring_postgres(1).csv')
    expect(csv).not.toContain('"Automatic receipt"')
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
