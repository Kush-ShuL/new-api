/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import type { Report } from '../api'
import { FingerprintResults } from '../results'

const report: Report = {
  channel_id: 1,
  channel: 'East',
  model: 'example',
  endpoint: 'openai',
  decision: 'scored',
  used: 3,
  numbers: 820,
  matches: [
    {
      model: 'candidate',
      display_name: 'Candidate',
      score: 2,
      probability: 0.85,
    },
  ],
}

it('keeps same-name channel results separate and never gives partial samples a probability', async () => {
  const user = userEvent.setup()
  render(
    <FingerprintResults
      bank='2026'
      reports={[
        report,
        {
          ...report,
          channel_id: 2,
          channel: 'West',
          decision: 'partial',
          used: 1,
        },
      ]}
    />
  )
  expect(
    screen.getByRole('img', { name: /Candidate.*85%/ })
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /East/ })).toHaveTextContent(
    'Candidate'
  )
  const west = screen.getByRole('button', { name: /West/ })
  await user.click(west)
  expect(west).toHaveAttribute('aria-pressed', 'true')
  expect(
    screen.queryByRole('img', { name: /Candidate.*85%/ })
  ).not.toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  expect(screen.getByText('Partial ranking')).toBeInTheDocument()
})

it('shows sampling errors without drawing a candidate chart', () => {
  render(
    <FingerprintResults
      bank='2026'
      reports={[
        { ...report, decision: 'failed', matches: null, numbers: 0, used: 0 },
      ]}
    />
  )
  expect(screen.getByText('Sample request failed')).toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})
