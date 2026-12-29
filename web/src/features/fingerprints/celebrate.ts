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
export function celebrate() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const layer = document.createElement('div')
  layer.className = 'pointer-events-none fixed inset-0 z-[100] overflow-hidden'
  layer.setAttribute('aria-hidden', 'true')
  document.body.append(layer)
  const colors = ['#f59e0b', '#14b8a6', '#38bdf8', '#f43f5e', '#84cc16']
  for (let i = 0; i < 100; i++) {
    const piece = document.createElement('span')
    const dir = i % 2 ? 1 : -1
    piece.className = 'absolute h-3 w-1.5 rounded-xs'
    piece.style.backgroundColor = colors[i % colors.length]
    piece.style.left = dir === 1 ? '0' : '100%'
    piece.style.top = '72%'
    layer.append(piece)
    const distance = dir * (15 + Math.random() * 64)
    const lift = 30 + Math.random() * 56
    const spin = 360 + Math.random() * 720
    piece.animate(
      Array.from({ length: 25 }, (_, j) => {
        const t = j / 24
        const y = lift * (5 * t * t - 4.5 * t)
        return {
          transform: `translate(${distance * t}vw,${y}vh) rotate(${spin * t}deg) rotateY(${2 * spin * t}deg)`,
          opacity: Math.min(1, (1 - t) * 4),
        }
      }),
      {
        duration: 1600 + Math.random() * 600,
        delay: Math.random() * 140,
        fill: 'both',
      }
    )
  }
  window.setTimeout(() => layer.remove(), 2400)
}
