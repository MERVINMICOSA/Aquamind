import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { HowToUsePage } from './HowToUsePage'

function renderManual() {
  return render(
    <MemoryRouter>
      <HowToUsePage />
    </MemoryRouter>,
  )
}

describe('AquaMind operator manual', () => {
  it('provides the eight chapters and links to the current working pages', () => {
    renderManual()
    expect(screen.getByRole('heading', { name: 'How to Use' })).toBeInTheDocument()

    const manualContents = screen.getByRole('navigation', { name: 'Manual contents' })
    expect(manualContents.querySelectorAll('a')).toHaveLength(8)

    expect(screen.getByRole('heading', { name: 'Getting started' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sensors' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'ESP32 Telemetry' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'History and CSV export' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Water Flow' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Settings and ESP32 saving mode' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Troubleshooting' })).toBeInTheDocument()

    expect(screen.getAllByRole('link', { name: 'History' })[0])
      .toHaveAttribute('href', '/history')
    expect(screen.getAllByRole('link', { name: 'ESP32 Telemetry' }).some(link =>
      link.getAttribute('href') === '/esp32-telemetry')).toBe(true)
    expect(screen.getAllByRole('link', { name: 'Water Flow' }).some(link =>
      link.getAttribute('href') === '/water-flow')).toBe(true)
    expect(screen.getByRole('link', { name: 'Settings' }))
      .toHaveAttribute('href', '/settings')
  })

  it('explains saving, calibration, and does not imply pump controls or real-time flow', async () => {
    renderManual()
    expect(screen.getAllByText(/Calibrated \(ESP32\)/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Switching between Live and Timed changes how often measurements are/))
      .toBeInTheDocument()
    expect(screen.getByText(/original UTC receipt timestamp/)).toBeInTheDocument()
    expect(screen.getByText(/not a live measurement/)).toBeInTheDocument()
    expect(screen.getByText(/fish tank → external Pump 1 → filter → external Pump 2/)).toBeInTheDocument()
    expect(screen.getByText(/Both circulation pumps run on external/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /start pump|stop pump|run pump/i }))
      .not.toBeInTheDocument()

    const question = screen.getByText('ESP32 is disconnected or readings stopped updating')
    await userEvent.setup().click(question)
    expect(question.closest('details')).toHaveAttribute('open')
  })
})
