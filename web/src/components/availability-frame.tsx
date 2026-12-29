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
import { useLayoutEffect, useRef, type ReactNode } from 'react'

import { ScrollArea } from '@/components/ui/scroll-area'

export function AvailabilityFrame(props: {
  label: string
  children: ReactNode
}) {
  const viewportRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const measure = () => {
      viewport.style.setProperty(
        '--availability-viewport-width',
        `${viewport.clientWidth}px`
      )
      viewport.style.setProperty(
        '--availability-viewport-height',
        `${viewport.clientHeight}px`
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [])

  return (
    <ScrollArea
      className='availability-frame scrollbars-outside isolate min-h-0 flex-1'
      horizontal
      viewportProps={{
        ref: viewportRef,
        className:
          'availability-table rounded-xl border-[0.5px] focus-visible:ring-0 focus-visible:outline-none [--availability-model-width:calc(var(--spacing)*48)] sm:[--availability-model-width:calc(var(--spacing)*60)]',
        role: 'region',
        'aria-label': props.label,
        tabIndex: 0,
      }}
    >
      <div className='relative min-h-full w-max min-w-full'>
        <div
          aria-hidden='true'
          className='availability-glass availability-header-glass'
        />
        <div
          aria-hidden='true'
          className='availability-glass availability-column-glass'
        />
        <div
          aria-hidden='true'
          className='availability-glass availability-corner-glass'
        />

        {props.children}
      </div>
    </ScrollArea>
  )
}
