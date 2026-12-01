import type { Esp32Telemetry } from '../types/esp32Telemetry'

export function historyTime(item: Esp32Telemetry): string {
  return item.validation_at ?? item.received_at
}

export function formatPhilippineTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString(undefined, { timeZone: 'Asia/Manila' })
}

export function philippineDayStart(day: string): string | undefined {
  if (!day) return undefined
  const date = new Date(`${day}T00:00:00+08:00`)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

export function philippineDayEnd(day: string): string | undefined {
  const start = philippineDayStart(day)
  return start ? new Date(Date.parse(start) + 86400000).toISOString() : undefined
}

/** YYYY-MM-DD in Philippine Standard Time, independent of the browser's timezone. */
export function philippineDateStamp(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type: 'year' | 'month' | 'day') =>
    parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

export function philippineIso(value: string): string {
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return ''
  return new Date(ms + 8 * 3600000).toISOString().replace(/Z$/, '+08:00')
}
