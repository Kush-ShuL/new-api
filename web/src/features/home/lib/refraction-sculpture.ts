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
import {
  BufferGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  Vector3,
} from 'three'

type Knot = readonly [x: number, y: number, depth: number, radius: number]
type GlassStrand = {
  knots: Knot[]
  pivot: number
  twist: number
  phase: number
}

// Control points are framed in viewport fractions. Depth and radius are in scene units.
const paths: { pivot: number; points: Knot[] }[] = [
  {
    pivot: 0.17,
    points: [
      [0.17, -0.16, 0.1, 0.23],
      [0.115, 0.08, 0.2, 0.13],
      [0.07, 0.32, 0.45, 0.105],
      [0.083, 0.46, 0.7, 0.14],
      [0.166, 0.55, 0.95, 0.195],
      [0.205, 0.59, 1.04, 0.29],
      [0.235, 0.65, 0.85, 0.245],
    ],
  },
  {
    pivot: 0.46,
    points: [
      [0.19, 0.15, -0.15, 0.145],
      [0.246, 0.165, -0.35, 0.085],
      [0.355, 0.275, -0.6, 0.125],
      [0.445, 0.16, -0.3, 0.1],
      [0.586, 0.057, 0.25, 0.19],
      [0.75, -0.13, 0.5, 0.21],
    ],
  },
  {
    pivot: 0.5,
    points: [
      [-0.12, 0.76, 0.9, 0.42],
      [0.065, 0.955, 0.6, 0.17],
      [0.22, 0.926, 0.2, 0.115],
      [0.329, 0.89, -0.1, 0.21],
      [0.415, 0.777, -0.58, 0.092],
      [0.518, 0.757, -0.9, 0.11],
      [0.69, 0.682, -0.55, 0.18],
      [0.796, 0.523, -0.05, 0.075],
      [0.895, 0.285, 0.18, 0.108],
      [1.12, 0.175, 0.35, 0.165],
    ],
  },
  {
    pivot: 0.5,
    points: [
      [0.495, 0.762, -1.15, 0.061],
      [0.546, 0.802, -0.77, 0.09],
      [0.565, 0.851, -0.65, 0.059],
      [0.59, 0.936, -0.5, 0.126],
    ],
  },
  {
    pivot: 0.93,
    points: [
      [0.774, 0.754, -0.55, 0.13],
      [0.805, 0.695, -0.4, 0.078],
      [0.853, 0.526, -0.25, 0.065],
      [0.925, 0.467, -0.6, 0.09],
      [1.12, 0.56, -0.8, 0.147],
    ],
  },
  {
    pivot: 0.9,
    points: [
      [0.69, 1.34, 2.1, 0.78],
      [0.826, 1.01, 2.3, 0.53],
      [0.965, 0.79, 2.2, 0.46],
      [1.11, 0.55, 1.9, 0.62],
    ],
  },
]

const dropletSites: Knot[] = [
  [0.795, 0.29, 0.35, 0.16],
  [0.72, 0.79, -0.9, 0.17],
  [0.15, 0.65, -1.8, 0.09],
  [0.91, 0.11, -2.2, 0.062],
  [0.36, 0.62, -2.1, 0.055],
  [0.64, 0.125, -1.6, 0.046],
  [0.102, 0.16, -2.0, 0.044],
  [0.916, 0.87, -1.8, 0.082],
]

export const cameraDepth = 8
export const fieldOfView = 34
const halfAngle = Math.tan((fieldOfView * Math.PI) / 360)

export function makeRefractionComposition() {
  const variation = (span: number) => (Math.random() * 2 - 1) * span
  const vary = ([x, y, z, r]: Knot, drift: number): Knot => [
    x + variation(drift),
    y + variation(drift),
    z + variation(0.24),
    r * (1 + variation(0.18)),
  ]
  const lights: Knot[] = []
  // Perforated studio screens behind the glass give the transmitted light a visible pattern.
  const screens: [number, number, 'ring'?][] = [
    [0.12, 0.055],
    [0.3, 0.095],
    [0.56, 0.025],
    [0.88, 0.08],
    [0.055, 0.3],
    [0.96, 0.35],
    [0.15, 0.64, 'ring'],
    [0.065, 0.79],
    [0.48, 0.9],
    [0.76, 0.83],
    [0.9, 0.97],
  ]
  for (const [x, y, shape] of screens) {
    const row = shape !== 'ring'
    const count = row ? 4 + Math.floor(Math.random() * 9) : 1
    const depth = -2.7 + variation(0.6)
    const offset = variation(0.018)
    for (let i = 0; i < count; i++) {
      const radius = row ? 0.005 : 0.034
      const points = row ? 7 : 24
      for (let j = 0; j < points; j++) {
        const angle = (j / points) * Math.PI * 2
        lights.push([
          x + i * 0.0073 + radius * Math.cos(angle),
          y + offset + radius * 1.65 * Math.sin(angle),
          depth,
          (row ? 0.012 : 0.02) * (1 + variation(0.35)),
        ])
      }
    }
  }
  const strands: GlassStrand[] = paths.map(({ points, pivot }) => {
    const knots = points.map((p) => vary(p, 0.022))
    return {
      knots,
      pivot,
      twist: variation(0.85),
      phase: Math.random() * Math.PI * 2,
    }
  })
  // The hanging droplet branches from the lower sweep, including when the mobile layout reframes it.
  const lowerSweep = strands[2]
  const pendant = strands[3]
  const [x, y, z] = lowerSweep.knots[5]
  pendant.knots[0] = [x, y, z, 0.055]
  pendant.pivot = lowerSweep.pivot
  pendant.phase = lowerSweep.phase
  return {
    lights,
    strands,
    inclusions: Array.from({ length: 32 }, () => ({
      offset: new Vector3(variation(0.62), variation(0.55), variation(0.49)),
      radius: 0.018 + Math.random() ** 2 * 0.065,
    })),
    drops: dropletSites.map((p) => ({
      point: vary(p, 0.05),
      angle: variation(1.25),
      stretch: 1.15 + Math.random() * 0.62,
      phase: Math.random() * Math.PI * 2,
    })),
  }
}

export function framePoint([x, y, z]: Knot, aspect: number, pivot = x) {
  const halfHeight = (cameraDepth - z) * halfAngle
  return new Vector3(
    ((2 * pivot - 1) * aspect + 2 * (x - pivot) * Math.max(aspect, 0.91)) *
      halfHeight,
    (1 - 2 * y) * halfHeight,
    z
  )
}

export function sculptStrand(strand: GlassStrand, aspect: number) {
  const { knots, pivot, twist } = strand
  const curve = new CatmullRomCurve3(
    knots.map((p) => framePoint(p, aspect, pivot))
  )
  const rings = 144
  const sides = 32
  const frames = curve.computeFrenetFrames(rings, false)
  const length = curve.getLength()
  const size = Math.min(1, 0.52 + 0.4 * aspect)
  const positions = curve.getPoint(0).toArray()
  const indices: number[] = []
  const vertex = new Vector3()
  for (let i = 1; i < rings; i++) {
    const u = i / rings
    const t = curve.getUtoTmapping(u, u * length)
    const center = curve.getPoint(t)
    const at = t * (knots.length - 1)
    const k = Math.min(Math.floor(at), knots.length - 2)
    const f = at - k
    const radius =
      size *
      (knots[k][3] + (knots[k + 1][3] - knots[k][3]) * f * f * (3 - 2 * f))
    const cap = Math.min(1, (Math.min(u, 1 - u) * length) / radius)
    const width = radius * Math.sqrt(cap * (2 - cap))
    const roll = twist + 1.6 * t
    const cosRoll = Math.cos(roll)
    const sinRoll = Math.sin(roll)
    for (let j = 0; j < sides; j++) {
      const a = (2 * Math.PI * j) / sides
      const section =
        width *
        (1 +
          0.055 * Math.sin(3 * a + 8 * t + twist) +
          0.028 * Math.cos(5 * a - 11 * t))
      const x = section * Math.cos(a)
      const y = section * 0.75 * Math.sin(a)
      vertex
        .copy(center)
        .addScaledVector(frames.normals[i], x * cosRoll - y * sinRoll)
        .addScaledVector(frames.binormals[i], x * sinRoll + y * cosRoll)
      positions.push(vertex.x, vertex.y, vertex.z)
      const current = 1 + (i - 1) * sides + j
      const next = 1 + (i - 1) * sides + ((j + 1) % sides)
      if (i === 1) indices.push(0, next, current)
      if (i < rings - 1) {
        indices.push(
          current,
          next,
          current + sides,
          next,
          next + sides,
          current + sides
        )
      } else {
        indices.push(current, next, 1 + (rings - 1) * sides)
      }
    }
  }
  positions.push(...curve.getPoint(1).toArray())
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
