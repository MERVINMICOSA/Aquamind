import {
  render,
  screen,
  fireEvent,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  useDashboardOverview,
} from '../hooks/useDashboardOverview'

import {
  useDashboardSensorTrend,
} from '../hooks/useDashboardSensorTrend'
import { useHistoryWarningSummary } from '../hooks/useHistoryWarningSummary'


import {
  DashboardPage,
} from './DashboardPage'
import { mergeDashboardEsp32Archive } from '../utils/esp32DashboardReadings'
import type { Esp32Telemetry } from '../types/esp32Telemetry'


// Keep the separately tested ESP32 polling widget out of dashboard unit tests.
vi.mock('../components/dashboard/Esp32TelemetryPanel', () => ({
  Esp32TelemetryPanel: () => null,
}))


vi.mock(
  '../hooks/useDashboardOverview',
  () => ({
    useDashboardOverview:
      vi.fn(),
  }),
)

vi.mock('../hooks/useHistoryWarningSummary', () => ({
  useHistoryWarningSummary: vi.fn(),
}))


vi.mock(
  '../hooks/useDashboardSensorTrend',
  () => ({
    useDashboardSensorTrend:
      vi.fn(),
  }),
)




const SYSTEM = {
  id: 'system-1',
  name: 'Main System',
  description: null,
  timezone: 'UTC',
  is_active: true,
  created_at:
    '2026-09-06T00:00:00Z',
  updated_at:
    '2026-09-06T00:00:00Z',
}


const WATER_TEMPERATURE_SENSOR = {
  id: 'sensor-1',
  system_id: 'system-1',
  name: 'Water Temperature',

  sensor_type:
    'water_temperature',

  measurement_type:
    'temperature',

  location_type:
    'tank',

  location_id:
    null,

  unit:
    'C',

  hardware_identifier:
    null,

  is_simulated:
    false,

  is_enabled:
    true,

  sampling_interval_seconds:
    30,

  calibration_status:
    'pending',

  created_at:
    '2026-09-06T00:00:00Z',

  updated_at:
    '2026-09-06T00:00:00Z',
}


describe(
  'AquaMind dashboard',
  () => {
    beforeEach(() => {
      vi.clearAllMocks()
      vi.mocked(useHistoryWarningSummary).mockReturnValue({
        status: 'ready',
        summary: {
          total_packets: 10,
          warning_packets: 3,
          threshold_packets: 2,
          fault_packets: 1,
        },
      })

      vi.mocked(
        useDashboardSensorTrend,
      ).mockReturnValue({
        readings: [],
        status: 'ready',
        errorMessage: null,
      })

    })


    it(
      'shows an honest empty state when no aquaponics systems exist',
      () => {
        vi.mocked(
          useDashboardOverview,
        ).mockReturnValue({
          systems: [],

          selectedSystem:
            null,

          selectedSystemId:
            null,

          sensors: [],
          actuators: [],
          alerts: [],
          latestReadings: [],

          systemsStatus:
            'ready',

          overviewStatus:
            'idle',

          errorMessage:
            null,

          selectSystem:
            vi.fn(),
        })

        render(<MemoryRouter><DashboardPage /></MemoryRouter>)

        expect(
          screen.getByRole(
            'heading',
            {
              name:
                'No aquaponics system configured',
            },
          ),
        ).toBeInTheDocument()
      },
    )


    it(
      'previews the live dashboard layout with labeled browser-only sample data',
      () => {
        vi.mocked(useDashboardOverview).mockReturnValue({
          systems: [], selectedSystem: null, selectedSystemId: null,
          sensors: [], actuators: [], alerts: [], latestReadings: [],
          systemsStatus: 'ready', overviewStatus: 'idle',
          errorMessage: null, selectSystem: vi.fn(),
        })

        render(<MemoryRouter><DashboardPage /></MemoryRouter>)

        expect(screen.getByText('No aquaponics system configured')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {
          name: 'Preview dashboard with sample data',
        }))

        expect(screen.getByText('DEMO PREVIEW — sample data only')).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'Latest sensor readings' })).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'Sensor trends' })).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'Continuous water flow' })).toBeInTheDocument()
        expect(screen.getByText('6 of 6 reporting')).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'Fish tank pH' })).toBeInTheDocument()
        expect(screen.getByText('7.1')).toBeInTheDocument()
        expect(vi.mocked(useDashboardSensorTrend)).toHaveBeenLastCalledWith(null)
        expect(screen.getByRole('link', { name: 'View the water flow guide' })).toHaveAttribute('href', '/water-flow')

        fireEvent.click(screen.getByRole('button', { name: 'Exit demo preview' }))
        expect(screen.getByText('No aquaponics system configured')).toBeInTheDocument()
        expect(screen.queryByText('DEMO PREVIEW — sample data only')).not.toBeInTheDocument()
      },
    )


    it(
      'renders real resource counts for the selected system',
      () => {
        vi.mocked(
          useDashboardOverview,
        ).mockReturnValue({
          systems: [
            SYSTEM,
          ],

          selectedSystem:
            SYSTEM,

          selectedSystemId:
            'system-1',

          sensors: [
            WATER_TEMPERATURE_SENSOR,
          ],

          actuators: [],

          alerts: [],

          latestReadings: [],

          systemsStatus:
            'ready',

          overviewStatus:
            'ready',

          errorMessage:
            null,

          selectSystem:
            vi.fn(),
        })

        render(<MemoryRouter><DashboardPage /></MemoryRouter>)

        expect(
          screen.getByText(
            'Main System',
            {
              selector: 'strong',
            },
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            'Sensors',
            {
              selector: 'dt',
            },
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            'History warnings',
            {
              selector: 'dt',
            },
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            'of 1 enabled',
          ),
        ).toBeInTheDocument()


        expect(
          screen.getByText(
            'of 10 saved packets',
          ),
        ).toBeInTheDocument()
      },
    )


    it(
      'shows no reading yet for a configured sensor without telemetry',
      () => {
        vi.mocked(
          useDashboardOverview,
        ).mockReturnValue({
          systems: [
            SYSTEM,
          ],

          selectedSystem:
            SYSTEM,

          selectedSystemId:
            'system-1',

          sensors: [
            WATER_TEMPERATURE_SENSOR,
          ],

          actuators: [],
          alerts: [],
          latestReadings: [],

          systemsStatus:
            'ready',

          overviewStatus:
            'ready',

          errorMessage:
            null,

          selectSystem:
            vi.fn(),
        })

        render(<MemoryRouter><DashboardPage /></MemoryRouter>)

        expect(
          screen.getByText(
            'No reading yet',
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            'Waiting for the first persisted sensor reading.',
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            '0 of 1 reporting',
          ),
        ).toBeInTheDocument()
      },
    )


    it(
      'renders the real latest reading for a configured sensor',
      () => {
        vi.mocked(
          useDashboardOverview,
        ).mockReturnValue({
          systems: [
            SYSTEM,
          ],

          selectedSystem:
            SYSTEM,

          selectedSystemId:
            'system-1',

          sensors: [
            {
              ...WATER_TEMPERATURE_SENSOR,

              calibration_status:
                'verified',
            },
          ],

          actuators: [],
          alerts: [],

          latestReadings: [
            {
              id:
                'reading-1',

              sensor_id:
                'sensor-1',

              recorded_at:
                '2026-09-06T06:00:00Z',

              value_numeric:
                26.4,

              unit:
                'C',

              quality_status:
                'good',

              source:
                'hardware',

              sequence_number:
                1,

              created_at:
                '2026-09-06T06:00:01Z',
            },
          ],

          systemsStatus:
            'ready',

          overviewStatus:
            'ready',

          errorMessage:
            null,

          selectSystem:
            vi.fn(),
        })

        render(<MemoryRouter><DashboardPage /></MemoryRouter>)

        expect(
          screen.getByRole(
            'heading',
            {
              name: 'Water Temperature',
            },
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            '26.4',
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            '1 of 1 reporting',
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            'good',
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByText(
            'hardware',
          ),
        ).toBeInTheDocument()


        expect(
          screen.getByRole(
            'heading',
            {
              name: 'Sensor trends',
            },
          ),
        ).toBeInTheDocument()

        expect(
          screen.getByLabelText(
            'Trend sensor',
          ),
        ).toHaveValue(
          'sensor-1',
        )

        expect(
          screen.getByText(
            'Not enough readings for a trend',
          ),
        ).toBeInTheDocument()
      },
    )

    it('does not confuse a failed history count with zero warnings', () => {
      vi.mocked(useHistoryWarningSummary).mockReturnValue({
        status: 'error',
        summary: null,
      })
      vi.mocked(useDashboardOverview).mockReturnValue({
        systems: [SYSTEM], selectedSystem: SYSTEM, selectedSystemId: 'system-1',
        sensors: [WATER_TEMPERATURE_SENSOR],
        actuators: [], alerts: [], latestReadings: [],
        systemsStatus: 'ready', overviewStatus: 'ready',
        errorMessage: null, selectSystem: vi.fn(),
      })
      render(<MemoryRouter><DashboardPage /></MemoryRouter>)
      expect(screen.getByText('Unable to check saved history')).toBeInTheDocument()
      expect(screen.getByText('History warnings')).toBeInTheDocument()
      expect(screen.queryByText('of 10 saved packets')).not.toBeInTheDocument()
    })

    it('does not embed the detailed ESP32 telemetry panel on the main dashboard', () => {
      vi.mocked(useDashboardOverview).mockReturnValue({
        systems: [SYSTEM], selectedSystem: SYSTEM, selectedSystemId: 'system-1',
        sensors: [WATER_TEMPERATURE_SENSOR], actuators: [], alerts: [], latestReadings: [],
        systemsStatus: 'ready', overviewStatus: 'ready',
        errorMessage: null, selectSystem: vi.fn(),
      })
      render(<MemoryRouter><DashboardPage /></MemoryRouter>)
      expect(screen.queryByRole('region', { name: 'ESP32 device telemetry' })).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Latest sensor readings' })).toBeInTheDocument()
    })

    it('populates main dashboard cards from archived ESP32 database packets', () => {
      const archived: Esp32Telemetry = {
        id: 'saved-esp32-packet',
        system_id: 'system-1',
        received_at: '2026-09-06T07:59:55Z',
        packet: {
          type: 'aquamind_sensor',
          schema_version: 1,
          device_id: 'esp32-devkit-01',
          sequence: 9,
          uptime_ms: 25000,
          water_temp_c: 27.56,
          ph_voltage_v: 0.5,
          ph_unverified_estimate: 17.45,
          ph_calibrated: false,
          ph: null,
          tds_voltage_v: 2,
          tds_unverified_ppm: 1249,
          tds_calibrated: false,
          tds_ppm: null,
          distance_cm: null,
          water_height_cm: null,
          water_level_pct: null,
          air_temp_c: 27.67,
          humidity_pct: 84.6,
        },
      }
      const derived = mergeDashboardEsp32Archive({
        sensors: [],
        actuators: [],
        alerts: [],
        latestReadings: [],
      }, [archived], 'system-1')

      vi.mocked(useDashboardOverview).mockReturnValue({
        systems: [SYSTEM], selectedSystem: SYSTEM,
        selectedSystemId: 'system-1',
        ...derived,
        systemsStatus: 'ready', overviewStatus: 'ready',
        errorMessage: null, selectSystem: vi.fn(),
      })

      render(<MemoryRouter><DashboardPage /></MemoryRouter>)

      expect(screen.getByText('3 of 8 reporting')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Water temperature' })).toBeInTheDocument()
      expect(screen.getByText('27.56')).toBeInTheDocument()
      expect(screen.getByText('27.67')).toBeInTheDocument()
      expect(screen.getByText('84.6')).toBeInTheDocument()
      expect(screen.getAllByText('ESP32 USB archive')).toHaveLength(3)
      expect(screen.getByText(/Some measurements come directly/)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'pH' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'TDS' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Water height' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Ultrasonic distance' })).toBeInTheDocument()
      expect(screen.getAllByText('No reading yet').length).toBeGreaterThanOrEqual(5)
      expect(screen.queryByText('ESP32 sensor readings')).not.toBeInTheDocument()
    })

  },
)