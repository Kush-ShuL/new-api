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
import { useTranslation } from 'react-i18next'

import { ImageUpload } from '@/components/image-upload'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { HOME_STYLES, type Appearance } from '@/lib/appearance'
import { uploadBackground } from '@/lib/upload-background'

export function AppearanceSettings(props: {
  value: Appearance
  onChange: (value: Appearance) => void
}) {
  const { t } = useTranslation()
  const appearance = props.value
  const canSetWallpaper = appearance.glassEnabled || appearance.homeTransparent
  const homeLabels = {
    original: t('Original'),
    solar: t('Solar system'),
    ribbon: t('Ribbons'),
    geometry: t('Geometry'),
    refraction: t('Refraction'),
  }
  let backgroundURL = appearance.background
  if (backgroundURL.startsWith('data:')) backgroundURL = ''
  if (backgroundURL.startsWith('/')) {
    backgroundURL = new URL(backgroundURL, window.location.origin).href
  }
  const update = (value: Partial<Appearance>) =>
    props.onChange({ ...appearance, ...value })
  return (
    <section className='space-y-5'>
      <fieldset className='space-y-3'>
        <legend className='text-sm font-medium'>{t('Homepage style')}</legend>
        <RadioGroup
          aria-label={t('Homepage style')}
          value={appearance.homeStyle}
          onValueChange={(homeStyle: Appearance['homeStyle']) =>
            update({ homeStyle })
          }
          className='grid-cols-2 gap-2 sm:grid-cols-3'
        >
          {HOME_STYLES.map((style) => (
            <Label
              key={style}
              htmlFor={`home-style-${style}`}
              className='hover:bg-muted/35 has-[[data-checked]]:border-primary/60 flex cursor-pointer gap-2 rounded-lg border px-3 py-3'
            >
              <RadioGroupItem id={`home-style-${style}`} value={style} />
              {homeLabels[style]}
            </Label>
          ))}
        </RadioGroup>
      </fieldset>
      <div className='flex items-center justify-between gap-3'>
        <Label htmlFor='home-transparent'>
          {t('Transparent homepage background')}
        </Label>
        <Switch
          id='home-transparent'
          checked={appearance.homeTransparent}
          onCheckedChange={(homeTransparent) => update({ homeTransparent })}
        />
      </div>
      <div className='flex items-center justify-between gap-3'>
        <Label htmlFor='home-glass'>{t('Apply site glass to homepage')}</Label>
        <Switch
          id='home-glass'
          checked={appearance.homeFollowGlass}
          onCheckedChange={(homeFollowGlass) => update({ homeFollowGlass })}
        />
      </div>
      <div className='flex items-center justify-between gap-3'>
        <Label htmlFor='experimental-glass'>
          {t('Frosted glass UI (experimental)')}
        </Label>
        <Switch
          id='experimental-glass'
          checked={appearance.glassEnabled}
          onCheckedChange={(glassEnabled) => update({ glassEnabled })}
        />
      </div>
      <div className='space-y-2'>
        <Label htmlFor='background-url'>{t('Background image URL')}</Label>
        <Input
          id='background-url'
          type='url'
          placeholder='https://example.com/background.webp'
          value={backgroundURL}
          disabled={!canSetWallpaper}
          onChange={(event) => update({ background: event.target.value })}
        />
      </div>
      <ImageUpload
        label={t('Upload background image')}
        value={appearance.background}
        maxBytes={100 * 1024 * 1024}
        disabled={!canSetWallpaper}
        onChange={(background) => update({ background })}
        onUpload={uploadBackground}
      />
      <p className='text-muted-foreground text-sm'>
        {t('Upload an image up to 100 MB, or use an image URL.')}
      </p>
      <div className='space-y-4'>
        <div className='space-y-3'>
          <Label htmlFor='background-opacity'>
            {t('Image opacity')}{' '}
            <span className='ml-auto tabular-nums'>
              {appearance.imageOpacity}%
            </span>
          </Label>
          <Slider
            id='background-opacity'
            aria-label={t('Image opacity')}
            min={0}
            max={100}
            value={[appearance.imageOpacity]}
            disabled={!canSetWallpaper}
            onValueChange={(value) =>
              update({
                imageOpacity: Number(Array.isArray(value) ? value[0] : value),
              })
            }
          />
        </div>
        <div className='space-y-3'>
          <Label htmlFor='background-mask'>
            {t('Mask strength')}{' '}
            <span className='ml-auto tabular-nums'>
              {appearance.maskOpacity}%
            </span>
          </Label>
          <Slider
            id='background-mask'
            aria-label={t('Mask strength')}
            min={0}
            max={100}
            value={[appearance.maskOpacity]}
            disabled={!canSetWallpaper}
            onValueChange={(value) =>
              update({
                maskOpacity: Number(Array.isArray(value) ? value[0] : value),
              })
            }
          />
        </div>
        <div className='space-y-3'>
          <Label htmlFor='surface-opacity'>
            {t('Panel opacity')}{' '}
            <span className='ml-auto tabular-nums'>
              {appearance.surfaceOpacity}%
            </span>
          </Label>
          <Slider
            id='surface-opacity'
            aria-label={t('Panel opacity')}
            min={0}
            max={100}
            value={[appearance.surfaceOpacity]}
            disabled={!appearance.glassEnabled}
            onValueChange={(value) =>
              update({
                surfaceOpacity: Number(Array.isArray(value) ? value[0] : value),
              })
            }
          />
        </div>
        <div className='space-y-3'>
          <Label htmlFor='glass-blur'>
            {t('Blur strength')}
            <span className='ml-auto tabular-nums'>
              {appearance.blurStrength} px
            </span>
          </Label>
          <Slider
            id='glass-blur'
            aria-label={t('Blur strength')}
            min={0}
            max={60}
            value={[appearance.blurStrength]}
            disabled={!appearance.glassEnabled}
            onValueChange={(value) =>
              update({
                blurStrength: Number(Array.isArray(value) ? value[0] : value),
              })
            }
          />
        </div>
      </div>
    </section>
  )
}
