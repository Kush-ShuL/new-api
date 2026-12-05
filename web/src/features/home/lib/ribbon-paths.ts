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
  // Uniform arc length keeps a wave moving at the same speed around tight bends.
  const distances = [0]
  for (let i = 1; i < points.length; i++) {
    distances.push(
      distances[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1]
        )
    )
  }
  const length = distances.at(-1) ?? 0
  const intervals = Math.max(2, Math.round(length / 6))
  const spacing = length / intervals
  let segment = 1
  const samples = Array.from({ length: intervals + 1 }, (_, i): Point => {
    const arc = Math.min(i * spacing, length)
    while (segment < points.length - 1 && distances[segment] < arc) segment++
    const a = points[segment - 1]
    const b = points[segment]
    const t =
      (arc - distances[segment - 1]) /
      (distances[segment] - distances[segment - 1])
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  })
  const nodes = samples.map(([px, py], i) => {
    const before = samples[Math.max(i - 1, 0)]
    const after = samples[Math.min(i + 1, intervals)]
    const tx = after[0] - before[0]
    const ty = after[1] - before[1]
    const magnitude = Math.hypot(tx, ty)
    return { x: px, y: py, nx: -ty / magnitude, ny: tx / magnitude }
  })
  return {
    corner,
    width,
    dyes,
    start,
    end: [x, y] as Point,
    nodes,
    spacing,
    muted: dyes === charcoal,
  }
}

const charcoal: Dye[] = [[210, 3, 50]]
export const ribbonPaths = [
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
