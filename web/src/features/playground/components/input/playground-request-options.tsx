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
import { BracesIcon } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { JsonCodeEditor } from '@/components/json-code-editor'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

import type { ChatEndpoint } from '../../types'

type PlaygroundRequestOptionsProps = {
  disabled: boolean
  endpoint: ChatEndpoint
  stream: boolean
  draft: string
  invalid: boolean
  onEndpointChange: (endpoint: ChatEndpoint) => void
  onStreamChange: (stream: boolean) => void
  onDraftChange: (draft: string) => void
}

export function PlaygroundRequestOptions(props: PlaygroundRequestOptionsProps) {
  const { t } = useTranslation()
  const id = useId()
  const endpointLabels: Record<ChatEndpoint, string> = {
    'chat-completions': 'Chat Completions',
    responses: 'OpenAI Responses',
    messages: 'Anthropic Messages',
  }
  const endpoints = Object.entries(endpointLabels)

  return (
    <Collapsible defaultOpen={props.invalid} className='grid min-w-0 gap-2'>
      <div className='grid gap-3'>
        <div className='flex items-center justify-between gap-3'>
          <Label htmlFor={`${id}-endpoint`}>{t('Endpoint')}</Label>
          <Select
            value={props.endpoint}
            disabled={props.disabled}
            onValueChange={(value) => value && props.onEndpointChange(value)}
          >
            <SelectTrigger id={`${id}-endpoint`} size='sm'>
              <SelectValue>{endpointLabels[props.endpoint]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {endpoints.map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div className='flex items-center justify-between gap-3'>
          <Label htmlFor={`${id}-stream`}>{t('Streaming')}</Label>
          <Switch
            id={`${id}-stream`}
            size='sm'
            checked={props.stream}
            disabled={props.disabled}
            onCheckedChange={props.onStreamChange}
          />
        </div>
        <CollapsibleTrigger
          render={
            <Button
              type='button'
              size='sm'
              variant='ghost'
              className='-ms-2 justify-self-start'
            />
          }
        >
          <BracesIcon aria-hidden='true' />
          {t('Extra parameters')}
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className='pt-2'>
        <JsonCodeEditor
          ariaLabel={t('Extra parameters')}
          aria-invalid={props.invalid}
          value={props.draft}
          onChange={props.onDraftChange}
          placeholder='{}'
          disabled={props.disabled}
          heightClassName='h-28'
        />
      </CollapsibleContent>
      {props.invalid && (
        <p className='text-destructive px-1 pt-1 text-sm' role='alert'>
          {t('JSON must be an object')}
        </p>
      )}
    </Collapsible>
  )
}
