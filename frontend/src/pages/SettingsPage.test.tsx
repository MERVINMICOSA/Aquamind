import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../hooks/useAuth'
import { listSystems } from '../services/dashboardService'
import { SettingsPage } from './SettingsPage'

vi.mock('../hooks/useAuth', () => ({ useAuth: vi.fn() }))
vi.mock('../services/dashboardService', () => ({ listSystems: vi.fn() }))
vi.mock('../components/settings/Esp32CaptureSettings', () => ({
  Esp32CaptureSettings: ({ systemId, canManage }: { systemId: string; canManage: boolean }) => (
    <div data-testid="esp32-capture-settings">
      ESP32 capture for {systemId} — {canManage ? 'editable' : 'read only'}
    </div>
  ),
}))

const firstSystem = {
  id: 'system-1',
  name: 'Main System',
  description: null,
  timezone: 'Asia/Manila',
  is_active: true,
  created_at: '2026-09-20T00:00:00Z',
  updated_at: '2026-09-20T00:00:00Z',
}

const secondSystem = { ...firstSystem, id: 'system-2', name: 'Second System', is_active: false }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listSystems).mockResolvedValue([firstSystem, secondSystem])
  vi.mocked(useAuth).mockReturnValue({
    status: 'authenticated',
    user: {
      userId: '11111111-1111-1111-1111-111111111111',
      username: 'admin',
      role: 'admin',
      isActive: true,
    },
    isAuthenticated: true,
    login: vi.fn(async () => undefined),
    logout: vi.fn(async () => undefined),
  })
})

describe('SettingsPage — ESP32 data collection only', () => {
  it('keeps the ESP32 collection settings but removes general system configuration', async () => {
    render(<SettingsPage />)

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    expect(await screen.findByTestId('esp32-capture-settings')).toHaveTextContent('system-1 — editable')
    expect(screen.queryByText('System configuration')).not.toBeInTheDocument()
    expect(screen.queryByText('System settings')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add setting' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Edit .*setting/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Delete .*setting/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Setting key')).not.toBeInTheDocument()
    expect(screen.queryByText('Setting value')).not.toBeInTheDocument()
  })

  it('keeps the system selector for ESP32 collection configuration', async () => {
    render(<SettingsPage />)

    const selector = await screen.findByLabelText('Aquaponics system')
    expect(selector).toHaveValue('system-1')

    fireEvent.change(selector, { target: { value: 'system-2' } })
    expect(selector).toHaveValue('system-2')
    expect(screen.getByTestId('esp32-capture-settings')).toHaveTextContent('system-2 — editable')
  })

  it('defaults to the active system even if another is listed first', async () => {
    vi.mocked(listSystems).mockResolvedValue([
      { ...firstSystem, is_active: false },
      { ...secondSystem, is_active: true },
    ])

    render(<SettingsPage />)

    expect(await screen.findByLabelText('Aquaponics system')).toHaveValue('system-2')
    expect(screen.getByTestId('esp32-capture-settings')).toHaveTextContent('system-2 — editable')
  })

  it('does not grant capture-setting controls when no administrator is authenticated', async () => {
    vi.mocked(useAuth).mockReturnValue({
      status: 'unauthenticated',
      user: null,
      isAuthenticated: false,
      login: vi.fn(async () => undefined),
      logout: vi.fn(async () => undefined),
    })

    render(<SettingsPage />)

    expect(await screen.findByTestId('esp32-capture-settings')).toHaveTextContent('system-1 — read only')
  })

  it('shows an error if systems cannot be loaded', async () => {
    vi.mocked(listSystems).mockRejectedValue(new Error('offline'))
    render(<SettingsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load aquaponics systems')
    expect(screen.queryByTestId('esp32-capture-settings')).not.toBeInTheDocument()
  })

  it('shows an empty state if there is no aquaponics system', async () => {
    vi.mocked(listSystems).mockResolvedValue([])
    render(<SettingsPage />)

    await waitFor(() => {
      expect(screen.getByText('No aquaponics system configured')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('esp32-capture-settings')).not.toBeInTheDocument()
  })
})
