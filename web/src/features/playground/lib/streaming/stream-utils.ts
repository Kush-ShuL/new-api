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
import { ERROR_MESSAGES } from '../../constants'
import type { ChatCompletionChunk } from '../../types'
import { asPlaygroundObject } from '../playground-json'

const STREAM_DONE_MESSAGE = '[DONE]'
const STREAM_CLOSED_READY_STATE = 2

export type StreamUpdateType = 'reasoning' | 'content'

export type StreamMessageUpdate = {
  type: StreamUpdateType
  chunk: string
}

type StreamErrorPayload = {
  error?: {
    code?: string
    message?: string
  }
  response?: { error?: { code?: string; message?: string } }
  code?: string
  message?: string
}

export type StreamErrorDetails = {
  errorCode?: string
  errorMessage: string
}

export function parseStreamErrorDetails(data?: string): StreamErrorDetails {
  const fallbackMessage = data || ERROR_MESSAGES.API_REQUEST_ERROR

  if (!data) {
    return { errorMessage: fallbackMessage }
  }

  try {
    const parsed = JSON.parse(data) as StreamErrorPayload

    const error = parsed?.error ?? parsed?.response?.error ?? parsed
    return {
      errorCode: error?.code || undefined,
      errorMessage: error?.message || fallbackMessage,
    }
  } catch {
    return { errorMessage: fallbackMessage }
  }
}

export function parseStreamMessageUpdates(data: string): StreamMessageUpdate[] {
  const event = JSON.parse(data)
  const item = asPlaygroundObject(event)
  if (
    (item?.type === 'response.output_text.delta' ||
      item?.type === 'response.refusal.delta') &&
    typeof item.delta === 'string'
  ) {
    return [{ type: 'content', chunk: item.delta }]
  }
  if (
    (item?.type === 'response.reasoning_summary_text.delta' ||
      item?.type === 'response.reasoning_text.delta') &&
    typeof item.delta === 'string'
  ) {
    return [{ type: 'reasoning', chunk: item.delta }]
  }
  if (
    item?.type === 'response.reasoning_summary_part.added' &&
    typeof item.summary_index === 'number' &&
    item.summary_index > 0
  ) {
    return [{ type: 'reasoning', chunk: '\n\n' }]
  }
  if (item?.type === 'content_block_delta') {
    const delta = asPlaygroundObject(item.delta)
    if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
      return [{ type: 'content', chunk: delta.text }]
    }
    if (
      delta?.type === 'thinking_delta' &&
      typeof delta.thinking === 'string'
    ) {
      return [{ type: 'reasoning', chunk: delta.thinking }]
    }
    return []
  }

  const chunk = event as ChatCompletionChunk
  const delta = chunk.choices?.[0]?.delta

  if (!delta) {
    return []
  }

  const updates: StreamMessageUpdate[] = []
  const reasoning = delta.reasoning_content ?? delta.reasoning

  if (reasoning) {
    updates.push({ type: 'reasoning', chunk: reasoning })
  }

  if (delta.content) {
    updates.push({ type: 'content', chunk: delta.content })
  }

  return updates
}

export function isStreamDoneMessage(data: string): boolean {
  return data === STREAM_DONE_MESSAGE
}

export function isStreamClosedReadyState(readyState?: number): boolean {
  return readyState === STREAM_CLOSED_READY_STATE
}

export function getStreamReadyStateError(
  eventReadyState: number | undefined,
  source: unknown
): string | null {
  const status = (source as { status?: number }).status

  if (
    eventReadyState !== undefined &&
    eventReadyState >= STREAM_CLOSED_READY_STATE &&
    status !== undefined &&
    status !== 200
  ) {
    return `HTTP ${status}: ${ERROR_MESSAGES.CONNECTION_CLOSED}`
  }

  return null
}
