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
import { XIcon } from 'lucide-react'
import { useCallback, useId } from 'react'
import { useTranslation } from 'react-i18next'

import { ImageUpload } from '@/components/image-upload'
import { Button } from '@/components/ui/button'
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

import type { PlaygroundInputImage } from '../lib/playground-images'

const IMAGE_SIZES = ['1024x1024', '1536x1024', '1024x1536']

type PlaygroundImageSettingsProps = {
  prompt: string
  size: string
  customSize: string
  customSizeInvalid: boolean
  quality: string
  images: PlaygroundInputImage[]
  disabled: boolean
  onPromptChange: (value: string) => void
  onSizeChange: (value: string) => void
  onCustomSizeChange: (value: string) => void
  onQualityChange: (value: string) => void
  onAddImages: (files: File[]) => void
  onRemoveImage: (id: string) => void
}

function ReferenceImage(props: {
  file: File
  disabled: boolean
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const preview = useCallback(
    (node: HTMLImageElement | null) => {
      if (!node) return
      const url = URL.createObjectURL(props.file)
      node.src = url
      return () => URL.revokeObjectURL(url)
    },
    [props.file]
  )
  return (
    <li className='flex min-w-0 items-center gap-2'>
      <img
        ref={preview}
        alt=''
        className='size-10 shrink-0 rounded-md object-cover'
      />
      <span className='min-w-0 flex-1 truncate text-sm' title={props.file.name}>
        {props.file.name}
      </span>
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        disabled={props.disabled}
        aria-label={t('Remove {{value}}', { value: props.file.name })}
        onClick={props.onRemove}
      >
        <XIcon aria-hidden='true' />
      </Button>
    </li>
  )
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
        <Label id={`${id}-images`}>{t('Input Images')}</Label>
        <ImageUpload
          multiple
          onSelectFiles={props.onAddImages}
          label={t('Upload file')}
          maxBytes={50 * 1024 * 1024}
          disabled={props.disabled}
          triggerClassName='min-w-0 flex-1 justify-start'
        />
        {props.images.length > 0 && (
          <ol aria-labelledby={`${id}-images`} className='grid min-w-0 gap-2'>
            {props.images.map((image) => (
              <ReferenceImage
                key={image.id}
                file={image.file}
                disabled={props.disabled}
                onRemove={() => props.onRemoveImage(image.id)}
              />
            ))}
          </ol>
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
