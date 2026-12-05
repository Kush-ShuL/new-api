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
import { lazy, Suspense, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { useSystemConfigStore } from '@/stores/system-config-store'

import { mountHomeArt } from '../lib/home-art'
import { HomeActions } from './home-actions'

const RefractionCanvas = lazy(() => import('./refraction-canvas'))

export default function ArtHome({
  style,
  isAuthenticated,
}: {
  style: 'ribbon' | 'geometry' | 'refraction'
  isAuthenticated: boolean
}) {
  const { t } = useTranslation()
  const siteName =
    useSystemConfigStore((state) => state.config.systemName) || 'New API'
  const titleBreak = siteName.search(/[·・|]/u) + 1
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (canvas.current && style !== 'refraction') {
      return mountHomeArt(canvas.current, style)
    }
  }, [style])
  return (
    <main className='art-home'>
      <div className='home-scene-glass' aria-hidden='true' />
      {style === 'refraction' ? (
        <Suspense fallback={null}>
          <RefractionCanvas />
        </Suspense>
      ) : (
        <canvas ref={canvas} className='art-home-canvas' aria-hidden='true' />
      )}
      <div className='art-home-copy'>
        <h1 aria-label={siteName}>
          {titleBreak > 0 && (
            <span>
              {siteName.slice(
                0,
                style === 'refraction' ? titleBreak - 1 : titleBreak
              )}
            </span>
          )}
          <span>{siteName.slice(titleBreak)}</span>
        </h1>
        <p>{t('Every model. One connection.')}</p>
        <div className='art-home-actions'>
          <HomeActions isAuthenticated={isAuthenticated} />
        </div>
      </div>
    </main>
  )
}
