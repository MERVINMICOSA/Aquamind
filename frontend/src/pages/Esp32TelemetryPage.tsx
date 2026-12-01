import { useSensorsOverview } from '../hooks/useSensorsOverview'
import { Esp32TelemetryPanel } from '../components/dashboard/Esp32TelemetryPanel'

/** The detailed USB diagnostics are intentionally kept off the main dashboard. */
export function Esp32TelemetryPage() {
  const overview = useSensorsOverview()

  return (
    <section className="section-page">
      <header className="sensors-page-heading">
        <div>
          <p className="eyebrow">Device diagnostics</p>
          <h1>ESP32 Telemetry</h1>
          <p className="page-description">
            Inspect live USB packets, raw sensor diagnostics, connection status,
            and recent saved telemetry. The main Dashboard shows sensor summaries.
          </p>
        </div>
        {overview.systems.length > 0 && (
          <div className="system-selector">
            <label htmlFor="esp32-system">Aquaponics system</label>
            <select
              id="esp32-system"
              value={overview.selectedSystemId ?? ''}
              onChange={(event) => overview.selectSystem(event.target.value)}
            >
              {overview.systems.map(system => (
                <option key={system.id} value={system.id}>{system.name}</option>
              ))}
            </select>
          </div>
        )}
      </header>
      {overview.systemsStatus === 'loading' && <p role="status">Loading aquaponics systems...</p>}
      {overview.systemsStatus === 'error' && (
        <div role="alert" className="status-message status-message--error">
          {overview.errorMessage ?? 'Unable to load aquaponics systems.'}
        </div>
      )}
      {overview.systemsStatus === 'ready' && overview.systems.length === 0 && (
        <div className="empty-state">
          <h2>No aquaponics system configured</h2>
          <p>Create an AquaMind system before viewing ESP32 telemetry.</p>
        </div>
      )}
      {overview.selectedSystem !== null && (
        <Esp32TelemetryPanel
          key={overview.selectedSystem.id}
          systemId={overview.selectedSystem.id}
          mode="details"
        />
      )}
    </section>
  )
}
