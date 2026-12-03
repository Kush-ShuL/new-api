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
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

export function ImageGenerationCanvas() {
  const { t } = useTranslation()
  const surface = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = surface.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let lastDraw = 0
    let width = 0
    let height = 0
    let colors: string[] = []

    function draw(time: number) {
      if (!canvas || !ctx) return
      ctx.clearRect(0, 0, width, height)
      const waveHeight = Math.min(height * 0.24, width * 0.17, 155)
      for (const [layer, color] of colors.entries()) {
        const phase = layer * 2.2
        const points = Array.from({ length: 65 }, (_, index) => {
          const u = index / 64
          const twist = u * 6.4 - time * 0.56 + phase
          const envelope = Math.sin(Math.PI * u)
          return {
            x: u * width,
            y:
              height * 0.47 +
              waveHeight *
                (0.53 * Math.sin(u * 6.6 + time * 0.42 + phase) +
                  0.22 * Math.sin(u * 11 - time * 0.31)),
            spread: waveHeight * (0.16 + 0.61 * envelope) * Math.sin(twist),
            fold: waveHeight * 0.24 * envelope * Math.cos(twist),
          }
        })
        ctx.fillStyle = color
        ctx.strokeStyle = color
        // Shade across the twisting surface so the reflection travels with its fold.
        const reflection = 0.32 + 0.16 * Math.sin(time * 0.38 + phase)
        for (let strip = 0; strip < 32; strip++) {
          const near = strip / 32
          const far = (strip + 1) / 32
          const nearArch = Math.sin(near * Math.PI)
          const farArch = Math.sin(far * Math.PI)
          ctx.beginPath()
          for (const point of points) {
            ctx.lineTo(
              point.x,
              point.y + (2 * near - 1) * point.spread + nearArch * point.fold
            )
          }
          for (let i = points.length - 1; i >= 0; i--) {
            const point = points[i]
            ctx.lineTo(
              point.x,
              point.y + (2 * far - 1) * point.spread + farArch * point.fold
            )
          }
          const sheen = Math.exp(-(((near - reflection) / 0.14) ** 2))
          ctx.globalAlpha = 0.1 + 0.62 * sheen + 0.22 * (1 - nearArch)
          ctx.fill()
        }
        for (const v of [0, reflection, 1]) {
          const arch = Math.sin(v * Math.PI)
          ctx.beginPath()
          for (const point of points) {
            ctx.lineTo(
              point.x,
              point.y + (2 * v - 1) * point.spread + arch * point.fold
            )
          }
          ctx.globalAlpha = 0.12
          ctx.lineWidth = 7
          ctx.stroke()
          ctx.globalAlpha = 0.68
          ctx.lineWidth = 1.3
          ctx.stroke()
        }
      }
      ctx.globalAlpha = 1
    }

    function animate(now: number) {
      if (now - lastDraw >= 1000 / 30) {
        draw(now / 1000)
        lastDraw = now
      }
      frame = requestAnimationFrame(animate)
    }

    function refresh() {
      if (!canvas || !ctx) return
      cancelAnimationFrame(frame)
      if (document.hidden) return
      width = canvas.clientWidth
      height = canvas.clientHeight
      if (!width || !height) return
      const scale = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      const style = getComputedStyle(canvas)
      colors = [style.color, style.borderTopColor]
      draw(reducedMotion.matches ? 0 : performance.now() / 1000)
      if (!reducedMotion.matches) frame = requestAnimationFrame(animate)
    }

    const resize = new ResizeObserver(refresh)
    resize.observe(canvas)
    const theme = new MutationObserver(refresh)
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    })
    theme.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme-preset', 'style'],
    })
    reducedMotion.addEventListener('change', refresh)
    document.addEventListener('visibilitychange', refresh)
    refresh()
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      theme.disconnect()
      reducedMotion.removeEventListener('change', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return (
    <div
      role='status'
      className='relative grid min-h-48 flex-1 place-items-center overflow-hidden'
    >
      <canvas
        ref={surface}
        aria-hidden='true'
        className='text-primary border-chart-2 pointer-events-none absolute inset-0 size-full mask-x-from-70%'
      />
      <span className='text-muted-foreground absolute inset-x-0 bottom-[12%] text-center text-sm'>
        {t('Generating...')}
      </span>
    </div>
  )
}
