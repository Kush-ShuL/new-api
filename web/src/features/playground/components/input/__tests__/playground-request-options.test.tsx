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
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { DEFAULT_CONFIG, DEFAULT_PARAMETER_ENABLED } from '../../../constants'
import { PlaygroundInputTools } from '../playground-input-tools'
import { PlaygroundRequestOptions } from '../playground-request-options'

afterEach(cleanup)

it('keeps hosted search on the toolbar and opens request settings for the Responses endpoint', async () => {
  const user = userEvent.setup()
  const stream = vi.fn()
  const search = vi.fn()
  render(
    <PlaygroundInputTools
      config={{ ...DEFAULT_CONFIG, endpoint: 'responses' }}
      onConfigChange={() => undefined}
      parameterEnabled={DEFAULT_PARAMETER_ENABLED}
      onParameterEnabledChange={() => undefined}
      webSearch={false}
      onWebSearchChange={search}
      requestOptions={
        <PlaygroundRequestOptions
          endpoint='responses'
          stream
          disabled={false}
          draft=''
          invalid={false}
          onEndpointChange={() => undefined}
          onStreamChange={stream}
          onDraftChange={() => undefined}
        />
      }
    />
  )

  expect(screen.queryByRole('combobox', { name: 'Endpoint' })).toBeNull()
  const webSearch = screen.getByRole('button', { name: 'Web search' })
  expect(webSearch).toHaveAttribute('aria-pressed', 'false')
  await user.click(webSearch)
  expect(search).toHaveBeenCalledWith(true)
  await user.click(screen.getByRole('button', { name: 'Parameters' }))
  expect(
    (await screen.findByRole('combobox', { name: 'Endpoint' })).textContent
  ).toContain('OpenAI Responses')
  const streaming = screen.getByRole('switch', { name: 'Streaming' })
  expect(streaming.getAttribute('aria-checked')).toBe('true')
  await user.click(streaming)
  expect(stream).toHaveBeenCalledWith(false, expect.anything())

  const extra = screen.getByRole('button', { name: 'Extra parameters' })
  expect(extra.getAttribute('aria-expanded')).toBe('false')
  await user.click(extra)
  expect(extra.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByRole('textbox', { name: 'Extra parameters' })).toBeTruthy()
})
