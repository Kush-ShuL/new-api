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

import { ErrorState } from '@/components/error-state'
import { ModelIdentity } from '@/components/model-identity'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { api, getFreshAuthHeaders } from '@/lib/api'
import { formatNumber } from '@/lib/format'

import {
  path,
  running,
  targetKey,
  type Choice,
  type Frame,
  type Run,
  type Sample,
  type Target,
} from './api'
import { ModelArt } from './model-art'
import { FingerprintResults } from './results'

function RetryButton({
  busy,
  retry,
  index,
}: {
  busy: boolean
  retry: () => void | Promise<unknown>
  index?: number
}) {
  const { t, i18n } = useTranslation()
  const [retrying, setRetrying] = useState(false)
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  return (
    <Button
      size='sm'
      variant='outline'
      disabled={busy || retrying}
      onClick={async () => {
        setRetrying(true)
        try {
          await retry()
        } catch {
          // The API client shows the server error.
        } finally {
          setRetrying(false)
        }
      }}
    >
      <RefreshCw />
      {t('Retry')}
      {index != null && ` ${formatNumber(index + 1, locale)}`}
    </Button>
  )
}

export function SampleCard(props: {
  sample: Sample
  index: number
  busy: boolean
  retry: () => void | Promise<unknown>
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
        className='h-28 grow-2 overflow-y-auto text-sm leading-relaxed break-words whitespace-pre-wrap select-text'
        tabIndex={0}
        dir='auto'
      >
        {s.prompt || t('Waiting')}
      </p>
      <div className='flex items-center justify-between gap-1'>
        <span className='font-medium'>{t('Output')}</span>
        <div className='flex items-center gap-1'>
          {s.status === 'failed' && (
            <RetryButton
              busy={props.busy}
              retry={() => {
                setOffset(0)
                follow.current = true
                return props.retry()
              }}
            />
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
        className='bg-background/25 field-sizing-fixed h-36 max-h-none grow-3 resize-none rounded-xl leading-relaxed tabular-nums'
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
          [
            t('Number count'),
            s.expected ? `${number(s.count)} / ${number(s.expected)}` : '—',
          ],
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

type Snapshot = { version: number; frames: Frame[] | null; done: boolean }
type LiveFrame = Frame & { sourceId: string }
const blank: Sample = {
  status: 'queued',
  text: '',
  prompt: '',
  count: 0,
  first_token_ms: null,
  speed: 0,
  expected: 0,
}
const slots = ['first', 'second', 'third']

function useProbeStream(id: string, active: boolean) {
  const [frames, setFrames] = useState<LiveFrame[]>([])
  useEffect(() => {
    if (!id) return
    const url = `${path}/stream/${encodeURIComponent(id)}`
    const controller = new AbortController()
    let stream: SSE | undefined
    let timer: ReturnType<typeof setTimeout>
    let version = -1
    let done = false
    function accept(snapshot: Snapshot) {
      if (controller.signal.aborted || done || snapshot.version <= version) {
        return
      }
      version = snapshot.version
      done = snapshot.done
      const updates = snapshot.frames
      if (updates?.length) {
        setFrames((previous) => {
          const byTarget = new Map(previous.map((f) => [targetKey(f), f]))
          for (const f of updates) {
            byTarget.set(targetKey(f), { ...f, sourceId: id })
          }
          return [...byTarget.values()]
        })
      }
      if (done) {
        clearTimeout(timer)
        stream?.close()
      }
    }
    async function poll() {
      try {
        const response = await api.get<Snapshot>(url, {
          params: { snapshot: 1 },
          signal: controller.signal,
          skipErrorHandler: true,
        })
        if (response.status === 200) accept(response.data)
      } catch {
        // The next snapshot can resume a buffered or interrupted stream.
      }
      if (active && !done && !controller.signal.aborted) {
        clearTimeout(timer)
        timer = setTimeout(poll, 1000)
      }
    }
    async function connect() {
      const headers = await getFreshAuthHeaders()
      if (controller.signal.aborted || done) return
      stream = new SSE(url, {
        method: 'GET',
        headers: { ...headers, Accept: 'text/event-stream' },
        start: false,
      })
      stream.addEventListener('message', (event: MessageEvent<string>) => {
        accept(JSON.parse(event.data) as Snapshot)
        if (!done && !controller.signal.aborted) {
          clearTimeout(timer)
          timer = setTimeout(poll, 1500)
        }
      })
      stream.stream()
    }
    if (active) {
      timer = setTimeout(poll, 800)
      void connect().catch(() => undefined)
    } else void poll()
    return () => {
      controller.abort()
      clearTimeout(timer)
      stream?.close()
    }
  }, [id, active])
  return frames
}

export function Samples(props: {
  choices: Choice[]
  run: Run
  busy: boolean
  retry: (
    target: Target,
    index: number,
    sourceId: string
  ) => void | Promise<unknown>
}) {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState('')
  const { task_id: id, payload } = props.run
  const active = running(props.run)
  const frames = useProbeStream(id, active)
  if (!active) {
    const batch = props.run.result ?? props.run.state
    function retryButtons(target: Target) {
      const frame = frames.find((f) => targetKey(f) === targetKey(target))
      return frame?.samples.map((sample, index) =>
        sample.status === 'failed' ? (
          <RetryButton
            key={targetKey(target) + slots[index]}
            busy={props.busy}
            index={index}
            retry={() => props.retry(target, index, frame.sourceId)}
          />
        ) : null
      )
    }
    if (!batch?.reports?.length) {
      return (
        <ErrorState
          className='flex-1'
          title={t(props.run.error || 'No usable samples')}
          action={retryButtons(payload.targets[0])}
        />
      )
    }
    return (
      <FingerprintResults
        key={id}
        reports={batch.reports}
        bank={batch.bank}
        renderActions={retryButtons}
      />
    )
  }
  const first = payload.targets[0]
  const targets = payload.retry && frames.length ? frames : payload.targets
  const activeTarget = payload.retry ? first : (frames.at(-1) ?? first)
  const current =
    targets.find((f) => targetKey(f) === chosen) ?? frames.at(-1) ?? first
  const frame = frames.find((f) => targetKey(f) === targetKey(current))
  const retryIndex =
    payload.retry &&
    targetKey(first) === targetKey(current) &&
    frame?.sourceId !== id
      ? payload.retry.index
      : undefined
  return (
    <div className='flex min-w-0 flex-auto flex-col gap-3'>
      <div className='flex flex-wrap gap-2'>
        {targets.map((f) => {
          const choice = props.choices.find(
            (v) => targetKey(v) === targetKey(f)
          )
          return (
            <Button
              key={targetKey(f)}
              variant='outline'
              aria-pressed={targetKey(f) === targetKey(current)}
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
      <div className='grid min-w-0 flex-auto gap-3 md:grid-cols-3'>
        {slots.map((slot, i) => {
          const previous = frame?.samples[i]
          const sample =
            i === retryIndex
              ? {
                  ...blank,
                  prompt: previous?.prompt ?? '',
                  expected: previous?.expected ?? 0,
                }
              : (previous ?? blank)
          return (
            <SampleCard
              key={targetKey(current) + slot}
              sample={sample}
              index={i}
              busy={
                props.busy || targetKey(current) !== targetKey(activeTarget)
              }
              retry={() => props.retry(current, i, frame?.sourceId ?? id)}
            />
          )
        })}
      </div>
    </div>
  )
}
