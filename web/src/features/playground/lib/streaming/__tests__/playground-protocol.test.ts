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
import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG, DEFAULT_PARAMETER_ENABLED } from '../../../constants'
import type { Message } from '../../../types'
import { parsePlaygroundJSON } from '../../playground-json'
import { buildPlaygroundChatRequest } from '../payload-builder'
import { parsePlaygroundChatResponse } from '../playground-response'
import { parseStreamMessageUpdates } from '../stream-utils'

const messages: Message[] = [
  { key: '1', from: 'system', versions: [{ id: '1', content: 'Be brief.' }] },
  { key: '2', from: 'user', versions: [{ id: '2', content: 'Hello' }] },
]

describe('playground protocol selection', () => {
  it('uses Responses with hosted search and keeps the selected model and stream mode', () => {
    const config = {
      ...DEFAULT_CONFIG,
      endpoint: 'responses' as const,
      stream: false,
    }
    expect(
      buildPlaygroundChatRequest(messages, config, DEFAULT_PARAMETER_ENABLED, {
        extra: {
          model: 'other',
          stream: true,
          tools: [{ type: 'code_interpreter' }],
        },
        webSearch: true,
      })
    ).toEqual({
      model: config.model,
      stream: false,
      input: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Hello' },
      ],
      tools: [{ type: 'code_interpreter' }, { type: 'web_search' }],
    })
  })

  it('uses the Messages system field and native hosted search tool', () => {
    expect(
      buildPlaygroundChatRequest(
        messages,
        { ...DEFAULT_CONFIG, endpoint: 'messages' },
        DEFAULT_PARAMETER_ENABLED,
        { extra: {}, webSearch: true }
      )
    ).toMatchObject({
      system: 'Be brief.',
      messages: [{ role: 'user', content: 'Hello' }],
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      max_tokens: DEFAULT_CONFIG.max_tokens,
    })
  })

  it('adds the Chat Completions search option only when search is on', () => {
    const build = (webSearch: boolean) =>
      buildPlaygroundChatRequest(
        messages,
        DEFAULT_CONFIG,
        DEFAULT_PARAMETER_ENABLED,
        {
          extra: {},
          webSearch,
        }
      )
    expect(build(true)).toHaveProperty('web_search_options', {})
    expect(build(false)).not.toHaveProperty('web_search_options')
  })

  it('retains Responses output ordering and separates reasoning summaries from text', () => {
    const response = parsePlaygroundChatResponse('responses', {
      output: [
        { type: 'reasoning', summary: [{ text: 'First' }, { text: 'Second' }] },
        { type: 'message', content: [{ type: 'output_text', text: 'Hello' }] },
      ],
    })
    expect(response.choices[0]?.message).toMatchObject({
      content: 'Hello',
      reasoning_content: 'First\n\nSecond',
    })
  })

  it.each([
    ['response.output_text.delta', { delta: 'Hello' }, 'content'],
    ['response.reasoning_summary_text.delta', { delta: 'Hello' }, 'reasoning'],
  ])('reads the %s event', (event, data, type) => {
    expect(
      parseStreamMessageUpdates(JSON.stringify({ type: event, ...data }))
    ).toEqual([{ type, chunk: 'Hello' }])
  })

  it.each(['[1]', '"value"', 'null', '{'])(
    'rejects %s as an extension object',
    (draft) => {
      expect(parsePlaygroundJSON(draft)).toBeNull()
    }
  )
})
