import type { Esp32SensorPacket } from '../types/esp32Telemetry'

export type WaterQualityField = 'ph' | 'tds_ppm'

/**
 * A legacy *_calibrated flag asserts a usable calibrated *measurement*.
 * It cannot tell us whether coefficients remain configured when the
 * measurement is missing. New firmware reports that separately.
 */
export function waterQualityStatus(packet: Esp32SensorPacket, field: WaterQualityField) {
  const isPh = field === 'ph'
  const configured = isPh ? packet.ph_calibration_configured : packet.tds_calibration_configured
  const readingFlag = isPh ? packet.ph_calibrated : packet.tds_calibrated
  const raw = isPh ? packet.raw_readings?.ph : packet.raw_readings?.tds
  const candidate = packet[field]
  const usable = readingFlag && candidate !== null && Number.isFinite(candidate) &&
    (!raw || raw.status === 'ok')
  const value = usable ? candidate : null

  const calibrationStatus = usable
    ? 'Calibrated (ESP32)'
    : configured === true
      ? 'Calibration configured (ESP32)'
      : configured === false
        ? 'Calibration not configured (ESP32)'
        : 'Calibration configuration not reported'

  const readingStatus = raw && raw.status !== 'ok'
    ? raw.status === 'not_sampled'
      ? 'Not yet measured'
      : `Sensor read: ${raw.status.replaceAll('_', ' ')}`
    : usable ? 'Reading available' : 'Reading unavailable'

  return {
    value,
    readingStatus,
    calibrationStatus,
    detail: usable ? 'Calibrated (ESP32)' : `${readingStatus} · ${calibrationStatus}`,
  }
}
