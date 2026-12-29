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
import { createContext, useContext, type ReactNode } from 'react'

import { useModelCustomizations } from '@/hooks/use-model-customizations'
import { getLobeIcon } from '@/lib/lobe-icon'

const Artwork = createContext<Record<string, string>>({})
export function ModelArtwork({
  value,
  children,
}: {
  value: Record<string, string>
  children: ReactNode
}) {
  return <Artwork value={value}>{children}</Artwork>
}

export function ModelArt({
  model,
  size = 20,
}: {
  model: string
  size?: number
}) {
  const custom = useModelCustomizations()
  const icons = useContext(Artwork)
  const id = model.toLowerCase()
  const root = id.replace(/-\d{4,8}$/, '')
  const icon =
    custom[model]?.icon || icons[id] || icons[root] || icons[id.split('/')[0]]
  const vendor = [
    'OpenAI',
    'Anthropic',
    'Gemini',
    'DeepSeek',
    'Kimi',
    'MiniMax',
    'Qwen',
    'Grok',
  ].find((v) => id.includes(v.toLowerCase()))
  let fallback = vendor || model
  if (id.startsWith('gpt-') || /^o[1-9]/.test(id)) fallback = 'OpenAI'
  if (id.includes('claude')) fallback = 'Anthropic'
  return (
    <span
      aria-hidden
      className='inline-flex shrink-0 items-center justify-center'
    >
      {getLobeIcon(icon || fallback, size)}
    </span>
  )
}
