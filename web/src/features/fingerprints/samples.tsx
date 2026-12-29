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
import { Eraser, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SSE } from 'sse.js'

import { LoadingState } from '@/components/loading-state'
import { ModelIdentity } from '@/components/model-identity'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { getFreshAuthHeaders } from '@/lib/api'
import { formatNumber } from '@/lib/format'

import {
  path,
  running,
  targetKey,
  type Choice,
  type Frame,
  type Run,
  type Sample,
} from './api'
import { ModelArt } from './model-art'

export function SampleCard(props: {
  sample: Sample
  index: number
  busy: boolean
  retry: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const number = (v: number) => formatNumber(v, locale)
  const [offset, setOffset] = useState(0)
  const field = useRef<HTMLTextAreaElement>(null)
  const follow = useRef(true)
  const s = props.sample
  const label = number(props.index + 1)
  const visible = s.text.slice(offset)
  useEffect(() => {
    const el = field.current
    if (el && follow.current) el.scrollTop = el.scrollHeight
  }, [visible])
  const status = {
    queued: t('Waiting'),
    waiting: t('Waiting'),
    streaming: t('Streaming'),
    complete: t('Completed'),
    failed: t('Failed'),
  }
  return (
    <Card data-card-hover='false' className='min-w-0 gap-3 p-4'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='font-semibold'>
          {t('Prompt')} {label}
        </h3>
        <span className='text-muted-foreground text-xs'>
          {status[s.status]}
        </span>
      </div>
      <p
        className='h-28 overflow-y-auto text-sm leading-relaxed break-words whitespace-pre-wrap select-text'
        tabIndex={0}
        dir='auto'
      >
        {s.prompt}
      </p>
      <div className='flex items-center justify-between gap-1'>
        <span className='font-medium'>{t('Output')}</span>
        <div className='flex items-center gap-1'>
          {s.status === 'failed' && (
            <Button
              size='sm'
              variant='outline'
              disabled={props.busy}
              onClick={props.retry}
            >
              <RefreshCw />
              {t('Retry')}
            </Button>
          )}
          <Button
            size='sm'
            variant='ghost'
            disabled={!visible}
            onClick={() => {
              setOffset(s.text.length)
              follow.current = true
            }}
          >
            <Eraser />
            {t('Clear')}
          </Button>
        </div>
      </div>
      <Textarea
        ref={field}
        aria-label={`${t('Output')} ${label}`}
        readOnly
        value={visible}
        className='bg-background/25 field-sizing-fixed h-[clamp(9rem,24dvh,19rem)] resize-none rounded-xl leading-relaxed tabular-nums'
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 24
        }}
      />
      <dl className='flex flex-wrap justify-between gap-2'>
        {[
          [
            t('First token latency'),
            s.first_token_ms == null ? '—' : `${number(s.first_token_ms)} ms`,
          ],
          [t('Generation speed'), s.speed ? `${number(s.speed)} t/s` : '—'],
          [t('Number count'), `${number(s.count)} / ${number(s.expected)}`],
        ].map(([key, value]) => (
          <div key={key}>
            <dt className='text-muted-foreground text-xs'>{key}</dt>
            <dd className='mt-1 font-medium tabular-nums'>{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

export function Samples(props: {
  choices: Choice[]
  run: Run
  busy: boolean
  retry: (frame: Frame, index: number) => void
}) {
  const { t } = useTranslation()
  const [frames, setFrames] = useState<Frame[]>([])
  const [chosen, setChosen] = useState('')
  const id = props.run.task_id
  const active = running(props.run)
  useEffect(() => {
    let stopped = false
    let stream: SSE | undefined

    const connect = async () => {
      const headers = await getFreshAuthHeaders()
      if (stopped) return
      stream = new SSE(`${path}/stream/${encodeURIComponent(id)}`, {
        method: 'GET',
        headers: { ...headers, Accept: 'text/event-stream' },
        start: false,
        autoReconnect: active,
        reconnectDelay: 2500,
        maxRetries: 6,
      })
      stream.addEventListener('message', (event: MessageEvent<string>) => {
        if (stopped) return
        const data = JSON.parse(event.data) as {
          frames: Frame[] | null
          done: boolean
        }
        if (data.frames) setFrames(data.frames)
        if (data.done) stream?.close()
      })
      stream.stream()
    }
    void connect().catch(() => undefined)
    return () => {
      stopped = true
      stream?.close()
    }
  }, [id, active])
  const current = frames.find((f) => targetKey(f) === chosen) ?? frames.at(-1)
  if (!current) return active ? <LoadingState message={t('Waiting')} /> : null
  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap gap-2'>
        {frames.map((f) => {
          const choice = props.choices.find(
            (v) => targetKey(v) === targetKey(f)
          )
          return (
            <Button
              key={targetKey(f)}
              variant='outline'
              aria-pressed={f === current}
              className='aria-pressed:bg-primary/10 max-w-full'
              onClick={() => setChosen(targetKey(f))}
            >
              <ModelIdentity
                name={f.model}
                size={18}
                fallbackIcon={<ModelArt model={f.model} size={18} />}
              />
              <span className='text-muted-foreground truncate'>
                {choice?.channel ?? `#${f.channel_id}`}
              </span>
            </Button>
          )
        })}
      </div>
      <div className='grid min-w-0 gap-3 xl:grid-cols-3'>
        {current.samples.map((s, i) => (
          <SampleCard
            key={`${targetKey(current)}-${s.prompt}`}
            sample={s}
            index={i}
            busy={props.busy || active}
            retry={() => props.retry(current, i)}
          />
        ))}
      </div>
    </div>
  )
}
