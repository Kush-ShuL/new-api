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
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { getUserGroups, getUserModels } from '../../api'
import type { PlaygroundTaskMode } from '../../types'
import { PlaygroundTask } from '../playground-task'

vi.mock('../../api', () => ({ getUserGroups: vi.fn(), getUserModels: vi.fn() }))

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.mocked(getUserGroups).mockResolvedValue([
    { value: 'default', label: 'default', ratio: 1 },
  ])
  vi.mocked(getUserModels).mockResolvedValue([
    { value: 'gpt-chat', label: 'gpt-chat', endpoints: ['openai'] },
    {
      value: 'image-model',
      label: 'image-model',
      endpoints: ['image-generation'],
    },
  ])
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderTask(
  mode: PlaygroundTaskMode = 'image',
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
) {
  return render(
    <QueryClientProvider client={client}>
      <PlaygroundTask mode={mode} />
    </QueryClientProvider>
  )
}

it('shows only image generators and uses the custom icon in the trigger and options', async () => {
  const store = useSystemConfigStore.getState()
  useSystemConfigStore.setState({
    config: {
      ...store.config,
      modelCustomizations: {
        'image-model': { display_name: 'Studio', icon: '/image-model.png' },
      },
    },
  })
  try {
    renderTask()
    const trigger = await screen.findByRole('button', {
      name: /Select Model, Studio/,
    })
    expect(trigger.querySelector('img')).toHaveAttribute(
      'src',
      '/image-model.png'
    )
    await userEvent.click(trigger)
    const option = await screen.findByRole('option', { name: /Studio/ })
    expect(option.querySelector('img')).toHaveAttribute(
      'src',
      '/image-model.png'
    )
    expect(
      screen.queryByRole('option', { name: /gpt-chat/ })
    ).not.toBeInTheDocument()
  } finally {
    useSystemConfigStore.setState(store)
  }
})

it('clears the selection and disables generation when a group has no image model', async () => {
  vi.mocked(getUserGroups).mockResolvedValue([
    { value: 'default', label: 'default', ratio: 1 },
    { value: 'text', label: 'text', ratio: 1 },
  ])
  vi.mocked(getUserModels).mockImplementation(async (group) =>
    group === 'text'
      ? [
          {
            value: 'vision',
            label: 'vision',
            endpoints: ['openai'],
            inputModalities: ['text', 'image'],
          },
        ]
      : [{ value: 'art', label: 'art', endpoints: ['image-generation'] }]
  )
  renderTask()
  const user = userEvent.setup()
  await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'A lake')
  await user.click(
    await screen.findByRole('button', { name: /Select Model, art/ })
  )
  await user.click(await screen.findByRole('button', { name: 'text' }))
  expect(await screen.findByText('No model found.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled()
  expect(
    screen.queryByRole('option', { name: /vision|art/ })
  ).not.toBeInTheDocument()
})

it('sends the configured prompt and size to generations and shows the image in the output pane', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: { data: [{ url: 'https://example.com/result.png' }] },
  })
  renderTask()
  const user = userEvent.setup()
  const form = screen.getByRole('form', { name: 'Image generation' })
  const output = screen.getByRole('region', { name: 'Output Images' })
  const size = within(form).getByRole('combobox', { name: 'Image size' })
  await user.type(
    within(form).getByRole('textbox', { name: 'Prompt' }),
    'A lake'
  )
  await user.click(size)
  await user.click(await screen.findByRole('option', { name: 'Custom' }))

  const customSize = within(form).getByRole('textbox', { name: 'Image size' })
  await user.type(customSize, '2048')
  expect(within(form).getByRole('button', { name: 'Generate' })).toBeDisabled()
  await user.type(customSize, ' × 1024')
  await user.click(within(form).getByRole('button', { name: 'Generate' }))

  expect(
    await within(output).findByRole('img', { name: 'Generated image' })
  ).toHaveAttribute('src', 'https://example.com/result.png')
  expect(post).toHaveBeenCalledWith(
    '/pg/images/generations',
    {
      model: 'image-model',
      prompt: 'A lake',
      size: '2048x1024',
      stream: false,
    },
    expect.objectContaining({
      headers: { 'New-Api-Playground-Group': 'default' },
    })
  )
})

it('submits the selected input as a file to image edits', async () => {
  vi.mocked(getUserModels).mockResolvedValue([
    {
      label: 'text-to-image',
      value: 'text-to-image',
      endpoints: ['image-generation'],
      inputModalities: ['text'],
    },
    {
      label: 'image-model',
      value: 'image-model',
      endpoints: ['image-generation'],
      inputModalities: ['text', 'image'],
    },
  ])
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { data: [{ b64_json: 'cG5n' }] } })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:playground-image')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  renderTask()
  const user = userEvent.setup()
  const form = screen.getByRole('form', { name: 'Image generation' })
  const file = new File(['image'], 'input.png', { type: 'image/png' })
  const fileInput = form.querySelector<HTMLInputElement>('input[type=file]')
  if (!fileInput) throw new Error('Image file input unavailable')
  await user.upload(fileInput, file)
  await user.type(
    within(form).getByRole('textbox', { name: 'Prompt' }),
    'Edit the lake'
  )
  await user.click(within(form).getByRole('button', { name: 'Generate' }))

  expect(
    await screen.findByRole('img', { name: 'Generated image' })
  ).toHaveAttribute('src', 'data:image/png;base64,cG5n')
  expect(post).toHaveBeenCalledWith(
    '/pg/images/edits',
    expect.any(FormData),
    expect.anything()
  )
  const body = post.mock.calls[0]?.[1] as FormData
  expect(body.get('image')).toEqual(file)
  expect(body.get('model')).toBe('image-model')
  expect(body.get('prompt')).toBe('Edit the lake')
})

it('appends batches of input images, removes one and sends the rest in order in one edit', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { data: [] } })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:reference')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  renderTask()
  const user = userEvent.setup()
  const input = screen.getByLabelText('Upload file', { selector: 'input' })
  const files = ['sky.png', 'lake.png', 'trees.png'].map(
    (name) => new File([name], name, { type: 'image/png' })
  )
  await user.upload(input, files.slice(0, 2))
  await user.upload(input, files[2])
  await user.click(screen.getByRole('button', { name: 'Remove lake.png' }))
  expect(screen.queryByText('lake.png')).not.toBeInTheDocument()
  await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'Combine')
  await user.click(screen.getByRole('button', { name: 'Generate' }))
  expect(post).toHaveBeenCalledTimes(1)
  const [path, body] = post.mock.calls[0]
  expect(path).toBe('/pg/images/edits')
  expect((body as FormData).getAll('image[]')).toEqual([files[0], files[2]])
})

it('keeps the edit running after leaving, then restores its images and prompt on return', async () => {
  let finish!: () => void
  const reply = new Promise<void>((resolve) => {
    finish = resolve
  })
  const post = vi.spyOn(api, 'post').mockImplementation(async () => {
    await reply
    return { data: { data: [{ url: '/blue-hour.png' }] } }
  })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:reference')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const client = new QueryClient()
  const first = renderTask('image', client)
  const user = userEvent.setup()
  await user.upload(
    screen.getByLabelText('Upload file', { selector: 'input' }),
    [
      new File(['lake'], 'lake.png', { type: 'image/png' }),
      new File(['sky'], 'sky.png', { type: 'image/png' }),
    ]
  )
  await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'Blue hour')
  await user.click(screen.getByRole('button', { name: 'Generate' }))
  const output = screen.getByRole('region', { name: 'Output Images' })
  expect(within(output).getByRole('status')).toHaveTextContent('Generating...')
  first.unmount()
  const signal = post.mock.calls[0][2]?.signal
  expect(signal?.aborted).toBe(false)
  const pending = renderTask('image', client)
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible()
  pending.unmount()
  await act(async () => {
    finish()
    await reply
  })
  renderTask('image', client)
  expect(
    await screen.findByRole('img', { name: 'Generated image' })
  ).toHaveAttribute('src', '/blue-hour.png')
  expect(screen.getByRole('textbox', { name: 'Prompt' })).toHaveValue(
    'Blue hour'
  )
  expect(screen.getByText('lake.png')).toBeVisible()
  expect(screen.getByText('sky.png')).toBeVisible()
  expect(post).toHaveBeenCalledTimes(1)
})

it('ignores a cancelled edit that finishes after its replacement generation', async () => {
  let finish!: () => void
  const cancelled = new Promise<void>((resolve) => {
    finish = resolve
  })
  const post = vi
    .spyOn(api, 'post')
    .mockImplementationOnce(async () => {
      await cancelled
      return { data: { data: [{ url: '/cancelled.png' }] } }
    })
    .mockResolvedValueOnce({ data: { data: [{ url: '/new.png' }] } })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:reference')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  renderTask()
  const user = userEvent.setup()
  await user.upload(
    screen.getByLabelText('Upload file', { selector: 'input' }),
    new File(['sky'], 'sky.png', { type: 'image/png' })
  )
  await user.type(screen.getByRole('textbox', { name: 'Prompt' }), 'Blue sky')
  await user.click(screen.getByRole('button', { name: 'Generate' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(post.mock.calls[0][2]?.signal?.aborted).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Remove sky.png' }))
  await user.click(screen.getByRole('button', { name: 'Generate' }))
  await screen.findByRole('img', { name: 'Generated image' })
  await act(async () => {
    finish()
    await cancelled
  })
  expect(screen.getByRole('img', { name: 'Generated image' })).toHaveAttribute(
    'src',
    '/new.png'
  )
  expect(post.mock.calls.map(([path]) => path)).toEqual([
    '/pg/images/edits',
    '/pg/images/generations',
  ])
})

it('submits a decision question and shows its probability with access to the raw response', async () => {
  vi.mocked(getUserModels).mockResolvedValue([
    { value: 'text-only', label: 'text-only', endpoints: ['openai'] },
    { value: 'judge', label: 'judge', endpoints: ['openai-decisions'] },
  ])
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      answers: [{ type: 'predicate', probability: 0.94 }],
    },
  })
  renderTask('decision')
  const user = userEvent.setup()
  await screen.findByRole('button', { name: /Select Model, judge/ })
  await user.type(
    screen.getByRole('textbox', { name: 'Input' }),
    'The issue was resolved.'
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Question' }),
    'Was it resolved?'
  )
  await user.click(screen.getByRole('button', { name: 'Run test' }))
  expect(await screen.findByText('94%')).toBeVisible()
  expect(post).toHaveBeenCalledWith(
    '/pg/decisions',
    {
      model: 'judge',
      input: 'The issue was resolved.',
      questions: [{ type: 'predicate', instructions: 'Was it resolved?' }],
    },
    expect.anything()
  )
  await user.click(screen.getByRole('button', { name: 'Raw JSON' }))
  expect(screen.getByText(/"probability"/)).toBeVisible()
})

it('preserves several questions and their choices when switching between the form and JSON', async () => {
  vi.mocked(getUserModels).mockResolvedValue([
    { value: 'judge', label: 'judge', endpoints: ['openai-decisions'] },
  ])
  renderTask('decision')
  const user = userEvent.setup()
  await user.type(
    screen.getByRole('textbox', { name: 'Input' }),
    'Incident report'
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Question' }),
    'Is it open?'
  )
  await user.click(screen.getByRole('button', { name: 'Add question' }))
  await user.type(
    screen.getAllByRole('textbox', { name: 'Question' })[1],
    'Rate severity'
  )
  await user.click(
    screen.getAllByRole('combobox', { name: 'Question type' })[1]
  )
  await user.click(await screen.findByRole('option', { name: 'Rating scale' }))
  expect(screen.getByRole('button', { name: 'Run test' })).toBeDisabled()
  await user.type(
    screen.getByRole('textbox', { name: 'Levels (lowest to highest)' }),
    'low{Enter}high'
  )
  await user.click(screen.getByRole('tab', { name: 'JSON' }))
  expect(
    JSON.parse(
      (
        screen.getByRole('textbox', {
          name: 'Request body',
        }) as HTMLTextAreaElement
      ).value
    ).questions
  ).toEqual([
    { type: 'predicate', instructions: 'Is it open?' },
    {
      type: 'score',
      instructions: 'Rate severity',
      levels: [{ label: 'low' }, { label: 'high' }],
    },
  ])
  await user.click(screen.getByRole('tab', { name: 'Fields' }))
  expect(
    screen.getByRole('textbox', { name: 'Levels (lowest to highest)' })
  ).toHaveValue('low\nhigh')
  expect(screen.getByRole('button', { name: 'Run test' })).toBeEnabled()
})
