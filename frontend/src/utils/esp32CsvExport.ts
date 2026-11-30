import type { Esp32Telemetry, Esp32RawReadings } from '../types/esp32Telemetry'
import type { Esp32HistoryField } from '../services/esp32TelemetryService'

type Field = Exclude<Esp32HistoryField, 'all'>

// The 22 columns and their order follow the operator-supplied
// "back up database" workbook (A:V). No stored values are modified.
const FIELDS: { key: Field; header: string; rawKey: keyof Esp32RawReadings }[] = [
  { key: 'water_temp_c', header: 'Water temperature (C)', rawKey: 'water_temperature' },
  { key: 'air_temp_c', header: 'Air temperature (C)', rawKey: 'air_temperature' },
  { key: 'humidity_pct', header: 'Humidity (%)', rawKey: 'humidity' },
  { key: 'water_level_pct', header: 'Water level (%)', rawKey: 'ultrasonic' },
  { key: 'water_height_cm', header: 'Water height (cm)', rawKey: 'ultrasonic' },
  { key: 'distance_cm', header: 'Ultrasonic distance (cm)', rawKey: 'ultrasonic' },
  { key: 'ph', header: 'pH (device reported)', rawKey: 'ph' },
  { key: 'tds_ppm', header: 'TDS (ppm, device reported)', rawKey: 'tds' },
]

function safeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  // Prevent CSV formula injection from untrusted device strings.
  const guarded = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
  return `"${guarded.replaceAll('"', '""')}"`
}

/** Match the workbook's DATEVALUE/TIMEVALUE formulas based on received_at UTC. */
function utcDateTime(receivedAt: string): [string, string] {
  const date = new Date(receivedAt)
  if (!Number.isFinite(date.getTime())) return ['', '']
  const pad = (value: number) => String(value).padStart(2, '0')
  const hour = date.getUTCHours()
  return [
    `${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}/${date.getUTCFullYear()}`,
    `${hour % 12 || 12}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} ${hour >= 12 ? 'PM' : 'AM'}`,
  ]
}

function measurement(item: Esp32Telemetry, field: typeof FIELDS[number]): [number | null, string] {
  const raw = item.packet.raw_readings?.[field.rawKey]
  if (raw && raw.status !== 'ok') {
    return [null, `Sensor read: ${raw.status.replaceAll('_', ' ')}`]
  }
  const value = item.packet[field.key]
  if (field.key === 'ph' || field.key === 'tds_ppm') {
    const flag = field.key === 'ph' ? item.packet.ph_calibrated : item.packet.tds_calibrated
    if (!flag || value === null || !Number.isFinite(value)) return [null, 'No reading']
    // The workbook calls these "Device reported" instead of implying
    // independent calibration verification.
    return [value, 'Device reported']
  }
  if (value === null || !Number.isFinite(value)) return [null, 'No reading']
  return [value, 'Recorded']
}

/** Export only the 22 reference columns. Import metadata stays in PostgreSQL. */
export function buildEsp32HistoryCsv(items: Esp32Telemetry[], chosenField: Esp32HistoryField): string {
  const fields = chosenField === 'all'
    ? FIELDS
    : FIELDS.filter(field => field.key === chosenField)

  const header = ['DATE', 'TIME', 'Received at (UTC)', 'Device ID', 'Sequence', 'Uptime (ms)',
    ...fields.flatMap(field => [field.header, `${field.header} status`])]
  const rows: (string | number | null)[][] = items.map(item => [
    ...utcDateTime(item.received_at),
    item.received_at,
    item.packet.device_id,
    item.packet.sequence,
    item.packet.uptime_ms,
    ...fields.flatMap(field => measurement(item, field)),
  ])
  return [header, ...rows].map(row => row.map(safeCell).join(',')).join('\r\n') + '\r\n'
}

export function downloadEsp32HistoryCsv(items: Esp32Telemetry[], field: Esp32HistoryField): void {
  const csv = '\uFEFF' + buildEsp32HistoryCsv(items, field)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `aquamind-esp32-${field}-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    URL.revokeObjectURL(url)
  }
}
