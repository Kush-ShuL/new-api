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
import type {
  ChatCompletionRequest,
  Message,
  PlaygroundConfig,
  ParameterEnabled,
  PlaygroundRequestBody,
} from '../../types'
import { formatMessageForAPI, isValidMessage } from '../message/message-utils'
import { asPlaygroundObject } from '../playground-json'

/**
 * Build API request payload from messages and config
 */
export function buildChatCompletionPayload(
  messages: Message[],
  config: PlaygroundConfig,
  parameterEnabled: ParameterEnabled
): ChatCompletionRequest {
  // Filter and format valid messages
  const processedMessages = messages
    .filter(isValidMessage)
    .map(formatMessageForAPI)

  const payload: ChatCompletionRequest = {
    model: config.model,
    group: config.group,
    messages: processedMessages,
    stream: config.stream,
  }

  if (parameterEnabled.temperature) {
    payload.temperature = config.temperature
  }

  if (parameterEnabled.top_p) {
    payload.top_p = config.top_p
  }

  if (parameterEnabled.max_tokens) {
    payload.max_tokens = config.max_tokens
  }

  if (parameterEnabled.frequency_penalty) {
    payload.frequency_penalty = config.frequency_penalty
  }

  if (parameterEnabled.presence_penalty) {
    payload.presence_penalty = config.presence_penalty
  }

  if (parameterEnabled.seed && config.seed !== null) {
    payload.seed = config.seed
  }

  return payload
}

export function buildPlaygroundChatRequest(
  messages: Message[],
  config: PlaygroundConfig,
  parameterEnabled: ParameterEnabled,
  options: { extra: PlaygroundRequestBody; webSearch: boolean }
): PlaygroundRequestBody {
  const chat = buildChatCompletionPayload(messages, config, parameterEnabled)
  const selection = {
    model: chat.model,
    stream: chat.stream,
  }
  let payload: PlaygroundRequestBody

  switch (config.endpoint) {
    case 'responses':
      payload = {
        ...(chat.max_tokens !== undefined && {
          max_output_tokens: chat.max_tokens,
        }),
        ...options.extra,
        ...selection,
        input: chat.messages,
      }
      break
    case 'messages': {
      const system = chat.messages
        .filter((message) => message.role === 'system')
        .map((message) => message.content)
        .join('\n\n')
      payload = {
        max_tokens: config.max_tokens,
        ...options.extra,
        ...selection,
        messages: chat.messages.filter((message) => message.role !== 'system'),
      }
      if (system) payload.system = system
      break
    }
    default:
      payload = {
        ...chat,
        ...options.extra,
        ...selection,
        messages: chat.messages,
      }
  }

  delete payload.group

  if (!options.webSearch) return payload
  if (config.endpoint === 'chat-completions') {
    payload.web_search_options ??= {}
    return payload
  }

  const tools: unknown[] = Array.isArray(payload.tools) ? payload.tools : []
  const hasSearch = tools.some((tool) => {
    const type = asPlaygroundObject(tool)?.type
    return typeof type === 'string' && /^web_search(?:_|$)/.test(type)
  })
  if (!hasSearch) {
    const searchTool =
      config.endpoint === 'responses'
        ? { type: 'web_search' }
        : { type: 'web_search_20250305', name: 'web_search' }
    payload.tools = [...tools, searchTool]
  }
  return payload
}
