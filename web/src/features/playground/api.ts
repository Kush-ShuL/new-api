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
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import {
  API_ENDPOINTS,
  CHAT_ENDPOINT_PATHS,
  PLAYGROUND_GROUP_HEADER,
} from './constants'
import { parsePlaygroundChatResponse } from './lib/streaming/playground-response'
import type {
  ChatEndpoint,
  ModelOption,
  GroupOption,
  PlaygroundRequestBody,
} from './types'

/**
 * Send chat completion request (non-streaming)
 */
export async function sendChatCompletion(
  endpoint: ChatEndpoint,
  payload: PlaygroundRequestBody,
  group: string,
  signal?: AbortSignal
) {
  const res = await api.post<unknown>(CHAT_ENDPOINT_PATHS[endpoint], payload, {
    signal,
    headers: { [PLAYGROUND_GROUP_HEADER]: encodeURIComponent(group) },
    skipErrorHandler: true,
  })
  return parsePlaygroundChatResponse(endpoint, res.data)
}

/**
 * Get user available models
 */
export async function getUserModels(group: string): Promise<ModelOption[]> {
  const res = await api.get(API_ENDPOINTS.USER_MODELS, {
    params: { group, view: 'playground' },
  })
  const { data } = res
  requireServerSuccess(data)

  if (!data.success || !Array.isArray(data.data)) {
    return []
  }

  return data.data.map(
    (
      model:
        | {
            id: string
            icon?: string
            supported_endpoint_types?: string[]
            model_type?: string
            input_modalities?: string[]
            output_modalities?: string[]
          }
        | string
    ) =>
      typeof model === 'string'
        ? { label: model, value: model }
        : {
            label: model.id,
            value: model.id,
            icon: model.icon,
            endpoints: model.supported_endpoint_types,
            modelType: model.model_type,
            inputModalities: model.input_modalities,
            outputModalities: model.output_modalities,
          }
  )
}

/**
 * Get user groups
 */
export async function getUserGroups(): Promise<GroupOption[]> {
  const res = await api.get(API_ENDPOINTS.USER_GROUPS)
  const { data } = res
  requireServerSuccess(data)

  if (!data.success || !data.data) {
    return []
  }

  const groupData = data.data as Record<
    string,
    { desc: string; ratio: number | string }
  >

  // label is for button display (name only); desc is for dropdown content
  return Object.entries(groupData).map(([group, info]) => ({
    label: group,
    value: group,
    ratio: info.ratio,
    desc: info.desc,
  }))
}
