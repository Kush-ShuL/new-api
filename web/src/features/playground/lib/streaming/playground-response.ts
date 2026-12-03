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
import type { ChatCompletionResponse, ChatEndpoint } from '../../types'
import { asPlaygroundObject } from '../playground-json'

type PlaygroundChatResponse = Pick<ChatCompletionResponse, 'choices'>

export function parsePlaygroundChatResponse(
  endpoint: ChatEndpoint,
  data: unknown
): PlaygroundChatResponse {
  if (endpoint === 'chat-completions') return data as ChatCompletionResponse

  const body = asPlaygroundObject(data)
  const blocks = endpoint === 'responses' ? body?.output : body?.content
  if (!Array.isArray(blocks)) return { choices: [] }

  const content: string[] = []
  const reasoning: string[] = []
  for (const value of blocks) {
    const block = asPlaygroundObject(value)
    if (endpoint === 'messages') {
      if (block?.type === 'text' && typeof block.text === 'string') {
        content.push(block.text)
      }
      if (block?.type === 'thinking' && typeof block.thinking === 'string') {
        reasoning.push(block.thinking)
      }
      continue
    }

    if (block?.type === 'message' && Array.isArray(block.content)) {
      for (const item of block.content) {
        const part = asPlaygroundObject(item)
        if (part?.type === 'output_text' && typeof part.text === 'string') {
          content.push(part.text)
        } else if (
          part?.type === 'refusal' &&
          typeof part.refusal === 'string'
        ) {
          content.push(part.refusal)
        }
      }
    }
    if (block?.type === 'reasoning' && Array.isArray(block.summary)) {
      for (const item of block.summary) {
        const part = asPlaygroundObject(item)
        if (typeof part?.text === 'string') reasoning.push(part.text)
      }
    }
  }
  if (!content.length && !reasoning.length) return { choices: [] }

  return {
    choices: [
      {
        index: 0,
        finish_reason: 'stop',
        message: {
          role: 'assistant',
          content: content.join('\n\n'),
          reasoning_content: reasoning.join('\n\n'),
        },
      },
    ],
  }
}
