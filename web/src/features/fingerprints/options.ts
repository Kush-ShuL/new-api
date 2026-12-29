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
import { z } from 'zod'

import type { ProbeOptions } from './api'

export const formats: Record<string, string> = {
  openai: 'Chat Completions',
  'openai-response': 'Responses',
  anthropic: 'Messages',
  gemini: 'Gemini',
}
export const efforts = [
  '',
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const
export const tiers = [
  '',
  'auto',
  'default',
  'flex',
  'priority',
  'fast',
  'ultrafast',
] as const
const schema = z.object({
  format: z.enum(['', 'openai', 'openai-response', 'anthropic', 'gemini']),
  stream: z.boolean(),
  effort: z.enum(efforts),
  tier: z.enum(tiers),
})
export const storageKey = 'fingerprint-probe-options'
export function loadOptions(): ProbeOptions {
  try {
    const result = schema.safeParse(
      JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    )
    if (result.success) return result.data
  } catch {
    /* Ignore obsolete settings. */
  }
  return { stream: true, format: '', effort: '', tier: '' }
}
