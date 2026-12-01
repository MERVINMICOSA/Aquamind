import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSensorsOverview } from '../hooks/useSensorsOverview'
import { Esp32TelemetryPage } from './Esp32TelemetryPage'

vi.mock('../hooks/useSensorsOverview', () => ({
  useSensorsOverview: vi.fn(),
}))

vi.mock('../components/dashboard/Esp32TelemetryPanel', () => ({
  Esp32TelemetryPanel: ({ systemId, mode }: { systemId: string; mode?: string }) => (
    <div data-testid="esp32-diagnostics">{systemId} ({mode})</div>
  ),
}))

const systems = [
  { id: 'one', name: 'Fish tank', timezone: 'Asia/Manila', is_active: true,
    description: null, created_at: '', updated_at: '' },
  { id: 'two', name: 'Second system', timezone: 'Asia/Manila', is_active: true,
    description: null, created_at: '', updated_at: '' },
]

beforeEach(() => vi.clearAllMocks())

describe('dedicated ESP32 Telemetry page', () => {
  it('shows the full telemetry panel and a working system selector', () => {
    const selectSystem = vi.fn()
    vi.mocked(useSensorsOverview).mockReturnValue({
      systems, selectedSystem: systems[0] ?? null, selectedSystemId: 'one',
      selectSystem, sensors: [], latestReadings: [],
      systemsStatus: 'ready', sensorsStatus: 'ready', errorMessage: null,
    })
    render(<Esp32TelemetryPage />)

    expect(screen.getByRole('heading', { name: 'ESP32 Telemetry' })).toBeInTheDocument()
    expect(screen.getByTestId('esp32-diagnostics')).toHaveTextContent('one (details)')
    fireEvent.change(screen.getByLabelText('Aquaponics system'), { target: { value: 'two' } })
    expect(selectSystem).toHaveBeenCalledWith('two')
  })

  it('does not display fabricated telemetry when no system exists', () => {
    vi.mocked(useSensorsOverview).mockReturnValue({
      systems: [], selectedSystem: null, selectedSystemId: null,
      selectSystem: vi.fn(), sensors: [], latestReadings: [],
      systemsStatus: 'ready', sensorsStatus: 'idle', errorMessage: null,
    })
    render(<Esp32TelemetryPage />)
    expect(screen.getByRole('heading', { name: 'No aquaponics system configured' })).toBeInTheDocument()
    expect(screen.queryByTestId('esp32-diagnostics')).not.toBeInTheDocument()
  })
})
