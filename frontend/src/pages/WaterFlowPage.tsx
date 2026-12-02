import { Link } from 'react-router-dom'
import { WaterFlowDiagram } from '../components/water-flow/WaterFlowDiagram'

/**
 * Both circulation pumps are powered and managed outside AquaMind.
 * This page contains no actuator commands, implied pump status, or
 * automatic control features.
 */
export function WaterFlowPage() {
  return (
    <section className="section-page">
      <header className="page-heading">
        <p className="eyebrow">Aquaponics plumbing</p>
        <h1>Water flow</h1>
        <p className="page-description">
          Reference the two-pump circulation loop from the fish tank to the
          filter and upper lettuce raft, then through the lower raft back to the tank.
          Both pumps are externally powered; AquaMind does not switch them.
        </p>
      </header>

      <section className="surface-panel" aria-labelledby="water-flow-path">
        <div>
          <p className="eyebrow">Water flow reference</p>
          <h2 id="water-flow-path">Continuous water circulation</h2>
          <WaterFlowDiagram />
          <ol>
            <li><strong>Tilapia fish tank</strong> — starting and returning water source.</li>
            <li><strong>External Pump 1</strong> — pumps water from the fish tank to the filter.</li>
            <li><strong>Filter</strong> — receives water from Pump 1 for filtration.</li>
            <li><strong>External Pump 2</strong> — pumps water from the filter to the upper lettuce raft.</li>
            <li><strong>Upper lettuce raft</strong> — receives water from Pump 2.</li>
            <li><strong>Gravity-fed PVC transfer</strong> — carries overflow to the lower grow raft.</li>
            <li><strong>Lower lettuce raft</strong> — receives water from the upper raft.</li>
            <li><strong>Gravity return</strong> — brings water back to the fish tank to complete the loop.</li>
          </ol>
          <p>
            The filter sits between Pump 1 and Pump 2 in the circulation path.
            Verify filtration media, pump capacity, pipe sizing, overflow capacity,
            and return height against the physical installation.
          </p>
        </div>
      </section>

      <section className="surface-panel" aria-labelledby="water-flow-monitoring">
        <div>
          <p className="eyebrow">Water monitoring</p>
          <h2 id="water-flow-monitoring">What AquaMind measures</h2>
          <p>
            Review temperature, pH, TDS, air conditions, and water-level
            readings on the Sensors page. Only verified calibrated measurements
            should be used for water-quality decisions.
          </p>
          <p>
            Monitoring the water level is not the same as verifying water flow.
            Without a dedicated flow sensor or other independent confirmation,
            AquaMind cannot determine whether either external pump is running.
          </p>
          <Link to="/sensors" className="sensor-detail-link">
            Review sensor readings
          </Link>
        </div>
      </section>

      <section className="surface-panel" aria-labelledby="water-flow-safety">
        <div>
          <p className="eyebrow">Physical safety</p>
          <h2 id="water-flow-safety">What the installation needs</h2>
          <ul>
            <li>Two suitable continuous-duty pumps with safe, protected electrical supplies.</li>
            <li>Proper gravity drain and emergency overflow capacity to prevent flooding.</li>
            <li>Protection against blocked pipes, dry running, and power failure.</li>
            <li>Safe plumbing supports, accessible isolation and maintenance points.</li>
          </ul>
          <p>
            AquaMind does not provide stop, start, refill, or pump overrides
            for either pump in this external loop. Verify protection physically, not through
            a software control or inferred pump state.
          </p>
        </div>
      </section>
    </section>
  )
}
