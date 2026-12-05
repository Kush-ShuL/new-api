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
type Grip = Contact & { start: ArtPoint; initial: ArtPoint; reach: number }

function gripWeight(grip: Grip, index: number) {
  const distance =
    ((index - grip.index) * grip.strand.path.spacing) / grip.reach
  return Math.max(0, 1 - distance * distance) ** 2
}

function makeStrand(path: (typeof ribbonPaths)[number]) {
  return {
    path,
    x: 0,
    y: 0,
    ink: null as CanvasGradient | null,
    nodes: path.nodes.map(({ x, y }) => ({ x, y, dx: 0, dy: 0, vx: 0, vy: 0 })),
    active: false,
  }
}

function settle(strand: Strand) {
  for (const node of strand.nodes) {
    node.dx = 0
    node.dy = 0
    node.vx = 0
    node.vy = 0
  }
  strand.active = false
}

export function createRibbonArt(ctx: CanvasRenderingContext2D): ArtScene {
  const strands = ribbonPaths.map(makeStrand)
  let view: ArtView
  let held: Grip | null = null

  function contactAt(x: number, y: number): Contact | null {
    // Test the painted line in stacking order, including its current deflection.
    for (let s = strands.length - 1; s >= 0; s--) {
      const strand = strands[s]
      const nodes = strand.nodes
      let nearest = (strand.path.width / 2) ** 2
      let index = -1
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]
        const dx = node.x + strand.x + node.dx - x
        const dy = node.y + strand.y + node.dy - y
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

  // Tension travels along the strand; the painted contact follows the pointer in 2D.
  function advance(strand: Strand, dt: number) {
    const { nodes, path } = strand
    const grab = held?.strand === strand ? held : null
    const pin = grab && nodes[grab.index]
    const tension = (185 / path.spacing) ** 2
    const steps = Math.max(1, Math.ceil(dt * 120))
    const step = dt / steps
    const drag = Math.exp(-8.5 * step)
    for (let k = 0; k < steps; k++) {
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]
        if (node === pin) continue
        const before = nodes[Math.max(0, i - 1)]
        const after = nodes[Math.min(nodes.length - 1, i + 1)]
        let fx = tension * (before.dx + after.dx - 2 * node.dx) - 56 * node.dx
        let fy = tension * (before.dy + after.dy - 2 * node.dy) - 56 * node.dy
        if (grab && pin) {
          const weight = gripWeight(grab, i)
          fx += weight * (450 * (pin.dx * weight - node.dx) - 22 * node.vx)
          fy += weight * (450 * (pin.dy * weight - node.dy) - 22 * node.vy)
        }
        node.vx = (node.vx + step * fx) * drag
        node.vy = (node.vy + step * fy) * drag
      }
      for (const node of nodes) {
        node.dx += step * node.vx
        node.dy += step * node.vy
      }
    }
    let amplitude = 0
    let speed = 0
    for (const node of nodes) {
      amplitude = Math.max(amplitude, Math.abs(node.dx), Math.abs(node.dy))
      speed = Math.max(speed, Math.abs(node.vx), Math.abs(node.vy))
    }
    strand.active = speed > 0.18 || (!grab && amplitude > 0.035)
    if (!strand.active && !grab) settle(strand)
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
        settle(strand)
      }
    },
    input(from, to, gesture) {
      if (gesture === 'press') {
        const hit = contactAt(to.x, to.y)
        if (!hit) return false
        const node = hit.strand.nodes[hit.index]
        node.vx = 0
        node.vy = 0
        held = {
          ...hit,
          start: to,
          initial: { x: node.dx, y: node.dy },
          reach: 28,
        }
        hit.strand.active = true
        return true
      }
      if (held) {
        const { nodes } = held.strand
        const pin = nodes[held.index]
        const pullX = to.x - held.start.x
        const pullY = to.y - held.start.y
        const shiftX = held.initial.x + pullX - pin.dx
        const shiftY = held.initial.y + pullY - pin.dy
        held.reach = 28 + 1.7 * Math.hypot(pullX, pullY)
        for (let i = 0; i < nodes.length; i++) {
          const weight = gripWeight(held, i)
          nodes[i].dx += shiftX * weight
          nodes[i].dy += shiftY * weight
        }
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
        for (
          let i = Math.max(0, index - 4);
          i <= Math.min(strand.nodes.length - 1, index + 4);
          i++
        ) {
          const weight = Math.max(0, 1 - ((i - index) / 4) ** 2) ** 2
          const node = strand.nodes[i]
          const vx = node.vx + (27 * dx * weight) / samples
          const vy = node.vy + (27 * dy * weight) / samples
          const limit = Math.min(1, 510 / (Math.hypot(vx, vy) || 1))
          node.vx = vx * limit
          node.vy = vy * limit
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
      for (const strand of strands) settle(strand)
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
        const { width, muted } = strand.path
        ctx.beginPath()
        for (const node of strand.nodes) {
          ctx.lineTo(node.x + strand.x + node.dx, node.y + strand.y + node.dy)
        }
        ctx.lineWidth = width
        ctx.globalAlpha = muted ? 0.22 : 1
        ctx.strokeStyle = strand.ink ?? 'transparent'
        ctx.stroke()
        moving ||= strand.active
      }
      ctx.globalAlpha = 1
      return moving
    },
  }
}
