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
import { Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

import type { ProbeOptions } from './api'
import { efforts, formats, storageKey, tiers } from './options'

export function Parameters(props: {
  value: ProbeOptions
  onSave: (value: ProbeOptions) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(props.value)
  const fields = [
    {
      key: 'format',
      name: t('Request format'),
      values: ['', ...Object.keys(formats)],
    },
    { key: 'effort', name: t('Reasoning effort'), values: efforts },
    { key: 'tier', name: t('Service tier'), values: tiers },
  ] as const
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) setDraft(props.value)
        setOpen(v)
      }}
      title={t('Settings')}
      contentClassName='sm:max-w-md'
      bodyClassName='grid gap-4'
      trigger={
        <Button variant='outline'>
          <Settings2 />
          {t('Settings')}
        </Button>
      }
      footer={
        <Button
          onClick={() => {
            localStorage.setItem(storageKey, JSON.stringify(draft))
            props.onSave(draft)
            setOpen(false)
          }}
        >
          {t('Save')}
        </Button>
      }
    >
      {fields.map((field) => {
        const items = field.values.map((v) => ({
          value: v,
          label: v ? (formats[v] ?? v) : t('Automatic'),
        }))
        return (
          <div
            key={field.key}
            className='grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] items-center gap-3'
          >
            <Label htmlFor={field.key}>{field.name}</Label>
            <Select
              items={items}
              value={draft[field.key]}
              onValueChange={(v) => {
                if (v != null) setDraft({ ...draft, [field.key]: v })
              }}
            >
              <SelectTrigger id={field.key} className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem value={item.value} key={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )
      })}
      <div className='flex items-center justify-between'>
        <Label htmlFor='fp-stream'>{t('Streaming')}</Label>
        <Switch
          id='fp-stream'
          checked={draft.stream}
          onCheckedChange={(stream) => setDraft({ ...draft, stream })}
        />
      </div>
    </Dialog>
  )
}
