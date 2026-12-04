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
import { Fragment, useState, type ReactNode } from 'react'

import { getCurrencyLabel } from '@/lib/currency'
import { useSystemConfigStore } from '@/stores/system-config-store'

export function CurrencyIcon(): ReactNode {
  const currency = useSystemConfigStore((state) => state.config.currency)
  const [failedUrl, setFailedUrl] = useState('')
  const url = currency.customCurrencyIcon ?? ''
  if (currency.quotaDisplayType !== 'CUSTOM') {
    return null
  }
  if (!url || url === failedUrl) {
    return <span>{currency.customCurrencySymbol} </span>
  }
  return (
    <img
      src={url}
      alt={currency.customCurrencySymbol}
      className='me-[0.25em] inline-block size-[1em] shrink-0 object-contain align-[-0.125em]'
      onError={() => setFailedUrl(url)}
    />
  )
}

// Keep numeric precision and plain-text formatting in the currency library.
// Only replace a formatted custom-currency prefix at the point of rendering.
export type CurrencyTextProps = {
  children: ReactNode | ((unit: string) => string)
  label?: boolean
  embedded?: boolean
  unit?: string
  enabled?: boolean
}

function renderCurrencyParts(
  text: string,
  pattern: RegExp,
  renderUnit: (value: string) => ReactNode
) {
  const parts: ReactNode[] = []
  let offset = 0
  for (const match of text.matchAll(pattern)) {
    parts.push(
      text.slice(offset, match.index),
      <Fragment key={match.index}>{renderUnit(match[0])}</Fragment>
    )
    offset = match.index + match[0].length
  }
  parts.push(text.slice(offset))
  return parts
}

export function CurrencyText(props: CurrencyTextProps): ReactNode {
  const currency = useSystemConfigStore((state) => state.config.currency)
  const symbol = currency.customCurrencySymbol
  const text = props.children
  const useImage =
    props.enabled !== false &&
    currency.quotaDisplayType === 'CUSTOM' &&
    !!currency.customCurrencyIcon &&
    !!symbol
  if (typeof text === 'function') {
    const unit = props.unit ?? getCurrencyLabel()
    if (!useImage || unit !== symbol) return text(unit)
    // Replace only the translated unit slot, even if the symbol occurs in another word.
    return (
      <span>
        {renderCurrencyParts(text('\uFFFC'), /\uFFFC/g, () => (
          <CurrencyIcon />
        ))}
      </span>
    )
  }
  if (!useImage || typeof text !== 'string') return text
  if (props.embedded) {
    const amounts = new RegExp(
      `${symbol.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-+]?\\d[\\d.,]*`,
      'g'
    )
    return renderCurrencyParts(text, amounts, (value) => (
      <CurrencyText>{value}</CurrencyText>
    ))
  }
  if (props.label && text.endsWith(`(${symbol})`)) {
    return (
      <span className='inline-flex items-baseline whitespace-nowrap'>
        {text.slice(0, -symbol.length - 1)}
        <CurrencyIcon />)
      </span>
    )
  }
  if (
    !text.startsWith(symbol) ||
    (text !== symbol &&
      !/^\s*[-+]?\d/.test(text.slice(symbol.length)) &&
      !/^\s*\//.test(text.slice(symbol.length)))
  ) {
    return text
  }
  return (
    <span className='inline-flex max-w-full items-baseline align-baseline whitespace-nowrap'>
      <CurrencyIcon />
      <span
        className='min-w-0 truncate'
        title={text.slice(symbol.length).trimStart()}
      >
        {text.slice(symbol.length).trimStart()}
      </span>
    </span>
  )
}
