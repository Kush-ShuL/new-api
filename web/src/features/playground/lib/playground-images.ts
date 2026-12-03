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
import { API_ENDPOINTS } from '../constants'
import type { PlaygroundRequestBody } from '../types'
import { asPlaygroundObject } from './playground-json'

export type PlaygroundInputImage = { id: string; file: File }

export function buildPlaygroundImageRequest(
  input: {
    model: string
    prompt: string
    size?: string
    quality?: string
    images: PlaygroundInputImage[]
  },
  extra: PlaygroundRequestBody
) {
  const params: PlaygroundRequestBody = {
    ...extra,
    model: input.model,
    prompt: input.prompt.trim(),
    stream: false,
  }
  delete params.group
  if (input.size) params.size = input.size
  if (input.quality) params.quality = input.quality

  if (!input.images.length) {
    return { endpoint: API_ENDPOINTS.IMAGE_GENERATIONS, body: params }
  }

  const body = new FormData()
  for (const [key, value] of Object.entries(params)) {
    if (
      value == null ||
      key === 'image' ||
      key === 'image[]' ||
      key === 'images'
    ) {
      continue
    }
    body.set(key, typeof value === 'string' ? value : JSON.stringify(value))
  }
  const field = input.images.length === 1 ? 'image' : 'image[]'
  for (const image of input.images) body.append(field, image.file)
  return { endpoint: API_ENDPOINTS.IMAGE_EDITS, body }
}

export function getPlaygroundImageSources(response: unknown): string[] {
  const data = asPlaygroundObject(response)?.data
  const images: unknown[] = Array.isArray(data) ? data : [data]
  const sources: string[] = []

  for (const value of images) {
    const image = asPlaygroundObject(value)
    if (
      typeof image?.url === 'string' &&
      /^(https?:\/\/|\/(?!\/))/i.test(image.url)
    ) {
      sources.push(image.url)
    } else if (typeof image?.b64_json === 'string' && image.b64_json) {
      sources.push(`data:image/png;base64,${image.b64_json}`)
    }
  }
  return [...new Set(sources)]
}
