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
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { ImageUpload } from '@/components/image-upload'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

export type PlaygroundInputImage = { file: File; preview: string }

const IMAGE_SIZES = ['1024x1024', '1536x1024', '1024x1536']

type PlaygroundImageSettingsProps = {
  prompt: string
  size: string
  customSize: string
  customSizeInvalid: boolean
  quality: string
  inputImage: PlaygroundInputImage | null
  disabled: boolean
  onPromptChange: (value: string) => void
  onSizeChange: (value: string) => void
  onCustomSizeChange: (value: string) => void
  onQualityChange: (value: string) => void
  onImageChange: (value: PlaygroundInputImage | null) => void
}

export function PlaygroundImageSettings(props: PlaygroundImageSettingsProps) {
  const { t } = useTranslation()
  const id = useId()
  const sizes = [
    { value: 'default', label: t('Auto') },
    ...IMAGE_SIZES.map((value) => ({
      value,
      label: value.replace('x', ' × '),
    })),
    { value: 'custom', label: t('Custom') },
  ]
  const qualities = [
    { value: 'default', label: t('Auto') },
    { value: 'low', label: t('Low') },
    { value: 'medium', label: t('Medium') },
    { value: 'high', label: t('High') },
  ]

  return (
    <>
      <div className='grid gap-2'>
        <Label htmlFor={`${id}-prompt`}>{t('Prompt')}</Label>
        <Textarea
          id={`${id}-prompt`}
          className='min-h-28 @3xl/content:min-h-36'
          rows={5}
          value={props.prompt}
          onChange={(event) => props.onPromptChange(event.target.value)}
          disabled={props.disabled}
        />
      </div>
      <div className='grid gap-2'>
        <Label>{t('Input Images')}</Label>
        <ImageUpload
          value={props.inputImage?.preview ?? ''}
          onChange={(preview) => {
            if (!preview) props.onImageChange(null)
          }}
          onUpload={(file) => {
            const preview = URL.createObjectURL(file)
            props.onImageChange({ file, preview })
            return Promise.resolve(preview)
          }}
          label={t('Upload file')}
          maxBytes={50 * 1024 * 1024}
          disabled={props.disabled}
          triggerClassName='min-w-0 flex-1 justify-start'
        />
        {props.inputImage && (
          <span
            className='text-muted-foreground truncate text-sm'
            title={props.inputImage.file.name}
          >
            {props.inputImage.file.name}
          </span>
        )}
      </div>
      <div className='grid min-w-0 grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-3'>
        <div className='grid min-w-0 gap-2'>
          <Label htmlFor={`${id}-size`}>{t('Image size')}</Label>
          <Select
            value={props.size}
            items={sizes}
            disabled={props.disabled}
            onValueChange={(value) => value && props.onSizeChange(value)}
          >
            <SelectTrigger id={`${id}-size`} className='w-full min-w-0'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {sizes.map((size) => (
                  <SelectItem key={size.value} value={size.value}>
                    {size.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div className='grid min-w-0 gap-2'>
          <Label htmlFor={`${id}-quality`}>{t('Image quality')}</Label>
          <Select
            value={props.quality}
            items={qualities}
            disabled={props.disabled}
            onValueChange={(value) => value && props.onQualityChange(value)}
          >
            <SelectTrigger id={`${id}-quality`} className='w-full min-w-0'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {qualities.map((quality) => (
                  <SelectItem key={quality.value} value={quality.value}>
                    {quality.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>
      {props.size === 'custom' && (
        <div className='grid gap-2'>
          <Input
            aria-label={t('Image size')}
            aria-invalid={props.customSizeInvalid}
            placeholder='2048 × 2048'
            value={props.customSize}
            disabled={props.disabled}
            onChange={(event) => props.onCustomSizeChange(event.target.value)}
          />
          {props.customSizeInvalid && (
            <p role='alert' className='text-destructive text-sm'>
              {t('Enter image width and height, such as 2048 × 2048.')}
            </p>
          )}
        </div>
      )}
    </>
  )
}
