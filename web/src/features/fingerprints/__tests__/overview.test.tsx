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
import { expect, it, vi } from 'vitest'

import { Fingerprints } from '..'
import { FingerprintOverview } from '../overview'
import { SampleCard } from '../samples'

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
    probability: 0.9,
    prediction: 'example',
  }
  page(<FingerprintOverview />, 'fingerprint-calendar', {
    choices: [],
    events: [
      entry,
      { ...entry, id: 2, verdict: 'mismatch', prediction: 'other' },
      {
        ...entry,
        channel_id: 2,
        channel: 'Second',
        verdict: 'mismatch',
        probability: 0.89,
      },
    ],
  })
  expect(screen.getAllByRole('columnheader')).toHaveLength(8)
  expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  expect(
    screen.getByRole('button', { name: /Second.*Inconclusive/ })
  ).toBeInTheDocument()
  expect(screen.getByText('2 checks')).toBeInTheDocument()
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
    const run = screen.queryByRole('button', { name: 'Start' })
    if (mode === 'schedule') {
      expect(save).toBeDisabled()
      expect(run).toBeNull()
    } else {
      expect(run).toBeDisabled()
      expect(save).toBeNull()
    }
  }
)
it('selects a single channel and remembers the streaming preference', async () => {
  const choice = {
    model: 'example',
    channel: 'First',
    channel_id: 1,
    endpoint: 'openai',
  }
  page(<Fingerprints mode='manual' />, 'model-fingerprints', {
    runs: [],
    schedule: { hours: 0, targets: [] },
    choices: [choice, { ...choice, channel: 'Second', channel_id: 2 }],
  })
  fireEvent.click(screen.getByRole('checkbox', { name: 'example / Second' }))
  expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
  expect(
    screen.getByRole('checkbox', { name: 'example / First' })
  ).not.toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
  const toggle = await screen.findByRole('switch')
  expect(toggle).toBeChecked()
  fireEvent.click(toggle)
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(
    JSON.parse(localStorage.getItem('fingerprint-probe-options') ?? 'null')
  ).toMatchObject({ stream: false })
  localStorage.removeItem('fingerprint-probe-options')
})
it('clears just the displayed text and allows retrying failed samples', () => {
  const retry = vi.fn()
  render(
    <SampleCard
      sample={{
        status: 'failed',
        prompt: 'Pick numbers',
        expected: 312,
        text: '42 17',
        count: 2,
        first_token_ms: 180,
        speed: 12,
      }}
      index={0}
      busy={false}
      retry={retry}
    />
  )
  const output = screen.getByRole('textbox')
  expect(output).toHaveAttribute('readonly')
  expect(output).toHaveValue('42 17')
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(output).toHaveValue('')
  expect(screen.getByText('2 / 312')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalledOnce()
})
