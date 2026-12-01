import { useEffect, useState } from 'react'
import {
  getEsp32HistoryWarningSummary,
  type Esp32HistoryWarningSummary,
} from '../services/esp32TelemetryService'

type SummaryState = {
  systemId: string
  status: 'ready' | 'error'
  summary: Esp32HistoryWarningSummary | null
}

/**
 * Read-only historical warning count. Separately refreshed once a minute
 * rather than scanning the full saved archive on every 10-second sensor poll.
 * Keep failures and system changes distinct from a genuine zero count.
 */
export function useHistoryWarningSummary(systemId: string | null) {
  const [state, setState] = useState<SummaryState | null>(null)

  useEffect(() => {
    if (!systemId) return

    const requestedSystem = systemId
    let active = true
    let busy = false

    async function refresh() {
      if (busy) return
      busy = true
      try {
        const summary = await getEsp32HistoryWarningSummary(requestedSystem)
        if (active) setState({ systemId: requestedSystem, status: 'ready', summary })
      } catch {
        if (active) setState({ systemId: requestedSystem, status: 'error', summary: null })
      } finally {
        busy = false
      }
    }

    void refresh()
    const interval = window.setInterval(() => { void refresh() }, 60_000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [systemId])

  if (systemId === null) return { status: 'idle' as const, summary: null }
  if (state?.systemId !== systemId) {
    return { status: 'loading' as const, summary: null }
  }
  return { status: state.status, summary: state.summary }
}
