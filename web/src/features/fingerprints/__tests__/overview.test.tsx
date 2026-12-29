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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Fingerprints } from '..'
import { FingerprintOverview } from '../overview'

function page(element: React.ReactNode, key: string, data: unknown) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  client.setQueryData([key], data)
  return render(
    <QueryClientProvider client={client}>{element}</QueryClientProvider>
  )
}

it('keeps channel histories separate, flags a single mismatch, and opens the daily record', async () => {
  const entry = {
    id: 1,
    model: 'example',
    channel: 'First',
    channel_id: 1,
    time: Math.floor(Date.now() / 1000),
    verdict: 'match',
    prediction: 'example',
  }
  page(<FingerprintOverview />, 'fingerprint-calendar', {
    choices: [],
    events: [
      entry,
      { ...entry, id: 2, verdict: 'mismatch', prediction: 'other' },
      { ...entry, channel_id: 2, channel: 'Second', verdict: 'unknown' },
    ],
  })
  expect(screen.getAllByRole('columnheader')).toHaveLength(8)
  expect(screen.queryByRole('button', { name: 'Run now' })).toBeNull()
  expect(
    screen.getByRole('button', { name: /Second.*Inconclusive/ })
  ).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /First.*Inconsistent/ }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('other')).toBeInTheDocument()
  expect(within(dialog).getByText('Consistent')).toBeInTheDocument()
})

it.each(['schedule', 'manual'] as const)(
  'only renders controls for %s',
  (mode) => {
    page(<Fingerprints mode={mode} />, 'model-fingerprints', {
      choices: [],
      schedule: { hours: 0, targets: [] },
      runs: [],
    })
    const save = screen.queryByRole('button', { name: 'Save schedule' })
    const run = screen.queryByRole('button', { name: 'Run now' })
    if (mode === 'schedule') {
      expect(save).toBeDisabled()
      expect(run).toBeNull()
    } else {
      expect(run).toBeDisabled()
      expect(save).toBeNull()
    }
  }
)
