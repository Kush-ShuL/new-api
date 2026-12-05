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
import { createGeometryArt } from './geometry-art'
import { createRibbonArt } from './ribbon-art'

export type ArtPoint = { x: number; y: number }
export type Gesture = 'hover' | 'press' | 'drag'
export type ArtView = {
  width: number
  height: number
  unit: number
  density: number
  portrait: boolean
}

export interface ArtScene {
  resize(view: ArtView): void
  input(from: ArtPoint, to: ArtPoint, gesture: Gesture): boolean
  release(): void
  reset(): void
  draw(seconds: number): boolean
}

export function mountHomeArt(
  canvas: HTMLCanvasElement,
  style: 'ribbon' | 'geometry'
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController()
  const options = { signal: events.signal, passive: true }
  let unit = 1
  let previous: ArtPoint | null = null
  let pressed = false
  let frame = 0
  let idleFrame = 0
  let lastTime = 0

  function schedule() {
    window.clearTimeout(idleFrame)
    if (!frame && !document.hidden && !events.signal.aborted) {
      frame = requestAnimationFrame(paint)
    }
  }
  const artwork =
    style === 'ribbon'
      ? createRibbonArt(ctx)
      : createGeometryArt(ctx, schedule, events.signal)
  if (!artwork) return
  const scene = artwork
  function paint(now: number) {
    frame = 0
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.045) : 1 / 60
    lastTime = now
    if (scene.draw(dt) && !reduced.matches) {
      schedule()
    } else {
      lastTime = 0
      if (style === 'geometry' && !reduced.matches) {
        idleFrame = window.setTimeout(schedule, 120)
      }
    }
  }
  function resize() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const portrait = width < height
    unit = portrait
      ? Math.min(width / 450, height / 630)
      : Math.min(width / 855, height / 480)
    const density = Math.min(
      window.devicePixelRatio || 1,
      2,
      Math.sqrt(3_000_000 / (width * height))
    )
    canvas.width = Math.round(width * density)
    canvas.height = Math.round(height * density)
    pressed = false
    previous = null
    scene.resize({
      width: width / unit,
      height: height / unit,
      unit,
      density,
      portrait,
    })
    schedule()
  }
  function point(event: PointerEvent) {
    if (!event.isPrimary || reduced.matches) return
    const at = { x: event.offsetX / unit, y: event.offsetY / unit }
    let gesture: Gesture = pressed ? 'drag' : 'hover'
    if (event.type === 'pointerdown') {
      if (event.button !== 0) return
      pressed = true
      gesture = 'press'
      canvas.setPointerCapture(event.pointerId)
    }
    if (scene.input(previous ?? at, at, gesture)) schedule()
    previous = at
  }
  function leave(event: PointerEvent) {
    if (!event.isPrimary || (event.type === 'pointerleave' && pressed)) return
    if (pressed) {
      if (event.type === 'pointerup' && previous) {
        scene.input(
          previous,
          { x: event.offsetX / unit, y: event.offsetY / unit },
          'drag'
        )
      }
      scene.release()
      schedule()
    }
    pressed = false
    previous = null
  }
  function reset() {
    cancelAnimationFrame(frame)
    frame = 0
    lastTime = 0
    pressed = false
    previous = null
    scene.reset()
    schedule()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  canvas.addEventListener('pointermove', point, options)
  canvas.addEventListener('pointerdown', point, options)
  canvas.addEventListener('pointerup', leave, options)
  canvas.addEventListener('pointerleave', leave, options)
  canvas.addEventListener('pointercancel', leave, options)
  canvas.addEventListener('lostpointercapture', leave, options)
  reduced.addEventListener('change', reset, options)
  document.addEventListener('visibilitychange', reset, options)
  return () => {
    cancelAnimationFrame(frame)
    window.clearTimeout(idleFrame)
    observer.disconnect()
    events.abort()
  }
}
