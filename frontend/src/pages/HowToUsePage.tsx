import { Link } from 'react-router-dom'
import './HowToUsePage.css'

const chapters = [
  { id: 'getting-started', label: 'Getting started', number: '01' },
  { id: 'dashboard', label: 'Dashboard', number: '02' },
  { id: 'sensors', label: 'Sensors', number: '03' },
  { id: 'esp32-telemetry', label: 'ESP32 Telemetry', number: '04' },
  { id: 'history', label: 'History & CSV export', number: '05' },
  { id: 'water-flow', label: 'Water Flow', number: '06' },
  { id: 'settings', label: 'Settings & saving', number: '07' },
  { id: 'troubleshooting', label: 'Troubleshooting', number: '08' },
] as const

/** Operator-facing, self-contained reference. No network calls or device commands. */
export function HowToUsePage() {
  return (
    <section className="section-page how-to-use-page">
      <header className="page-heading">
        <p className="eyebrow">AquaMind user guide</p>
        <h1>How to Use</h1>
        <p className="page-description">
          Follow these steps to monitor your tilapia and lettuce aquaponics system,
          review historical sensor readings, and use the local AquaMind website.
        </p>
      </header>

      <div className="how-to-use__intro surface-panel">
        <div className="how-to-use__intro-text">
          <p className="eyebrow">Start here</p>
          <h2>Daily monitoring in three steps</h2>
          <ol>
            <li>Open AquaMind on your local network and sign in with your authorized account.</li>
            <li>Check the <Link to="/">Dashboard</Link> and <Link to="/sensors">Sensors</Link> for current readings and warnings.</li>
            <li>Use <Link to="/history">History</Link> to review saved records and export a CSV when needed.</li>
          </ol>
          <p className="how-to-use__important">
            AquaMind monitors water conditions. The circulation pump runs on an external
            power supply and is not started or stopped by this website.
          </p>
        </div>
        <div className="how-to-use__status-key" aria-label="Understanding sensor status">
          <h3>Understanding readings</h3>
          <dl>
            <div>
              <dt>Active</dt>
              <dd>A recent, usable measurement was received.</dd>
            </div>
            <div>
              <dt>No reading</dt>
              <dd>A usable value is not available. Check the device details.</dd>
            </div>
            <div>
              <dt>Calibrated (ESP32)</dt>
              <dd>The device reports calibration; this does not establish independent verification.</dd>
            </div>
          </dl>
        </div>
      </div>

      <nav className="how-to-use__contents surface-panel" aria-label="Manual contents">
        <h2>Contents</h2>
        <div className="how-to-use__contents-grid">
          {chapters.map(chapter => (
            <a key={chapter.id} href={'#' + chapter.id} className="how-to-use__contents-link">
              <span aria-hidden="true">{chapter.number}</span>
              {chapter.label}
            </a>
          ))}
        </div>
      </nav>

      <section id="getting-started" className="surface-panel how-to-use__chapter" aria-labelledby="getting-started-title">
        <p className="eyebrow">01 · Setup</p>
        <h2 id="getting-started-title">Getting started</h2>
        <ol>
          <li>Make sure the Raspberry Pi 5, the connected ESP32 sensor node, and the required sensor power are available.</li>
          <li>Connect your phone or computer to the same local network as the Raspberry Pi.</li>
          <li>Open the AquaMind website using the Raspberry Pi local address and the configured web port (8080 in the current installation).</li>
          <li>On the sign-in page, enter your AquaMind username and website password. These are different from the PostgreSQL database credentials.</li>
          <li>After signing in, use the sidebar to move between pages. Use <strong>Sign out</strong> when finished.</li>
        </ol>
        <p>
          AquaMind is installed locally; internet access is not required for ordinary
          monitoring. The ESP32 sends readings to the Raspberry Pi over a USB data cable.
        </p>
      </section>

      <section id="dashboard" className="surface-panel how-to-use__chapter" aria-labelledby="dashboard-title">
        <p className="eyebrow">02 · Overview</p>
        <h2 id="dashboard-title">Dashboard</h2>
        <ol>
          <li>Open <Link to="/">Dashboard</Link> to see the system summary, sensor values, and warning indicators.</li>
          <li>If more than one aquaponics system is configured, select the correct system from the system selector.</li>
          <li>Check the recorded time and freshness status before interpreting a reading as current.</li>
          <li>Review red or warning-marked values and investigate the sensor; they are advisory limits, not automatic pump actions.</li>
        </ol>
        <p>
          If an installation has no configured system, the Dashboard may offer a
          clearly labeled demo preview. Demo values are examples, not measurements.
        </p>
      </section>

      <section id="sensors" className="surface-panel how-to-use__chapter" aria-labelledby="sensors-title">
        <p className="eyebrow">03 · Live monitoring</p>
        <h2 id="sensors-title">Sensors</h2>
        <ol>
          <li>Open <Link to="/sensors">Sensors</Link> to view water temperature, pH, TDS, air temperature, humidity, water level, water height, and ultrasonic distance.</li>
          <li>Use the status shown beside each measurement to tell whether a recent reading is available.</li>
          <li>If a sensor says <strong>No reading</strong>, <strong>Disconnected</strong>, or <strong>Not calibrated</strong>, inspect its wiring, probe, and the detailed ESP32 diagnostics instead of assuming a valid measurement.</li>
          <li>When pH or TDS is labeled <strong>Calibrated (ESP32)</strong>, this reflects the firmware calibration flag only. Reference-solution checks are still needed for independent verification.</li>
        </ol>
        <p>
          The Sensors page displays the current usable ESP32 data; it does not
          turn old or failed measurements into active readings.
        </p>
      </section>

      <section id="esp32-telemetry" className="surface-panel how-to-use__chapter" aria-labelledby="esp32-telemetry-title">
        <p className="eyebrow">04 · Diagnostics</p>
        <h2 id="esp32-telemetry-title">ESP32 Telemetry</h2>
        <ol>
          <li>Open <Link to="/esp32-telemetry">ESP32 Telemetry</Link> for the ESP32 connection indication, sensor packet details, and recent saved packets.</li>
          <li>Confirm that the device is sending new data before relying on the latest readings.</li>
          <li>Inspect sensor diagnostic statuses, such as timeout, disconnected, or read error, if a measurement is missing.</li>
          <li>Check the Raspberry Pi USB cable and serial connection if no recent packet arrives.</li>
        </ol>
        <p>
          The ESP32 communicates through USB serial, not through its own Wi-Fi
          connection. Recent packet data is not proof of independent probe accuracy.
        </p>
      </section>

      <section id="history" className="surface-panel how-to-use__chapter" aria-labelledby="history-title">
        <p className="eyebrow">05 · Saved data</p>
        <h2 id="history-title">History and CSV export</h2>
        <ol>
          <li>Open <Link to="/history">History</Link>. The default <strong>All data</strong> view shows saved ESP32 packets with sensor columns.</li>
          <li>Select a specific sensor to inspect its historical readings and chart.</li>
          <li>Use the <strong>From date</strong> and <strong>To date</strong> controls, then select <strong>Search readings</strong>. Use <strong>Clear filters</strong> to reset the search.</li>
          <li>Move through the pages of results using the pagination controls. Red cells indicate sensor faults or readings outside the configured advisory ranges.</li>
          <li>Select <strong>Export filtered CSV</strong> to download the matching saved records. Narrow the date range if the export exceeds its limit.</li>
        </ol>
        <p>
          The History date filters and filename dates use Philippine Standard Time
          (Asia/Manila). Exports retain the original UTC receipt timestamp and
          include a separate Philippine display-time column. An imported historical
          schedule is not the same as a newly received live packet.
        </p>
        <p>
          Exporting a CSV reads existing records; it does not create new sensor data
          or change the original measurements.
        </p>
      </section>

      <section id="water-flow" className="surface-panel how-to-use__chapter" aria-labelledby="water-flow-title">
        <p className="eyebrow">06 · Plumbing reference</p>
        <h2 id="water-flow-title">Water Flow</h2>
        <ol>
          <li>Open <Link to="/water-flow">Water Flow</Link> to view the reference diagram and circulation description.</li>
          <li>Follow the path from the fish tank through the externally powered pump, filtration where installed, upper lettuce raft, gravity-fed PVC transfer, lower raft, and gravity return to the fish tank.</li>
          <li>Check actual water movement and overflow protection physically. AquaMind has no dedicated flow sensor to verify pump operation.</li>
        </ol>
        <p>
          This page is a plumbing guide, not a start/stop panel. A flow arrow
          on the diagram is not a live measurement.
        </p>
      </section>

      <section id="settings" className="surface-panel how-to-use__chapter" aria-labelledby="settings-title">
        <p className="eyebrow">07 · Configuration</p>
        <h2 id="settings-title">Settings and ESP32 saving mode</h2>
        <ol>
          <li>Open <Link to="/settings">Settings</Link> and choose the aquaponics system, if necessary.</li>
          <li>In <strong>ESP32 data collection</strong>, choose <strong>Live</strong> to save each distinct valid incoming packet to History, or <strong>Timed</strong> to save a fresh packet at selected intervals.</li>
          <li>If you choose Timed, select a preset or enter a custom interval between 1 and 1,440 minutes.</li>
          <li>Select <strong>Save ESP32 collection settings</strong>. Administrator access is required to change this setting.</li>
          <li>Review the collection status, last received packet, last saved packet, and the next save time when using Timed mode.</li>
        </ol>
        <p>
          Switching between Live and Timed changes how often measurements are
          archived, not how often the ESP32 firmware sends them. Timed mode skips
          intervals when no fresh valid packet is available and does not
          invent missing historical records.
        </p>
        <p>
          Other system key/value entries in Settings are application records.
          They do not automatically change physical wiring, pump behavior, or
          ESP32 firmware calibration.
        </p>
      </section>

      <section id="troubleshooting" className="surface-panel how-to-use__chapter" aria-labelledby="troubleshooting-title">
        <p className="eyebrow">08 · Help</p>
        <h2 id="troubleshooting-title">Troubleshooting</h2>
        <div className="how-to-use__faqs">
          <details>
            <summary>I cannot open the website</summary>
            <p>Check that the Raspberry Pi is powered on, your device is on the same local network, and you are using the correct Raspberry Pi address and website port. Ask the system administrator to check nginx if the problem continues.</p>
          </details>
          <details>
            <summary>My username or password is rejected</summary>
            <p>Use your AquaMind website credentials, not the PostgreSQL database login. Check the username and password carefully. If the account still fails, ask the administrator to check the account and backend authentication service rather than creating a replacement database.</p>
          </details>
          <details>
            <summary>ESP32 is disconnected or readings stopped updating</summary>
            <p>Check the ESP32 power, USB data cable, and its connection to the Raspberry Pi. Use the ESP32 Telemetry page to inspect recent packets and sensor diagnostic statuses. Do not assume old saved values are live.</p>
          </details>
          <details>
            <summary>A sensor says No reading or Not calibrated</summary>
            <p>Inspect the corresponding sensor, connectors, and ESP32 diagnostic status. For pH and TDS, verify calibration with appropriate reference solutions. Do not replace a missing reading with an estimated value.</p>
          </details>
          <details>
            <summary>I cannot see new rows in History</summary>
            <p>Check the selected dates and sensor, then review Settings to see whether Timed mode is enabled. Live readings can continue even while Timed mode saves less frequently. Empty intervals and disconnected periods are not filled with artificial readings.</p>
          </details>
          <details>
            <summary>The water pump appears to have stopped</summary>
            <p>Inspect the external pump, power supply, water supply, plumbing, and safety protections physically and safely. AquaMind does not control the circulation pump or confirm actual water flow.</p>
          </details>
        </div>
      </section>

      <footer className="how-to-use__footer">
        <strong>Important:</strong> AquaMind is a monitoring and record-keeping
        tool. Device-calibrated readings and on-screen warnings do not replace
        hands-on water-quality checks, safe wiring, and physical pump protection.
        <a href="#getting-started">Return to the beginning</a>
      </footer>
    </section>
  )
}
