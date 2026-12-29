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

import { api } from '@/lib/api'

import { Fingerprints } from '..'
import { FingerprintOverview } from '../overview'
import { SampleCard, Samples } from '../samples'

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

it('keeps a resumed batch open and shows results only after the batch finishes', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  const targets = [
    { model: 'first', channel_id: 1 },
    { model: 'second', channel_id: 2 },
  ]
  const reports = targets.map((target) => ({
    ...target,
    channel: 'East',
    endpoint: 'openai',
    decision: 'partial',
    used: 1,
    numbers: 302,
    matches: [
      {
        model: 'example',
        display_name: 'Example',
        score: 1,
        probability: null,
      },
    ],
  }))
  const run = {
    task_id: 'resumed',
    payload: { targets, hours: 0 },
    status: 'running',
    state: { reports: reports.slice(0, 1), bank: '', completed: 3 },
  }
  const key = ['model-fingerprints']
  const get = vi.spyOn(api, 'get').mockResolvedValue({ status: 204 })
  try {
    client.setQueryData(key, { runs: [run] })
    render(
      <QueryClientProvider client={client}>
        <Fingerprints mode='manual' />
      </QueryClientProvider>
    )
    expect(screen.getAllByRole('textbox')).toHaveLength(3)
    expect(screen.queryByText('Partial ranking')).toBeNull()
    client.setQueryData(key, {
      runs: [
        {
          ...run,
          status: 'succeeded',
          result: { reports, bank: '', completed: 6 },
        },
      ],
    })
    expect(await screen.findByText('Partial ranking')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(
      screen.getByRole('button', { name: /second.*East/ })
    ).toBeInTheDocument()
  } finally {
    get.mockRestore()
  }
})

it('renders all three slots before the start request returns', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockImplementation(() => new Promise(() => {}))
  try {
    page(<Fingerprints mode='manual' />, 'model-fingerprints', {
      runs: [],
      schedule: { hours: 0, targets: [] },
      choices: [
        {
          model: 'example',
          channel: 'First',
          channel_id: 1,
          endpoint: 'openai',
        },
      ],
    })
    fireEvent.click(screen.getByRole('checkbox', { name: 'example / First' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(await screen.findAllByRole('textbox')).toHaveLength(3)
    expect(post).toHaveBeenCalledOnce()
  } finally {
    post.mockRestore()
  }
})

it('replaces samples with results, restoring successful outputs only during retry', async () => {
  const target = { model: 'example', channel_id: 1 }
  const run = {
    task_id: 'first',
    payload: { targets: [target], hours: 0 },
    status: 'failed',
    state: null,
    result: null,
    error: '',
  }
  const report = {
    ...target,
    channel: 'First',
    endpoint: 'openai',
    decision: 'partial',
    used: 2,
    numbers: 600,
    matches: [
      {
        model: 'example',
        display_name: 'Example',
        score: 1,
        probability: null,
      },
    ],
  }
  const samples = ['12', 'failed', '35'].map((text) => ({
    text,
    prompt: 'Pick numbers',
    expected: 300,
    status: text === 'failed' ? 'failed' : 'complete',
    count: 1,
    first_token_ms: 1,
    speed: 2,
  }))
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    status: 200,
    data: { frames: [{ ...target, samples }], version: 3, done: true },
  })
  const retry = vi.fn()
  try {
    const { rerender } = render(
      <Samples
        choices={[]}
        busy={false}
        run={{ ...run, result: { reports: [report], bank: '', completed: 3 } }}
        retry={retry}
      />
    )
    expect(screen.getByText('Partial ranking')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Retry 2' }))
    expect(retry).toHaveBeenCalledWith(
      expect.objectContaining(target),
      1,
      'first'
    )
    const pending = {
      ...run,
      status: 'pending',
      task_id: '',
      payload: { ...run.payload, retry: { task_id: 'first', index: 1 } },
    }
    rerender(<Samples choices={[]} busy run={pending} retry={retry} />)
    const fields = screen.getAllByRole('textbox')
    expect(fields).toHaveLength(3)
    expect(screen.queryByText('Partial ranking')).toBeNull()
    expect(fields[0]).toHaveValue('12')
    expect(fields[1]).toHaveValue('')
    expect(fields[2]).toHaveValue('35')
    get.mockResolvedValue({
      status: 200,
      data: {
        frames: [
          {
            ...target,
            samples: samples.map((s) =>
              s.status === 'failed'
                ? { ...s, status: 'complete', text: '24' }
                : s
            ),
          },
        ],
        version: 1,
        done: true,
      },
    })
    rerender(
      <Samples
        choices={[]}
        busy={false}
        run={{
          ...pending,
          task_id: 'next',
          status: 'succeeded',
          result: {
            reports: [
              {
                ...report,
                decision: 'scored',
                used: 3,
                numbers: 900,
                matches: [{ ...report.matches[0], probability: 0.98 }],
              },
            ],
            bank: '',
            completed: 3,
          },
        }}
        retry={retry}
      />
    )
    expect(
      await screen.findByRole('img', { name: /Example.*98%/ })
    ).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByText('Pick numbers')).toBeNull()
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull()
  } finally {
    get.mockRestore()
  }
})
it('allows a second failed slot to retry while another is streaming', async () => {
  const target = { model: 'example', channel_id: 2 }
  const run = {
    task_id: 'batch',
    payload: { targets: [target], hours: 0 },
    status: 'failed',
    state: null,
    result: null,
    error: '',
  }
  const samples = ['failed', 'failed', 'complete'].map((status) => ({
    text: '42',
    prompt: 'Pick numbers',
    expected: 300,
    status,
    count: 1,
    first_token_ms: 1,
    speed: 2,
  }))
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    status: 200,
    data: { frames: [{ ...target, samples }], version: 3, done: true },
  })
  const retry = vi.fn()
  try {
    const { rerender } = render(
      <Samples choices={[]} busy={false} run={run} retry={retry} />
    )
    const buttons = await screen.findAllByRole('button', { name: /Retry [12]/ })
    fireEvent.click(buttons[0])
    rerender(
      <Samples
        choices={[]}
        busy={false}
        run={{
          ...run,
          task_id: '',
          status: 'pending',
          payload: { ...run.payload, retry: { task_id: 'batch', index: 0 } },
        }}
        retry={retry}
      />
    )
    const second = screen.getByRole('button', { name: 'Retry' })
    expect(second).toBeEnabled()
    fireEvent.click(second)
    expect(retry).toHaveBeenLastCalledWith(
      expect.objectContaining(target),
      1,
      'batch'
    )
  } finally {
    get.mockRestore()
  }
})
