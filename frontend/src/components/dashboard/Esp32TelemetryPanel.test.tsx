import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getLatestEsp32Telemetry, listEsp32Telemetry } from '../../services/esp32TelemetryService'
import { loadSystemSensorOverview } from '../../services/sensorService'
import { Esp32TelemetryPanel } from './Esp32TelemetryPanel'

vi.mock('../../services/esp32TelemetryService', () => ({
  listEsp32Telemetry: vi.fn(),
  getLatestEsp32Telemetry: vi.fn(),
}))
vi.mock('../../services/sensorService', () => ({
  loadSystemSensorOverview: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(getLatestEsp32Telemetry).mockResolvedValue(null)
  vi.mocked(loadSystemSensorOverview).mockResolvedValue({
    sensors: [], latestReadings: [],
  })
})

const packet = {
  type: 'aquamind_sensor' as const,
  schema_version: 1 as const,
  device_id: 'esp32-devkit-01',
  sequence: 5,
  uptime_ms: 15023,
  water_temp_c: 27.56,
  ph_voltage_v: 0.559,
  ph_unverified_estimate: 17.45,
  ph_calibrated: false,
  ph: null,
  tds_voltage_v: 2.435,
  tds_unverified_ppm: 1249,
  tds_calibrated: false,
  tds_ppm: null,
  distance_cm: null,
  water_height_cm: null,
  water_level_pct: null,
  air_temp_c: 27.67,
  humidity_pct: 84.60,
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('ESP32 telemetry dashboard panel', () => {
  it('displays a saved ESP32 record without promoting unverified estimates', async () => {
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-1', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet,
    }])

    render(<Esp32TelemetryPanel systemId="system-1" />)

    expect(await screen.findByText('27.56 °C')).toBeInTheDocument()
    expect(screen.getAllByText('Not calibrated')).toHaveLength(4)
    expect(screen.queryByText(/17\.45 \(not a valid calibrated pH reading\)/)).not.toBeInTheDocument()
    expect(screen.queryByText(/1249 ppm \(not calibrated\)/)).not.toBeInTheDocument()
    expect(screen.getAllByText('No reading').length).toBeGreaterThanOrEqual(3)
    expect(screen.getByRole('columnheader', { name: 'Sequence' })).toBeInTheDocument()
    expect(listEsp32Telemetry).toHaveBeenCalledWith('system-1')
  })

  it('shows ESP32 calibration in saved packet status without claiming separate verification', async () => {
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'calibrated-packet', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: { ...packet, ph_calibrated: true, ph: 7.1,
        tds_calibrated: true, tds_ppm: 225 },
    }])
    render(<Esp32TelemetryPanel systemId="system-1" />)
    expect((await screen.findAllByText('Calibrated (ESP32)'))).toHaveLength(2)
  })

  it('shows the latest USB reading even when no historical packet is saved', async () => {
    vi.mocked(listEsp32Telemetry).mockResolvedValue([])
    vi.mocked(getLatestEsp32Telemetry).mockResolvedValue({
      id: 'live-1', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z', packet,
    })
    render(<Esp32TelemetryPanel systemId="system-1" />)
    expect(await screen.findByText('27.56 °C')).toBeInTheDocument()
    expect(screen.queryByText('No ESP32 packets received')).not.toBeInTheDocument()
    expect(getLatestEsp32Telemetry).toHaveBeenCalledWith('system-1')
  })

  it('does not expose raw values or faults in the simplified device diagnostics panel', async () => {
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-raw', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: {
        ...packet,
        raw_readings: {
          ph: { status: 'ok', value: 0, unit: 'adc_count' },
          tds: { status: 'ok', value: 2145, unit: 'adc_count' },
          ultrasonic: { status: 'timeout', value: null, unit: 'microseconds', error_code: 'echo_timeout' },
          water_temperature: { status: 'disconnected', error_code: 'ds18b20_disconnected' },
        },
      },
    }])

    render(<Esp32TelemetryPanel systemId="system-1" />)
    expect(await screen.findByText('ESP32 sensor readings')).toBeInTheDocument()
    expect(screen.queryByText('Raw USB readings and sensor status')).not.toBeInTheDocument()
    // The historical packet table still includes archived raw counts.
    expect(screen.getAllByText('0 ADC counts').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('2145 ADC counts').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('echo_timeout')).not.toBeInTheDocument()
    expect(screen.queryByText('ds18b20_disconnected')).not.toBeInTheDocument()
  })

  it('hides the obsolete water probes even when old packets contain them', async () => {
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-water', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: {
        ...packet,
        reservoir_water_present: null,
        raft2_water_present: null,
        raw_readings: {
          reservoir_level: { status: 'ok', value: 0, unit: 'adc_count' },
          raft2_level: { status: 'ok', value: 1800, unit: 'adc_count' },
        },
      },
    }])
    render(<Esp32TelemetryPanel systemId="system-1" />)
    expect(await screen.findByText('ESP32 sensor readings')).toBeInTheDocument()
    expect(screen.queryByText('Raw USB readings and sensor status')).not.toBeInTheDocument()
    expect(screen.queryByText('Reservoir water')).not.toBeInTheDocument()
    expect(screen.queryByText('Second raft water')).not.toBeInTheDocument()
    expect(screen.queryByText('Reservoir presence probe')).not.toBeInTheDocument()
    expect(screen.queryByText('Second raft presence probe')).not.toBeInTheDocument()
  })

  it('renders sample USB and water-probe diagnostics without polling the API', async () => {
    const samplePacket = {
      ...packet,
      device_id: 'demo-esp32-not-connected',
      reservoir_water_present: null,
      raft2_water_present: null,
      raw_readings: {
        reservoir_level: { status: 'ok' as const, value: 1820, unit: 'adc_count' as const },
        raft2_level: { status: 'ok' as const, value: 1900, unit: 'adc_count' as const },
      },
    }
    render(<Esp32TelemetryPanel
      systemId="demo"
      demoPackets={[{
        id: 'demo-row',
        system_id: 'demo',
        received_at: '2026-11-03T00:00:00Z',
        packet: samplePacket,
      }]}
    />)

    expect(screen.getAllByText('demo-esp32-not-connected').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('1820 ADC counts')).not.toBeInTheDocument()
    expect(screen.queryByText('1900 ADC counts')).not.toBeInTheDocument()
    expect(listEsp32Telemetry).not.toHaveBeenCalled()
  })

  it.each([
    ['Connected', '2026-11-03T00:00:58Z'],
    ['No recent data', '2026-11-03T00:00:30Z'],
    ['Disconnected', '2026-11-03T00:00:00Z'],
  ])('shows %s based on the newest saved packet timestamp', async (label, received_at) => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:01:00Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-status', system_id: 'system-1', received_at, packet,
    }])
    render(<Esp32TelemetryPanel systemId="system-1" />)
    expect(await screen.findByText(`ESP32: ${label}`)).toBeInTheDocument()
  })

  it('marks fresh high and low values directly on live sensor cards', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:00:05Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([])
    vi.mocked(getLatestEsp32Telemetry).mockResolvedValue({
      id: 'live-warning', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: {
        ...packet, ph_calibrated: true, ph: 7.9,
        tds_calibrated: true, tds_ppm: 1201,
        water_level_pct: 74,
      },
    })
    render(<Esp32TelemetryPanel systemId="system-1" />)
    expect(await screen.findByText('74.00%')).toBeInTheDocument()
    expect(screen.getByText('74.00%').closest('article')).toHaveAttribute('data-alert', 'low')
    expect(screen.getByText('7.90').closest('article')).toHaveAttribute('data-alert', 'high')
    expect(screen.getByText('1201 ppm').closest('article')).toHaveAttribute('data-alert', 'high')
    expect(screen.getByText('27.56 °C').closest('article')).not.toHaveAttribute('data-alert')
    expect(screen.getByRole('region', { name: 'ESP32 monitoring warnings' })).toBeInTheDocument()
  })

  it('keeps old measurements neutral even if they were once outside ranges', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:04:00Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'old-reading', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: { ...packet, water_level_pct: 11 },
    }])
    render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('11.0 %')).toBeInTheDocument()
    expect(screen.getByText('11.0 %').closest('article')).not.toHaveAttribute('data-alert')
  })

  it('colors fresh low water levels inside the simplified dashboard', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:00:05Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'fresh-low', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: { ...packet, water_level_pct: 70 },
    }])
    render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('70.0 %')).toBeInTheDocument()
    expect(screen.getByText('70.0 %').closest('article')).toHaveAttribute('data-alert', 'low')
    expect(screen.getByText('27.56 °C').closest('article')).not.toHaveAttribute('data-alert')
  })

  it('shows no records when the database contains no packets', async () => {
    vi.mocked(listEsp32Telemetry).mockResolvedValue([])
    render(<Esp32TelemetryPanel systemId="system-1" />)
    expect(await screen.findByText(/No ESP32 packets received/)).toBeInTheDocument()
  })
  it('shows active current sensor values without exposing IDs or diagnostics', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:00:05Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-current', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z', packet,
    }])

    render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('27.56 °C')).toBeInTheDocument()
    expect(screen.getByText('Receiving recent measurements')).toBeInTheDocument()
    expect(screen.getAllByText('Active').length).toBe(3)
    expect(screen.queryByText('esp32-devkit-01')).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Sequence' }))
      .not.toBeInTheDocument()
    expect(screen.queryByText('Raw USB readings and sensor status'))
      .not.toBeInTheDocument()
    expect(screen.queryByText('Not calibrated')).not.toBeInTheDocument()
  })

  it('shows pH and TDS along with all six other AquaMind measurements', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:00:05Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-all-sensors', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: {
        ...packet, ph_calibrated: true, ph: 7.21,
        tds_calibrated: true, tds_ppm: 235,
        distance_cm: 12.3, water_height_cm: 29.7,
        water_level_pct: 92.8,
      },
    }])

    const { container } = render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('7.21 pH')).toBeInTheDocument()
    expect(screen.getByText('235 ppm')).toBeInTheDocument()
    expect(screen.getByText('12.30 cm')).toBeInTheDocument()
    expect(screen.getByText('29.70 cm')).toBeInTheDocument()
    expect(screen.getByText('92.8 %')).toBeInTheDocument()
    expect(screen.getByText('27.56 °C')).toBeInTheDocument()
    expect(screen.getByText('27.67 °C')).toBeInTheDocument()
    expect(screen.getByText('84.6 %')).toBeInTheDocument()
    expect(container.querySelectorAll('.esp32-telemetry__metric')).toHaveLength(8)
    expect(screen.getAllByText('Active')).toHaveLength(8)
  })

  it('keeps missing pH/TDS and derived ultrasonic measurements visible without claiming calibration', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:00:05Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-missing-sensors', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: {
        ...packet,
        raw_readings: {
          tds: { status: 'read_error' as const, error_code: 'adc_unavailable' },
        },
      },
    }])
    const { container } = render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('Water temperature')).toBeInTheDocument()
    expect(container.querySelectorAll('.esp32-telemetry__metric')).toHaveLength(8)

    const phCard = screen.getByText('pH').closest('article')
    const tdsCard = screen.getByText('TDS').closest('article')
    expect(phCard).toHaveTextContent('No reading')
    expect(phCard).toHaveTextContent('Unavailable')
    expect(tdsCard).toHaveTextContent('No reading')
    expect(tdsCard).toHaveTextContent('Read failure')
    expect(screen.getByText('Water height').closest('article')).toHaveTextContent('No reading')
    expect(screen.getByText('Water level').closest('article')).toHaveTextContent('No reading')
    expect(screen.queryByText('17.45 pH')).not.toBeInTheDocument()
    expect(screen.queryByText('1249 ppm')).not.toBeInTheDocument()
    expect(screen.getAllByText('Active')).toHaveLength(3)
  })

  it('shows all expected sensors even when no packet or registered reading exists', async () => {
    vi.mocked(listEsp32Telemetry).mockResolvedValue([])
    const { container } = render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('No saved sensor values yet. Check that the selected system is receiving ESP32 packets or registered sensor readings.')).toBeInTheDocument()
    expect(container.querySelectorAll('.esp32-telemetry__metric')).toHaveLength(8)
    expect(screen.getAllByText('No reading')).toHaveLength(8)
    expect(screen.queryByText('Active')).not.toBeInTheDocument()
  })

  it('does not show old packet readings as active', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:02:00Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-stale', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z', packet,
    }])
    render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('27.56 °C')).toBeInTheDocument()
    expect(screen.getByText('No current measurements')).toBeInTheDocument()
    expect(screen.getAllByText('Last saved')).toHaveLength(3)
    expect(screen.queryByText('Active')).not.toBeInTheDocument()
  })

  it('hides a measurement if raw diagnostics reported a failed read', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:00:05Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([{
      id: 'row-fault', system_id: 'system-1',
      received_at: '2026-11-03T00:00:00Z',
      packet: {
        ...packet,
        raw_readings: {
          water_temperature: {
            status: 'disconnected' as const,
            value: null,
            error_code: 'sensor_missing',
          },
        },
      },
    }])
    render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('Receiving recent measurements')).toBeInTheDocument()
    expect(screen.queryByText('27.56 °C')).not.toBeInTheDocument()
  })


  it('displays saved registered readings when there are no ESP32 archive packets', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:00:05Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([])
    vi.mocked(loadSystemSensorOverview).mockResolvedValue({
      sensors: [{
        id: 'secret-sensor-uuid', system_id: 'system-1',
        name: 'Tank water temperature', sensor_type: 'water_temperature',
        measurement_type: 'temperature', location_type: 'tank', location_id: null,
        unit: '°C', hardware_identifier: null, is_simulated: false,
        is_enabled: true, sampling_interval_seconds: 30,
        calibration_status: 'pending',
        created_at: '2026-11-03T00:00:00Z',
        updated_at: '2026-11-03T00:00:00Z',
      }],
      latestReadings: [{
        id: 'reading-secret', sensor_id: 'secret-sensor-uuid',
        recorded_at: '2026-11-03T00:00:00Z',
        value_numeric: 25.4, unit: '°C', quality_status: 'good',
        source: 'hardware', sequence_number: 2,
        created_at: '2026-11-03T00:00:00Z',
      }],
    })
    render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('25.40 °C')).toBeInTheDocument()
    expect(screen.getByText('Water temperature')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.queryByText('secret-sensor-uuid')).not.toBeInTheDocument()
  })

  it('keeps unverified pH/TDS out of registered current readings', async () => {
    vi.mocked(listEsp32Telemetry).mockResolvedValue([])
    vi.mocked(loadSystemSensorOverview).mockResolvedValue({
      sensors: [{
        id: 'ph-sensor', system_id: 'system-1', name: 'Uncalibrated probe',
        sensor_type: 'ph', measurement_type: 'ph', location_type: 'tank',
        location_id: null, unit: 'pH', hardware_identifier: null,
        is_simulated: false, is_enabled: true, sampling_interval_seconds: 30,
        calibration_status: 'pending', created_at: '2026-11-03T00:00:00Z',
        updated_at: '2026-11-03T00:00:00Z',
      }],
      latestReadings: [{
        id: 'old-ph', sensor_id: 'ph-sensor',
        recorded_at: '2026-11-03T00:00:00Z', value_numeric: 17.45,
        unit: 'pH', quality_status: 'good', source: 'hardware',
        sequence_number: 1, created_at: '2026-11-03T00:00:00Z',
      }],
    })
    render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText(/No saved sensor values yet/)).toBeInTheDocument()
    expect(screen.queryByText('17.45')).not.toBeInTheDocument()
  })

  it('marks older registered readings as last saved, not live', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T00:10:00Z'))
    vi.mocked(listEsp32Telemetry).mockResolvedValue([])
    vi.mocked(loadSystemSensorOverview).mockResolvedValue({
      sensors: [{
        id: 'temp', system_id: 'system-1', name: 'Water temperature',
        sensor_type: 'water_temperature', measurement_type: 'temperature',
        location_type: 'tank', location_id: null, unit: '°C',
        hardware_identifier: null, is_simulated: false, is_enabled: true,
        sampling_interval_seconds: 10, calibration_status: 'pending',
        created_at: '2026-11-03T00:00:00Z',
        updated_at: '2026-11-03T00:00:00Z',
      }],
      latestReadings: [{
        id: 'saved-temp', sensor_id: 'temp',
        recorded_at: '2026-11-03T00:00:00Z', value_numeric: 25.4,
        unit: '°C', quality_status: 'good', source: 'hardware',
        sequence_number: 1, created_at: '2026-11-03T00:00:00Z',
      }],
    })
    render(<Esp32TelemetryPanel systemId="system-1" mode="simple" />)
    expect(await screen.findByText('25.40 °C')).toBeInTheDocument()
    expect(screen.getByText('Last saved')).toBeInTheDocument()
    expect(screen.queryByText('Active')).not.toBeInTheDocument()
  })

})
