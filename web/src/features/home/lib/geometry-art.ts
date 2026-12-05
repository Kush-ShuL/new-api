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
import coralUrl from '@/assets/home/geometry-coral.webp'
import petalUrl from '@/assets/home/geometry-petal.webp'
import tideUrl from '@/assets/home/geometry-tide.webp'

import type { ArtScene, ArtView } from './home-art'
import { PigmentSurface } from './pigment-surface'

export function createGeometryArt(
  ctx: CanvasRenderingContext2D,
  schedule: () => void,
  signal: AbortSignal
): ArtScene | undefined {
  // Keep the original pigment and its pointer deformation independent of the live color grade.
  const pigmentCanvas = document.createElement('canvas')
  const context = pigmentCanvas.getContext('2d', { willReadFrequently: true })
  if (!context) return
  const paint = context
  let view: ArtView
  let repaint = true
  let surface: PigmentSurface | undefined
  const images = [coralUrl, tideUrl, petalUrl].map((url) => {
    const image = new Image()
    image.addEventListener(
      'load',
      () => {
        repaint = true
        schedule()
      },
      { signal, once: true }
    )
    image.src = url
    return image
  })

  function pigment(
    image: HTMLImageElement,
    x: number,
    y: number,
    width: number,
    angle: number
  ) {
    if (!image.complete || !image.naturalWidth) return
    const height = (width * image.naturalHeight) / image.naturalWidth
    paint.save()
    paint.translate(x, y)
    paint.rotate(angle)
    paint.drawImage(image, -width / 2, -height / 2, width, height)
    paint.restore()
  }

  return {
    resize(next) {
      view = next
      pigmentCanvas.width = ctx.canvas.width
      pigmentCanvas.height = ctx.canvas.height
      repaint = true
      surface = undefined
    },
    input(from, to, gesture) {
      if (!view || repaint) return false
      const scale = view.unit * view.density
      const dx = (to.x - from.x) * scale
      const dy = (to.y - from.y) * scale
      if (!dx && !dy && gesture !== 'press') return false
      surface ??= new PigmentSurface(
        paint,
        paint.getImageData(0, 0, pigmentCanvas.width, pigmentCanvas.height),
        view.density
      )
      if (gesture === 'press') {
        return surface.touch(to.x * scale, to.y * scale, 0, 0, gesture)
      }
      const count = Math.min(
        96,
        Math.max(1, Math.ceil(Math.hypot(dx, dy) / (13 * view.density)))
      )
      let touched = false
      for (let i = 1; i <= count; i++) {
        const x = from.x * scale + (dx * i) / count
        const y = from.y * scale + (dy * i) / count
        if (surface.touch(x, y, dx / count, dy / count, gesture)) touched = true
      }
      return touched
    },
    release() {
      // Pigment relaxes as soon as the gesture stops applying shear.
    },
    reset() {
      repaint = true
      surface = undefined
    },
    draw(dt) {
      if (!view) return false
      if (repaint) {
        const { width, height, portrait } = view
        const scale = view.unit * view.density
        paint.setTransform(scale, 0, 0, scale, 0, 0)
        paint.clearRect(0, 0, width + 1, height + 1)
        pigment(
          images[0],
          width - (portrait ? 40 : 204),
          portrait ? 68 : 78,
          portrait ? 300 : 365,
          -0.08
        )
        pigment(
          images[1],
          width - (portrait ? 42 : 127),
          height - (portrait ? 65 : 130),
          portrait ? 405 : 575,
          -0.04
        )
        pigment(
          images[2],
          portrait ? -72 : -56,
          height * 0.32,
          portrait ? 222 : 262,
          0.42
        )
        pigment(
          images[2],
          portrait ? -30 : -2,
          height - (portrait ? 16 : 31),
          portrait ? 195 : 236,
          2.22
        )
        surface = undefined
        repaint = false
      }
      const moving = surface?.draw(dt) ?? false
      const now = new Date()
      const hours = now.getHours() + now.getMinutes() / 60
      const daylight = (1 + Math.cos(((hours - 13) * Math.PI) / 12)) / 2
      const phase = ((now.getTime() % 48_000) / 48_000) * 2 * Math.PI
      const wave = Math.sin(phase)
      const cross = Math.cos(phase)
      const { width, height } = pigmentCanvas
      const wash = ctx.createLinearGradient(
        width * (0.15 + 0.24 * wave),
        height * (0.12 + 0.18 * cross),
        width * (0.88 + 0.1 * cross),
        height * (0.88 - 0.18 * wave)
      )
      wash.addColorStop(
        0,
        `hsl(${8 + 28 * daylight + 19 * wave} 85% 63% / 48%)`
      )
      wash.addColorStop(
        0.48 + 0.14 * cross,
        `hsl(${37 + 14 * wave} 76% 73% / 14%)`
      )
      wash.addColorStop(
        1,
        `hsl(${208 - 38 * daylight + 28 * cross} 78% 55% / 52%)`
      )
      ctx.globalCompositeOperation = 'copy'
      ctx.drawImage(pigmentCanvas, 0, 0)
      ctx.globalCompositeOperation = 'source-atop'
      ctx.fillStyle = wash
      ctx.fillRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'source-over'
      return moving
    },
  }
}
