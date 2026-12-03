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
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { handleServerError } from '@/lib/handle-server-error'

type ImageUploadProps = {
  label: string
  maxBytes: number
  disabled?: boolean
  renderTrigger?: (uploading: boolean) => ReactNode
  triggerClassName?: string
} & (
  | {
      multiple: true
      onSelectFiles: (files: File[]) => void
    }
  | {
      multiple?: false
      value: string
      onChange: (value: string) => void | Promise<void>
      onUpload?: (file: File) => Promise<string>
      onUploadingChange?: (uploading: boolean) => void
      preview?: ReactNode
      clearable?: boolean
    }
)

const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export function ImageUpload(props: ImageUploadProps) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const [uploading, setUploading] = useState(false)

  async function upload(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    const valid = files.filter(
      (file) => imageTypes.includes(file.type) && file.size <= props.maxBytes
    )
    if (valid.length < files.length) {
      const message =
        props.maxBytes >= 1024 * 1024
          ? t('Choose a PNG, JPEG, WebP, or GIF image up to {{size}} MB.', {
              size: props.maxBytes / (1024 * 1024),
            })
          : t(
              'Choose a PNG, JPEG, WebP, or GIF image smaller than {{size}} KB.',
              { size: Math.round(props.maxBytes / 1024) }
            )
      toast.error(message)
    }
    if (props.multiple) {
      if (valid.length) props.onSelectFiles(valid)
      return
    }
    const file = valid[0]
    if (!file) return
    if (props.onUpload) {
      setUploading(true)
      props.onUploadingChange?.(true)
      try {
        await props.onChange(await props.onUpload(file))
      } catch (error) {
        handleServerError(error, t('Failed to upload image'))
      } finally {
        setUploading(false)
        props.onUploadingChange?.(false)
      }
      return
    }
    const reader = new FileReader()
    reader.addEventListener(
      'load',
      () => props.onChange(String(reader.result)),
      { once: true }
    )
    reader.addEventListener(
      'error',
      () => toast.error(t('Failed to read image')),
      { once: true }
    )
    reader.readAsDataURL(file)
  }

  return (
    <div className='flex flex-wrap items-center gap-3'>
      <Input
        ref={input}
        id={id}
        type='file'
        accept={imageTypes.join(',')}
        multiple={props.multiple}
        className='hidden'
        disabled={props.disabled || uploading}
        onChange={(event) => void upload(event)}
        aria-label={props.label}
      />
      <Button
        type='button'
        variant='outline'
        className={props.triggerClassName}
        disabled={props.disabled || uploading}
        aria-label={props.renderTrigger ? props.label : undefined}
        aria-busy={uploading || undefined}
        aria-controls={id}
        onClick={() => input.current?.click()}
      >
        {props.renderTrigger?.(uploading)}
        {!props.multiple &&
          !props.renderTrigger &&
          props.value &&
          (props.preview ?? (
            <img
              src={props.value}
              alt=''
              className='size-7 rounded object-cover'
            />
          ))}
        {!props.renderTrigger && (uploading ? t('Uploading...') : props.label)}
      </Button>
      {!props.multiple && props.value && props.clearable !== false && (
        <Button
          type='button'
          variant='ghost'
          disabled={props.disabled || uploading}
          onClick={() => props.onChange('')}
        >
          {t('Clear')}
        </Button>
      )}
    </div>
  )
}
