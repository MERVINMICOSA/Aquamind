import { useEffect, useState } from 'react'

import { Esp32CaptureSettings } from '../components/settings/Esp32CaptureSettings'
import { useAuth } from '../hooks/useAuth'
import { listSystems } from '../services/dashboardService'
import type { AquaponicsSystem } from '../types/dashboard'

/**
 * Settings only configures ESP32 history collection.
 * The retired general key/value editor is intentionally not loaded or shown.
 */
export function SettingsPage() {
  const auth = useAuth()
  const [systems, setSystems] = useState<AquaponicsSystem[]>([])
  const [selectedSystemId, setSelectedSystemId] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let active = true

    void listSystems().then(result => {
      if (!active) return
      const ordered = [...result].sort((left, right) => left.name.localeCompare(right.name))
      setSystems(ordered)
      setSelectedSystemId((ordered.find(system => system.is_active) ?? ordered[0])?.id ?? null)
      setStatus('ready')
    }).catch(() => {
      if (!active) return
      setSystems([])
      setSelectedSystemId(null)
      setStatus('error')
    })

    return () => { active = false }
  }, [])

  return (
    <section className="section-page settings-page">
      <div className="page-heading-row">
        <div>
          <p className="eyebrow">Data collection</p>
          <h1>Settings</h1>
          <p className="page-description">
            Choose how often valid ESP32 packets are saved to Sensor History.
            This does not change ESP32 reporting frequency or control the external water pump.
          </p>
        </div>

        {systems.length > 0 && (
          <label className="select-field" htmlFor="settings-system">
            <span>Aquaponics system</span>
            <select
              id="settings-system"
              value={selectedSystemId ?? ''}
              onChange={event => setSelectedSystemId(event.target.value)}
            >
              {systems.map(system => (
                <option key={system.id} value={system.id}>{system.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {status === 'loading' && <p className="status-message" role="status">
        Loading aquaponics systems...
      </p>}

      {status === 'error' && <p className="status-message status-message--error" role="alert">
        Unable to load aquaponics systems. Check your connection and reload the page.
      </p>}

      {status === 'ready' && systems.length === 0 && (
        <div className="empty-state">No aquaponics system configured</div>
      )}

      {status === 'ready' && selectedSystemId !== null && (
        <Esp32CaptureSettings
          key={selectedSystemId}
          systemId={selectedSystemId}
          canManage={auth.user?.role === 'admin'}
        />
      )}
    </section>
  )
}
