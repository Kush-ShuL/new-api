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
import type { Gesture } from './home-art'

/** Local elastic shear of a painted surface. Coordinates are canvas pixels. */
export class PigmentSurface {
  private readonly step: number
  private readonly cols: number
  private readonly rows: number
  private readonly dx: Float32Array
  private readonly dy: Float32Array
  private readonly vx: Float32Array
  private readonly vy: Float32Array
  private readonly active = new Set<number>()
  private readonly first: Int32Array
  private readonly last: Int32Array
  private readonly strip: ImageData
  private readonly sourceWords: Uint32Array
  private readonly stripWords: Uint32Array

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly source: ImageData,
    private readonly density: number
  ) {
    this.step = Math.max(6, Math.round(10 * density))
    this.cols = Math.ceil(source.width / this.step) + 1
    this.rows = Math.ceil(source.height / this.step) + 1
    const count = this.cols * this.rows
    this.dx = new Float32Array(count)
    this.dy = new Float32Array(count)
    this.vx = new Float32Array(count)
    this.vy = new Float32Array(count)
    this.first = new Int32Array(this.rows - 1)
    this.last = new Int32Array(this.rows - 1)
    this.strip = ctx.createImageData(source.width, this.step)
    this.sourceWords = new Uint32Array(
      source.data.buffer,
      source.data.byteOffset,
      source.width * source.height
    )
    this.stripWords = new Uint32Array(this.strip.data.buffer)
  }

  touch(
    x: number,
    y: number,
    moveX: number,
    moveY: number,
    gesture: Gesture
  ): boolean {
    const { width, height, data } = this.source
    if (x < 0 || y < 0 || x >= width || y >= height) return false
    const coverage = data[4 * (Math.floor(y) * width + Math.floor(x)) + 3] / 255
    if (coverage < 0.085) return false
    if (gesture === 'press') {
      // A light crease on contact; strokes then follow the actual finger direction.
      moveX = 2.5 * this.density
      moveY = -5 * this.density
    }
    const distance = Math.hypot(moveX, moveY)
    if (!distance) return false
    const tx = moveX / distance
    const ty = moveY / distance
    const hover = gesture === 'hover'
    const radius = (hover ? 43 : 56) * this.density
    const impulse =
      Math.min(distance, 18 * this.density) *
      (hover ? 19 : 31) *
      Math.sqrt(coverage)
    const speedLimit = this.density * (hover ? 425 : 720)
    const left = Math.max(0, Math.ceil((x - radius) / this.step))
    const right = Math.min(this.cols - 1, Math.floor((x + radius) / this.step))
    const top = Math.max(0, Math.ceil((y - radius) / this.step))
    const bottom = Math.min(this.rows - 1, Math.floor((y + radius) / this.step))
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const px = (col * this.step - x) / radius
        const py = (row * this.step - y) / radius
        const along = px * tx + py * ty
        const across = (py * tx - px * ty) / 0.8
        const falloff = 1 - along * along - across * across
        if (falloff <= 0) continue
        const f = impulse * falloff ** 2
        const i = row * this.cols + col
        // The two sides of the stroke shear slightly differently as the grain folds.
        const vx = this.vx[i] + f * (tx - 0.22 * across * ty)
        const vy = this.vy[i] + f * (ty + 0.22 * across * tx)
        const limit = Math.min(1, speedLimit / (Math.hypot(vx, vy) || 1))
        this.vx[i] = vx * limit
        this.vy[i] = vy * limit
        this.active.add(i)
      }
    }
    return true
  }

  draw(seconds: number): boolean {
    if (!this.active.size) return false
    this.first.fill(this.cols)
    this.last.fill(-1)
    const omega = 14
    const decay = Math.exp(-omega * seconds)
    for (const i of this.active) {
      const cx = i % this.cols
      const cy = Math.floor(i / this.cols)
      for (
        let row = Math.max(0, cy - 1);
        row <= Math.min(this.rows - 2, cy);
        row++
      ) {
        this.first[row] = Math.min(this.first[row], Math.max(0, cx - 1))
        this.last[row] = Math.max(this.last[row], Math.min(this.cols - 2, cx))
      }
      // Exact critically damped response keeps the release independent of refresh rate.
      const ax = this.vx[i] + omega * this.dx[i]
      const ay = this.vy[i] + omega * this.dy[i]
      this.dx[i] = (this.dx[i] + seconds * ax) * decay
      this.dy[i] = (this.dy[i] + seconds * ay) * decay
      this.vx[i] = (this.vx[i] - omega * seconds * ax) * decay
      this.vy[i] = (this.vy[i] - omega * seconds * ay) * decay
      if (
        Math.abs(this.dx[i]) + Math.abs(this.dy[i]) < 0.025 &&
        Math.abs(this.vx[i]) + Math.abs(this.vy[i]) < 0.3
      ) {
        this.dx[i] = 0
        this.dy[i] = 0
        this.vx[i] = 0
        this.vy[i] = 0
        this.active.delete(i)
      }
    }
    for (let row = 0; row < this.last.length; row++) {
      if (this.last[row] < this.first[row]) continue
      const y = row * this.step
      const height = Math.min(this.step, this.source.height - y)
      for (let col = this.first[row]; col <= this.last[row]; col++) {
        this.paintCell(row, col, height)
      }
      const left = this.first[row] * this.step
      const right = Math.min(
        (this.last[row] + 1) * this.step,
        this.source.width
      )
      this.ctx.putImageData(this.strip, 0, y, left, 0, right - left, height)
    }
    return this.active.size > 0
  }

  private paintCell(row: number, col: number, height: number) {
    const { width, data } = this.source
    const step = this.step
    const x = col * step
    const y = row * step
    const end = Math.min(x + step, width)
    const i = row * this.cols + col
    const j = i + this.cols
    const output = this.strip.data
    for (let line = 0; line < height; line++) {
      const t = line / step
      let dx = this.dx[i] + (this.dx[j] - this.dx[i]) * t
      let dy = this.dy[i] + (this.dy[j] - this.dy[i]) * t
      const sx =
        (this.dx[i + 1] + (this.dx[j + 1] - this.dx[i + 1]) * t - dx) / step
      const sy =
        (this.dy[i + 1] + (this.dy[j + 1] - this.dy[i + 1]) * t - dy) / step
      for (let px = x; px < end; px++, dx += sx, dy += sy) {
        const dst = line * width + px
        if (Math.abs(dx) + Math.abs(dy) < 0.01) {
          this.stripWords[dst] = this.sourceWords[(y + line) * width + px]
          continue
        }
        const u = Math.max(0, Math.min(width - 1, px - dx))
        const v = Math.max(0, Math.min(this.source.height - 1, y + line - dy))
        const u0 = Math.floor(u)
        const v0 = Math.floor(v)
        const a = (v0 * width + u0) * 4
        const b = u0 + 1 < width ? a + 4 : a
        const stride = v0 + 1 < this.source.height ? width * 4 : 0
        const fx = u - u0
        const fy = v - v0
        // Alpha-weighted bilinear sampling carries both grain and the soft silhouette.
        const wa = (1 - fx) * (1 - fy) * data[a + 3]
        const wb = fx * (1 - fy) * data[b + 3]
        const wc = (1 - fx) * fy * data[a + stride + 3]
        const wd = fx * fy * data[b + stride + 3]
        const alpha = wa + wb + wc + wd
        const dest = 4 * dst
        if (alpha < 0.5) {
          this.stripWords[dst] = 0
          continue
        }
        const light =
          (1 +
            Math.max(
              -0.045,
              Math.min(0.045, (0.4 * dx - 0.6 * dy) / (190 * this.density))
            )) /
          alpha
        for (let c = 0; c < 3; c++) {
          output[dest + c] =
            light *
            (wa * data[a + c] +
              wb * data[b + c] +
              wc * data[a + stride + c] +
              wd * data[b + stride + c])
        }
        output[dest + 3] = alpha
      }
    }
  }
}
