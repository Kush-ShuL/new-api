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
import { describe, expect, it } from 'vitest'

import { PigmentSurface } from '../lib/pigment-surface'
import { createRibbonArt } from '../lib/ribbon-art'

describe('homepage artwork gestures', () => {
  it('disturbs only the pigment under the stroke and restores its original pixels', () => {
    const width = 300
    const height = 160
    const data = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y++) {
      for (let x = 20; x < width; x++) {
        data.set([x % 255, y, (x + y) % 255, 255], (y * width + x) * 4)
      }
    }
    const result = new Uint8ClampedArray(data)
    const ctx = {
      createImageData: (w: number, h: number) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(w * h * 4),
      }),
      putImageData(
        image: ImageData,
        dx: number,
        dy: number,
        left: number,
        top: number,
        w: number,
        h: number
      ) {
        for (let y = top; y < top + h; y++) {
          const start = (y * image.width + left) * 4
          result.set(
            image.data.subarray(start, start + w * 4),
            ((dy + y) * width + dx + left) * 4
          )
        }
      },
    } as CanvasRenderingContext2D
    const surface = new PigmentSurface(
      ctx,
      { data, width, height } as ImageData,
      1
    )
    expect(surface.touch(8, 75, 0, 0, 'press')).toBe(false)
    expect(surface.touch(76, 75, 10, 6, 'drag')).toBe(true)
    for (let i = 0; i < 5; i++) surface.draw(1 / 60)
    const span = (pixels: Uint8ClampedArray, x: number) =>
      pixels.slice((75 * width + x) * 4, (75 * width + x + 20) * 4)
    expect(span(result, 70)).not.toEqual(span(data, 70))
    expect(span(result, 210)).toEqual(span(data, 210))
    for (let i = 0; i < 120; i++) surface.draw(1 / 60)
    expect(result.every((v, i) => v === data[i])).toBe(true)
  })

  it('plucks a crossed ribbon and leaves a nearby pass through open space still', () => {
    const ctx = {
      createLinearGradient: () => ({ addColorStop() {} }),
      beginPath() {},
      lineTo() {},
      stroke() {},
      fill() {},
      clearRect() {},
      setTransform() {},
    } as unknown as CanvasRenderingContext2D
    const scene = createRibbonArt(ctx)
    scene.resize({
      width: 855,
      height: 480,
      unit: 1,
      density: 1,
      portrait: false,
    })
    expect(scene.input({ x: 533, y: 134 }, { x: 539, y: 135 }, 'hover')).toBe(
      false
    )
    expect(scene.draw(1 / 60)).toBe(false)
    expect(scene.input({ x: 548, y: 88 }, { x: 548, y: 121 }, 'hover')).toBe(
      true
    )
    expect(scene.draw(1 / 60)).toBe(true)
    for (let i = 0; i < 140; i++) scene.draw(1 / 60)
    expect(scene.draw(1 / 60)).toBe(false)
  })
})
