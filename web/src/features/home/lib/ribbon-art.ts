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
import type { ArtPoint, ArtScene, ArtView } from './home-art'
import { ribbonPaths } from './ribbon-paths'

type Strand = ReturnType<typeof makeStrand>
type Contact = { strand: Strand; index: number }

function makeStrand(path: (typeof ribbonPaths)[number]) {
  return {
    path,
    x: 0,
    y: 0,
    ink: null as CanvasGradient | null,
    offset: new Float32Array(path.nodes.length),
    velocity: new Float32Array(path.nodes.length),
    active: false,
  }
}

export function createRibbonArt(ctx: CanvasRenderingContext2D): ArtScene {
  const strands = ribbonPaths.map(makeStrand)
  let view: ArtView
  let held:
    | (Contact & { start: ArtPoint; rest: number; target: number })
    | null = null

  function contactAt(x: number, y: number): Contact | null {
    // Test the painted line in stacking order, including its current deflection.
    for (let s = strands.length - 1; s >= 0; s--) {
      const strand = strands[s]
      const { nodes, width } = strand.path
      let nearest = (width / 2) ** 2
      let index = -1
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]
        const dx = node.x + strand.x + node.nx * strand.offset[i] - x
        const dy = node.y + strand.y + node.ny * strand.offset[i] - y
        const d2 = dx * dx + dy * dy
        if (d2 <= nearest) {
          nearest = d2
          index = i
        }
      }
      if (index >= 0) return { strand, index }
    }
    return null
  }

  // Transverse waves couple neighboring samples along this ribbon only.
  function advance(strand: Strand, dt: number) {
    const { offset, velocity, path } = strand
    const grab = held?.strand === strand ? held : null
    const tension = (185 / path.spacing) ** 2
    const steps = Math.max(1, Math.ceil(dt * 120))
    const step = dt / steps
    const drag = Math.exp(-8.5 * step)
    for (let k = 0; k < steps; k++) {
      for (let i = 0; i < offset.length; i++) {
        const before = offset[Math.max(0, i - 1)]
        const after = offset[Math.min(offset.length - 1, i + 1)]
        let force = tension * (before + after - 2 * offset[i]) - 56 * offset[i]
        if (grab) {
          const distance = ((i - grab.index) * path.spacing) / 24
          const weight = Math.max(0, 1 - distance * distance) ** 2
          force += weight * (640 * (grab.target - offset[i]) - 22 * velocity[i])
        }
        velocity[i] = (velocity[i] + step * force) * drag
      }
      for (let i = 0; i < offset.length; i++) offset[i] += step * velocity[i]
    }
    let amplitude = 0
    let speed = 0
    for (let i = 0; i < offset.length; i++) {
      amplitude = Math.max(amplitude, Math.abs(offset[i]))
      speed = Math.max(speed, Math.abs(velocity[i]))
    }
    strand.active = speed > 0.18 || (!grab && amplitude > 0.035)
    if (!strand.active && !grab) {
      offset.fill(0)
      velocity.fill(0)
    }
  }

  return {
    resize(next) {
      view = next
      held = null
      for (const strand of strands) {
        const { corner, start, end, dyes } = strand.path
        strand.x = corner.endsWith('right') ? view.width : 0
        strand.y = corner.startsWith('bottom') ? view.height : 0
        if (view.portrait) {
          strand.x += corner.endsWith('right') ? 75 : -68
          strand.y += corner.startsWith('bottom') ? 22 : -30
        }
        const gradient = ctx.createLinearGradient(
          start[0] + strand.x,
          start[1] + strand.y,
          end[0] + strand.x,
          end[1] + strand.y
        )
        dyes.forEach(([h, s, l], index) =>
          gradient.addColorStop(
            index / Math.max(1, dyes.length - 1),
            `hsl(${h} ${s}% ${l}%)`
          )
        )
        strand.ink = gradient
        strand.offset.fill(0)
        strand.velocity.fill(0)
        strand.active = false
      }
    },
    input(from, to, gesture) {
      if (gesture === 'press') {
        const hit = contactAt(to.x, to.y)
        if (!hit) return false
        const rest = hit.strand.offset[hit.index]
        held = { ...hit, start: to, rest, target: rest + 3 }
        hit.strand.active = true
        return true
      }
      if (held) {
        const { nx, ny } = held.strand.path.nodes[held.index]
        const pull = (to.x - held.start.x) * nx + (to.y - held.start.y) * ny
        held.target = held.rest + 32 * Math.tanh((pull + 3) / 32)
        held.strand.active = true
        return true
      }
      const dx = to.x - from.x
      const dy = to.y - from.y
      const length = Math.hypot(dx, dy)
      if (!length) return false
      const samples = Math.min(96, Math.ceil(length / 6))
      let affected = false
      for (let k = 1; k <= samples; k++) {
        const hit = contactAt(
          from.x + (dx * k) / samples,
          from.y + (dy * k) / samples
        )
        if (!hit) continue
        const { strand, index } = hit
        const { nx, ny } = strand.path.nodes[index]
        const impulse = (27 * (dx * nx + dy * ny)) / samples
        for (
          let i = Math.max(0, index - 4);
          i <= Math.min(strand.offset.length - 1, index + 4);
          i++
        ) {
          const weight = Math.max(0, 1 - ((i - index) / 4) ** 2) ** 2
          strand.velocity[i] = Math.min(
            510,
            Math.max(-510, strand.velocity[i] + impulse * weight)
          )
        }
        strand.active = true
        affected = true
      }
      return affected
    },
    release() {
      if (held) held.strand.active = true
      held = null
    },
    reset() {
      held = null
      for (const strand of strands) {
        strand.offset.fill(0)
        strand.velocity.fill(0)
        strand.active = false
      }
    },
    draw(dt) {
      if (!view) return false
      const scale = view.unit * view.density
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, view.width + 1, view.height + 1)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      let moving = false
      for (const strand of strands) {
        if (strand.active) advance(strand, dt)
        const { nodes, width, muted } = strand.path
        ctx.beginPath()
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i]
          ctx.lineTo(
            node.x + strand.x + node.nx * strand.offset[i],
            node.y + strand.y + node.ny * strand.offset[i]
          )
        }
        ctx.lineWidth = width
        ctx.globalAlpha = muted ? 0.22 : 1
        ctx.strokeStyle = strand.ink ?? 'transparent'
        ctx.stroke()
        if (!muted && (strand.active || held?.strand === strand)) {
          // A narrow reflection opens where the ribbon bends and travels with the fold.
          ctx.beginPath()
          for (const side of [0, 1]) {
            for (let k = 0; k < nodes.length; k++) {
              const i = side === 0 ? k : nodes.length - 1 - k
              const node = nodes[i]
              const lift = Math.min(1, Math.abs(strand.offset[i]) / 19)
              const edge =
                strand.offset[i] - width * (0.29 - side * lift * 0.14)
              ctx.lineTo(
                node.x + strand.x + node.nx * edge,
                node.y + strand.y + node.ny * edge
              )
            }
          }
          ctx.fillStyle = 'rgb(255 246 225 / 22%)'
          ctx.fill()
        }
        moving ||= strand.active
      }
      ctx.globalAlpha = 1
      return moving
    },
  }
}
