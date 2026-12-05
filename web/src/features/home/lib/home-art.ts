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

type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
type Point = [number, number]
type Cubic = [number, number, number, number, number, number]
type Dye = [number, number, number]

// Each stroke is anchored to an edge, leaving the middle clear at any aspect ratio.
function ribbon(
  corner: Corner,
  width: number,
  dyes: Dye[],
  start: Point,
  ...curves: Cubic[]
) {
  const points: Point[] = [start]
  let [x, y] = start
  for (const [bx, by, cx, cy, endX, endY] of curves) {
    for (let step = 1; step <= 36; step++) {
      const t = step / 36
      const u = 1 - t
      points.push([
        u ** 3 * x + 3 * u * u * t * bx + 3 * u * t * t * cx + t ** 3 * endX,
        u ** 3 * y + 3 * u * u * t * by + 3 * u * t * t * cy + t ** 3 * endY,
      ])
    }
    x = endX
    y = endY
  }
  return { corner, width, dyes, points, end: [x, y] as Point }
}

const charcoal: Dye[] = [[210, 3, 50]]
const ribbons = [
  ribbon(
    'top-left',
    24,
    charcoal,
    [-35, 252],
    [112, 273, 21, 57, 111, 64],
    [177, 72, 124, 240, 228, 206],
    [331, 171, 253, 65, 175, -42]
  ),
  ribbon(
    'bottom-right',
    25,
    charcoal,
    [-383, 28],
    [-470, -42, -426, -172, -351, -120],
    [-295, -86, -294, -14, -247, -44],
    [-191, -75, -304, -226, -211, -258],
    [-100, -297, 22, -108, -15, 30]
  ),
  ribbon(
    'bottom-right',
    23,
    charcoal,
    [-120, -174],
    [-86, -141, -58, -39, -70, 28]
  ),
  ribbon(
    'top-right',
    21,
    [
      [51, 93, 61],
      [145, 49, 43],
    ],
    [-142, 30],
    [-75, 23, -28, 46, 22, 75]
  ),
  ribbon(
    'top-right',
    21,
    [
      [5, 92, 59],
      [346, 61, 53],
      [270, 33, 47],
    ],
    [-308, 108],
    [-172, 48, -32, 130, -164, 230],
    [-102, 202, -47, 211, 21, 237]
  ),
  ribbon(
    'top-right',
    20,
    [
      [171, 88, 28],
      [205, 54, 43],
    ],
    [28, 132],
    [-63, 107, -87, 183, -18, 184],
    [12, 185, 33, 165, 50, 149]
  ),
  ribbon(
    'bottom-right',
    20,
    [
      [24, 98, 60],
      [48, 98, 60],
    ],
    [-198, -178],
    [-144, -205, -86, -203, -25, -182]
  ),
  ribbon(
    'bottom-right',
    19,
    [
      [33, 96, 62],
      [50, 94, 58],
    ],
    [-137, -146],
    [-109, -153, -68, -153, -42, -148]
  ),
  ribbon(
    'bottom-left',
    14,
    [
      [10, 94, 59],
      [33, 100, 63],
    ],
    [17, -107],
    [28, -119, 39, -133, 48, -143]
  ),
  ribbon(
    'bottom-left',
    15,
    [
      [10, 94, 58],
      [32, 96, 59],
    ],
    [28, -58],
    [40, -88, 56, -112, 87, -130]
  ),
  ribbon(
    'bottom-left',
    15,
    [
      [49, 96, 63],
      [164, 88, 33],
      [232, 49, 55],
    ],
    [48, -15],
    [82, -104, 130, -123, 158, -103],
    [208, -64, 154, -2, 147, -47],
    [145, -71, 191, -111, 228, -135]
  ),
  ribbon(
    'bottom-left',
    15,
    [
      [334, 55, 54],
      [242, 51, 57],
    ],
    [172, 17],
    [187, -29, 216, -67, 268, -96]
  ),
  ribbon(
    'bottom-left',
    16,
    [
      [345, 59, 53],
      [19, 86, 60],
    ],
    [86, 13],
    [119, -16, 144, -13, 159, 15]
  ),
  ribbon(
    'bottom-left',
    15,
    [
      [38, 99, 60],
      [51, 98, 62],
    ],
    [221, 18],
    [231, 3, 243, -10, 253, -22]
  ),
]

type ArtPointer = { x: number; y: number; strength: number; press: number }

function drawRibbons(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pointer: ArtPointer,
  portrait: boolean
) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const leftEdge = portrait ? -68 : 0
  const rightEdge = portrait ? w + 75 : w
  const topEdge = portrait ? -30 : 0
  const bottomEdge = portrait ? h + 22 : h
  for (const { corner, width, dyes, points, end } of ribbons) {
    const right = corner.endsWith('right')
    const bottom = corner.startsWith('bottom')
    const ox = right ? rightEdge : leftEdge
    const oy = bottom ? bottomEdge : topEdge
    const [x0, y0] = points[0]
    ctx.save()
    ctx.translate(ox, oy)
    ctx.beginPath()
    let weight = 0
    for (const [x, y] of points) {
      const dx = x + ox - pointer.x
      const dy = y + oy - pointer.y
      const influence =
        Math.max(0, 1 - (dx * dx + dy * dy) / 17000) ** 2 * pointer.strength
      weight = Math.max(weight, influence)
      const bend = influence * (0.66 + pointer.press * 0.9)
      ctx.lineTo(x + dx * bend, y + dy * bend - influence * 9)
    }
    const gradient = ctx.createLinearGradient(x0, y0, ...end)
    dyes.forEach(([hue, sat, light], index) => {
      gradient.addColorStop(
        index / Math.max(1, dyes.length - 1),
        `hsl(${hue + weight * (18 + pointer.press * 20)} ${sat}% ${light + weight * 5}%)`
      )
    })
    ctx.strokeStyle = gradient
    if (dyes === charcoal) ctx.globalAlpha = 0.22
    ctx.lineWidth = width
    ctx.stroke()
    ctx.restore()
  }
}

type Pigment = { image: HTMLImageElement; highlight: HTMLCanvasElement }

function drawPigment(
  ctx: CanvasRenderingContext2D,
  pigment: Pigment | undefined,
  x: number,
  y: number,
  width: number,
  rotation: number,
  pointer: ArtPointer
) {
  if (!pigment) return
  const height =
    (width * pigment.image.naturalHeight) / pigment.image.naturalWidth
  const dx = pointer.x - x
  const dy = pointer.y - y
  const distance = Math.hypot(dx / (width * 0.78), dy / (height * 0.78))
  const weight = Math.max(0, 1 - distance * distance) * pointer.strength
  const pull = weight * (0.19 + pointer.press * 0.2)
  ctx.save()
  ctx.translate(x + dx * pull, y + dy * pull - weight * 6)
  ctx.rotate(rotation + (dx / width) * pull)
  ctx.scale(1 + weight * (0.045 + pointer.press * 0.08), 1 + weight * 0.035)
  ctx.drawImage(pigment.image, -width / 2, -height / 2, width, height)
  if (weight > 0.001) {
    ctx.globalAlpha = weight * (0.7 + pointer.press * 0.3)
    ctx.drawImage(pigment.highlight, -width / 2, -height / 2, width, height)
  }
  ctx.restore()
}

export function mountHomeArt(
  canvas: HTMLCanvasElement,
  style: 'ribbon' | 'geometry'
) {
  const context = canvas.getContext('2d')
  if (!context) return
  const ctx = context
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const pointer: ArtPointer = { x: 0, y: 0, strength: 0, press: 0 }
  const target = { ...pointer }
  let unit = 1
  let density = 1
  let w = 0
  let h = 0
  let portrait = false
  let frame = 0
  let lastFrame = 0
  const textures: Pigment[] = []
  const events = new AbortController()
  const { signal } = events

  function draw(time: number) {
    frame = 0
    const ease = 1 - Math.exp(-Math.min(time - lastFrame, 40) / 66)
    lastFrame = time
    let moving = false
    for (const key of ['x', 'y', 'strength', 'press'] as const) {
      const delta = target[key] - pointer[key]
      if (Math.abs(delta) < 0.002) pointer[key] = target[key]
      else {
        pointer[key] += delta * ease
        moving = true
      }
    }
    ctx.setTransform(density * unit, 0, 0, density * unit, 0, 0)
    ctx.clearRect(0, 0, w + 1, h + 1)
    if (style === 'ribbon') {
      drawRibbons(ctx, w, h, pointer, portrait)
    } else {
      drawPigment(
        ctx,
        textures[0],
        w - (portrait ? 40 : 204),
        portrait ? 68 : 78,
        portrait ? 300 : 365,
        -0.08,
        pointer
      )
      drawPigment(
        ctx,
        textures[1],
        w - (portrait ? 42 : 127),
        h - (portrait ? 65 : 130),
        portrait ? 405 : 575,
        -0.04,
        pointer
      )
      drawPigment(
        ctx,
        textures[2],
        portrait ? -72 : -56,
        h * 0.32,
        portrait ? 222 : 262,
        0.42,
        pointer
      )
      drawPigment(
        ctx,
        textures[2],
        portrait ? -30 : -2,
        h - (portrait ? 16 : 31),
        portrait ? 195 : 236,
        2.22,
        pointer
      )
    }
    if (moving) schedule()
  }
  function schedule() {
    if (!frame && !document.hidden && w && h) {
      frame = requestAnimationFrame(draw)
    }
  }
  function resize() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    portrait = width < height
    unit = portrait
      ? Math.min(width / 450, height / 630)
      : Math.min(width / 855, height / 480)
    density = Math.min(
      window.devicePixelRatio || 1,
      2,
      Math.sqrt(3_000_000 / (width * height))
    )
    canvas.width = Math.round(width * density)
    canvas.height = Math.round(height * density)
    w = width / unit
    h = height / unit
    schedule()
  }
  function point(event: PointerEvent) {
    if (!event.isPrimary || reduced.matches) return
    target.x = event.offsetX / unit
    target.y = event.offsetY / unit
    if (!target.strength && pointer.strength < 0.01) {
      pointer.x = target.x
      pointer.y = target.y
    }
    target.strength = 1
    if (event.type === 'pointerdown') {
      target.press = 1
      pointer.press = Math.max(pointer.press, 0.5)
      pointer.strength = Math.max(pointer.strength, 0.7)
      canvas.setPointerCapture(event.pointerId)
    }
    if (event.type === 'pointerup') {
      target.press = 0
      if (event.pointerType !== 'mouse') target.strength = 0
    }
    schedule()
  }
  function release() {
    target.strength = 0
    target.press = 0
    schedule()
  }
  function resetMotion() {
    target.x = pointer.x
    target.y = pointer.y
    pointer.strength = 0
    pointer.press = 0
    release()
  }

  if (style === 'geometry') {
    for (const [index, url] of [coralUrl, tideUrl, petalUrl].entries()) {
      const image = new Image()
      image.addEventListener(
        'load',
        () => {
          // Tint once. Interaction only blends the two textures and moves the shape.
          const highlight = document.createElement('canvas')
          highlight.width = image.naturalWidth
          highlight.height = image.naturalHeight
          const tint = highlight.getContext('2d')
          if (tint) {
            tint.filter = 'hue-rotate(32deg) saturate(1.12)'
            tint.drawImage(image, 0, 0)
          }
          textures[index] = { image, highlight }
          schedule()
        },
        { once: true, signal }
      )
      image.src = url
    }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  canvas.addEventListener('pointermove', point, { signal })
  canvas.addEventListener('pointerdown', point, { signal })
  canvas.addEventListener('pointerup', point, { signal })
  canvas.addEventListener('pointerleave', release, { signal })
  canvas.addEventListener('pointercancel', release, { signal })
  reduced.addEventListener('change', resetMotion, { signal })
  document.addEventListener('visibilitychange', resetMotion, { signal })
  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
    events.abort()
  }
}
