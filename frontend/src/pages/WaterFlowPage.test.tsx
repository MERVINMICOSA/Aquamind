import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { WaterFlowPage } from './WaterFlowPage'

describe('External continuous water flow guide', () => {
  it('describes gravity return and independent circulation without controls', () => {
    render(
      <MemoryRouter>
        <WaterFlowPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Water flow' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Continuous water circulation' })).toBeInTheDocument()
    const diagram = screen.getByRole('img', { name: 'Aquaponics water circulation diagram' })
    expect(diagram).toHaveAccessibleDescription(/does not report live water flow or pump status/i)
    expect(screen.getByText(/One external pump · Two lettuce rafts · No reservoir/))
      .toBeInTheDocument()
    expect(screen.getByText('UPPER LETTUCE RAFT')).toBeInTheDocument()
    expect(screen.getByText('LOWER LETTUCE RAFT')).toBeInTheDocument()
    expect(screen.getByText('TILAPIA FISH TANK')).toBeInTheDocument()
    expect(screen.getByText('FILTRATION')).toBeInTheDocument()
    expect(screen.getByText(/Gravity-fed transfer / return/)).toBeInTheDocument()
    expect(screen.getByText(/External circulation pump/)).toBeInTheDocument()
    expect(screen.getByText(/Gravity return/)).toBeInTheDocument()
    expect(screen.getByText(/not the same as verifying water flow/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review sensor readings' }))
      .toHaveAttribute('href', '/sensors')
    expect(screen.queryByRole('button', { name: /start|stop|turn on|turn off/i }))
      .not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /feeding/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /fish feeding/i })).not.toBeInTheDocument()
  })
})
