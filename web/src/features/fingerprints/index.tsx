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
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  CheckCircle2,
  CircleX,
  History,
  Clock3,
  Play,
  Save,
  ListChecks,
} from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatPercent, formatTimestamp } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  fetchDashboard,
  running,
  submitPlan,
  targetKey,
  verdictOf,
  type Run,
} from './api'
import { celebrate } from './celebrate'
import { ModelArtwork, ModelArt } from './model-art'
import { ModelList } from './model-list'
import { loadOptions } from './options'
import { Parameters } from './parameters'
import { FingerprintResults } from './results'
import { Samples } from './samples'

export function Fingerprints({ mode }: { mode: 'manual' | 'schedule' }) {
  const scheduling = mode === 'schedule'
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [draft, setDraft] = useState<string[]>()
  const [hours, setHours] = useState<number>()
  const [past, setPast] = useState<string>()
  const [options, setOptions] = useState(loadOptions)
  const submitted = useRef('')
  const query = useQuery({
    queryKey: ['model-fingerprints'],
    queryFn: fetchDashboard,
    refetchInterval: (q) => (running(q.state.data?.runs[0]) ? 2000 : 60000),
  })
  const data = query.data
  const runs = data?.runs ?? []
  const busy = running(runs[0])
  const current =
    scheduling || past === ''
      ? undefined
      : (runs.find((r) => r.task_id === past) ??
        (busy || past ? runs[0] : undefined))
  const batch = current?.result || current?.state
  const schedule = data?.schedule
  const saved = scheduling ? (schedule?.targets.map(targetKey) ?? []) : []
  const selected = draft ?? saved
  const period = hours ?? schedule?.hours ?? 0
  const choices = data?.choices ?? []
  const icons = Object.fromEntries(
    choices
      .filter((c) => c.icon)
      .map((c) => [c.model.toLowerCase(), c.icon ?? ''])
  )
  const format = scheduling ? '' : options.format
  const targets = choices
    .filter(
      (c) =>
        selected.includes(targetKey(c)) &&
        (!format || (c.formats ?? [c.endpoint]).includes(format))
    )
    .map(({ model, channel_id }) => ({ model, channel_id }))
  const invalid = !targets.length || targets.length !== selected.length
  const dirty =
    period !== schedule?.hours ||
    selected.length !== saved.length ||
    selected.some((k) => !saved.includes(k))
  const periods = [0, 1, 6, 12, 24, 168].map((value) => ({
    value,
    label: value
      ? t('Every {{hours}} hours', { hours: formatNumber(value, locale) })
      : t('Manual only'),
  }))
  const action = useMutation({
    mutationFn: submitPlan,
    onSuccess: async (result, v) => {
      if (v.action === 'run') {
        submitted.current = result.data
        setPast(result.data)
      } else toast.success(t('Schedule saved'))
      await query.refetch()
    },
  })
  useEffect(() => {
    if (!current || current.task_id !== submitted.current) return
    if (
      batch?.reports?.some(
        (r) =>
          r.decision === 'scored' &&
          verdictOf(r.consistency, r.matches?.[0]?.probability) === 'match'
      )
    ) {
      submitted.current = ''
      celebrate()
    }
  }, [current, batch])
  return (
    <SectionPageLayout stackActionsOnMobile>
      <SectionPageLayout.Title>
        {scheduling ? t('Scheduled tests') : t('Manual detection')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        {scheduling && (
          <div className='flex items-center gap-2'>
            <Select
              items={periods}
              value={period}
              onValueChange={(v) => {
                if (v != null) setHours(v)
              }}
            >
              <SelectTrigger aria-label={t('Automatic tests')}>
                <Clock3 />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {periods.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={
                !dirty ||
                action.isPending ||
                !!(period && invalid) ||
                (!period && !schedule?.hours)
              }
              onClick={() =>
                action.mutate({
                  action: 'schedule',
                  plan: { hours: period, targets: period ? targets : [] },
                })
              }
            >
              <Save />
              {t('Save schedule')}
            </Button>
          </div>
        )}
        {current && (
          <Button variant='outline' onClick={() => setPast('')}>
            <ListChecks />
            {t('Select models')}
          </Button>
        )}
        {!scheduling && !current && (
          <div className='flex flex-wrap items-center gap-2'>
            {runs.length > 0 && (
              <Button variant='ghost' onClick={() => setPast(runs[0].task_id)}>
                <History />
                {t('Test history')}
              </Button>
            )}
            <Parameters value={options} onSave={setOptions} />
            <Button
              disabled={invalid || busy || action.isPending}
              onClick={() =>
                action.mutate({
                  action: 'run',
                  plan: { targets, hours: 0, options },
                })
              }
            >
              <Play />
              {t('Start')}
            </Button>
          </div>
        )}
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        {query.isPending && <LoadingState />}
        {query.isError && !data && (
          <ErrorState onRetry={() => void query.refetch()} />
        )}
        {data && (
          <ModelArtwork value={icons}>
            {current ? (
              <div className='grid min-h-full min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(15rem,19vw,21rem)]'>
                <div className='flex min-w-0 flex-col gap-4'>
                  <Samples
                    key={current.task_id}
                    run={current}
                    choices={choices}
                    busy={busy || action.isPending}
                    retry={({ channel_id, model }, index) =>
                      action.mutate({
                        action: 'run',
                        plan: {
                          hours: 0,
                          targets: [{ channel_id, model }],
                          options: current.payload.options,
                          retry: { task_id: current.task_id, index },
                        },
                      })
                    }
                  />
                  {current.error && (
                    <ErrorState className='min-h-32' title={t(current.error)} />
                  )}
                  {!!batch?.reports?.length && (
                    <FingerprintResults
                      key={current.task_id}
                      reports={batch.reports}
                      bank={batch.bank}
                    />
                  )}
                </div>
                <TestHistory
                  runs={runs}
                  selected={current}
                  onSelect={setPast}
                />
              </div>
            ) : (
              <div className='flex min-h-full flex-col gap-3'>
                {selected.length !== targets.length && (
                  <div className='flex items-center gap-2 text-sm' role='alert'>
                    {t('Model or channel unavailable')}
                    <Button
                      size='sm'
                      variant='outline'
                      onClick={() => setDraft(targets.map(targetKey))}
                    >
                      {t('Clear')}
                    </Button>
                  </div>
                )}
                <ModelList
                  choices={choices}
                  selected={selected}
                  onChange={setDraft}
                  format={format}
                />
              </div>
            )}
          </ModelArtwork>
        )}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

function TestHistory(props: {
  runs: Run[]
  selected: Run
  onSelect: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  return (
    <Card data-card-hover='false' className='min-w-0 gap-3 p-3 sm:p-4'>
      <h3 className='flex items-center gap-2 font-semibold'>
        <History className='text-muted-foreground size-4' />
        {t('Test history')}
        <span className='text-muted-foreground ms-auto text-xs font-normal'>
          {formatNumber(props.runs.length, locale)}
        </span>
      </h3>
      <div className='relative min-w-0 flex-1'>
        <div className='max-h-80 space-y-1 overflow-y-auto lg:absolute lg:inset-0 lg:max-h-none'>
          {props.runs.map((run) => {
            const count = run.payload.targets.length
            const status =
              run.status === 'failed' ? t('Failed') : t('Completed')
            const StatusIcon = run.status === 'failed' ? CircleX : CheckCircle2
            const report = (run.result || run.state)?.reports?.[0]
            const top = report?.matches?.[0]
            return (
              <Button
                key={run.task_id}
                variant='ghost'
                aria-pressed={props.selected === run}
                onClick={() => props.onSelect(run.task_id)}
                className='aria-pressed:bg-primary/10 h-auto w-full min-w-0 flex-col items-stretch gap-1.5 rounded-xl p-3 text-left'
              >
                <span className='flex min-w-0 items-center gap-2'>
                  <ModelArt
                    model={run.payload.targets[0]?.model ?? ''}
                    size={18}
                  />
                  <span className='truncate'>
                    {run.payload.targets[0]?.model}
                  </span>
                  {count > 1 && (
                    <span className='text-muted-foreground text-xs'>
                      +{formatNumber(count - 1, locale)}
                    </span>
                  )}
                </span>
                {top && (
                  <span className='text-muted-foreground flex min-w-0 items-center justify-between gap-2 text-xs font-normal'>
                    <span className='truncate'>
                      {top.display_name || top.model}
                    </span>
                    {top.probability != null &&
                      report?.decision === 'scored' && (
                        <span className='tabular-nums'>
                          {formatPercent(top.probability * 100)}
                        </span>
                      )}
                  </span>
                )}
                <span className='text-muted-foreground flex items-center justify-between gap-1 text-xs font-normal'>
                  <span>{formatTimestamp(run.created_at).slice(5, 16)}</span>
                  <span className='flex items-center gap-1'>
                    {running(run) ? (
                      <>
                        <Clock3 className='text-primary size-3' />
                        {t('Running')}
                      </>
                    ) : (
                      <>
                        <StatusIcon
                          className={cn(
                            'size-3',
                            run.status === 'failed'
                              ? 'text-destructive'
                              : 'text-teal-600 dark:text-teal-400'
                          )}
                        />
                        {status}
                      </>
                    )}
                  </span>
                </span>
              </Button>
            )
          })}
        </div>
      </div>
    </Card>
  )
}
