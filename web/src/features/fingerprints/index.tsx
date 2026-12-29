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
  Check,
  CheckCircle2,
  CircleX,
  History,
  Clock3,
  Fingerprint,
  Play,
  Plus,
  RefreshCw,
  Save,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { ModelIdentity } from '@/components/model-identity'
import { MultiSelect } from '@/components/multi-select'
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
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import { fetchDashboard, running, submitPlan, targetKey, type Run } from './api'
import { FingerprintResults } from './results'

export function Fingerprints({ mode }: { mode: 'manual' | 'schedule' }) {
  const scheduling = mode === 'schedule'
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [draft, setDraft] = useState<string[]>()
  const [hours, setHours] = useState<number>()
  const [past, setPast] = useState('')
  const query = useQuery({
    queryKey: ['model-fingerprints'],
    queryFn: fetchDashboard,
    refetchInterval: (q) => (running(q.state.data?.runs[0]) ? 3000 : 60000),
  })
  const data = query.data
  const schedule = data?.schedule
  const saved = scheduling ? (schedule?.targets?.map(targetKey) ?? []) : []
  const selected = draft ?? saved
  const period = hours ?? schedule?.hours ?? 0
  const choices = data?.choices ?? []
  const targets = choices
    .filter((c) => selected.includes(targetKey(c)))
    .map(({ channel_id, model }) => ({ channel_id, model }))
  const runs = data?.runs ?? []
  const current = runs.find((run) => run.task_id === past) ?? runs[0]
  const busy = running(runs[0])
  const action = useMutation({
    mutationFn: submitPlan,
    onSuccess: async (_, v) => {
      if (v.action === 'run') setPast('')
      else toast.success(t('Schedule saved'))
      await query.refetch()
    },
  })
  const missing = selected.length !== targets.length
  const invalid = missing || !targets.length || targets.length > 10
  const options = choices.map((c) => ({
    label: `${c.model} / ${c.channel}`,
    value: targetKey(c),
    icon: c.icon ? getLobeIcon(c.icon, 18) : undefined,
  }))
  for (const entry of scheduling ? (schedule?.targets ?? []) : []) {
    if (!options.some((v) => v.value === targetKey(entry))) {
      options.push({
        value: targetKey(entry),
        label: `${entry.model} / ${t('Unavailable')}`,
        icon: undefined,
      })
    }
  }
  const periods = [0, 1, 6, 12, 24, 168].map((value) => ({
    value,
    label: value
      ? t('Every {{hours}} hours', { hours: formatNumber(value, locale) })
      : t('Manual only'),
  }))
  const dirty =
    period !== schedule?.hours ||
    selected.length !== saved.length ||
    selected.some((key) => !saved.includes(key))
  const activePlan = period ? targets : []
  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {scheduling ? t('Scheduled tests') : t('Manual detection')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          variant='ghost'
          size='icon'
          aria-label={t('Refresh')}
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw className='size-4' />
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        {query.isPending && <LoadingState />}
        {query.isError && !data && (
          <ErrorState onRetry={() => void query.refetch()} />
        )}
        {data && (
          <div className='flex min-h-full min-w-0 flex-col gap-3 sm:gap-4'>
            <Card data-card-hover='false' className='shrink-0 gap-2 px-4 py-3'>
              <div
                className={cn(
                  'grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]',
                  scheduling && 'xl:grid-cols-[minmax(0,1fr)_auto_auto]'
                )}
              >
                <div
                  className={cn(
                    'flex min-w-0 flex-col gap-1.5',
                    scheduling && 'sm:col-span-2 xl:col-span-1'
                  )}
                >
                  <div className='flex justify-between gap-2 font-medium'>
                    {t('Models and channels')}
                    <span className='text-muted-foreground text-xs'>
                      {formatNumber(selected.length, locale)}/10
                    </span>
                  </div>
                  <MultiSelect
                    options={options}
                    selected={selected}
                    onChange={(values) => {
                      if (values.length > 10) {
                        toast.error(t('Select up to 10 models'))
                        return
                      }
                      setDraft(values)
                    }}
                    placeholder={t('Search models or channels')}
                    maxVisibleChips={3}
                  />
                </div>
                {scheduling && (
                  <div className='flex flex-col gap-1.5'>
                    <div className='font-medium'>{t('Automatic tests')}</div>
                    <Select
                      items={periods}
                      value={period}
                      onValueChange={(v) => {
                        if (v != null) setHours(v)
                      }}
                    >
                      <SelectTrigger
                        aria-label={t('Automatic tests')}
                        className='w-full lg:w-44'
                      >
                        <Clock3 className='size-4' />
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
                  </div>
                )}
                <div className='flex flex-wrap gap-2'>
                  {scheduling ? (
                    <Button
                      disabled={
                        !dirty ||
                        action.isPending ||
                        Boolean(period && invalid) ||
                        (!period && !schedule?.hours)
                      }
                      onClick={() =>
                        action.mutate({
                          action: 'schedule',
                          plan: { hours: period, targets: activePlan },
                        })
                      }
                    >
                      <Save />
                      {t('Save schedule')}
                    </Button>
                  ) : (
                    <Button
                      disabled={busy || invalid || action.isPending}
                      onClick={() =>
                        action.mutate({
                          action: 'run',
                          plan: { hours: 0, targets },
                        })
                      }
                    >
                      <Play />
                      {t('Run now')}
                    </Button>
                  )}
                </div>
              </div>
              <p className='text-muted-foreground text-xs'>
                {missing
                  ? t('Model or channel unavailable')
                  : t(
                      'Three requests per model. The Dubias library downloads on first use.'
                    )}
              </p>
            </Card>
            {scheduling || runs.length === 0 ? (
              <Card
                data-card-hover='false'
                className='relative isolate flex-1 p-4 sm:p-5'
              >
                <Fingerprint
                  aria-hidden
                  className='text-primary/10 pointer-events-none absolute -top-16 -right-5 -z-10 size-56 -rotate-12'
                  strokeWidth={1}
                />
                {choices.length === 0 && (
                  <EmptyState
                    icon={Fingerprint}
                    className='min-h-36'
                    title={t('Model or channel unavailable')}
                  />
                )}
                {choices.length > 0 && (
                  <>
                    <div className='space-y-1'>
                      <h3 className='font-semibold'>
                        {scheduling
                          ? t('Models and channels')
                          : t('No fingerprint tests yet')}
                      </h3>
                      <p className='text-muted-foreground'>
                        {scheduling
                          ? t('Select the models to test on this schedule.')
                          : t(
                              'Select models to compare their matches in the reference library.'
                            )}
                      </p>
                    </div>
                    <div className='grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'>
                      {choices.map((choice) => {
                        const key = targetKey(choice)
                        const checked = selected.includes(key)
                        const Mark = checked ? Check : Plus
                        return (
                          <Button
                            key={key}
                            variant='outline'
                            className='bg-background/40 aria-pressed:border-primary/60 aria-pressed:bg-primary/10 h-auto min-w-0 justify-between gap-3 px-3 py-3 text-left'
                            aria-pressed={checked}
                            disabled={!checked && selected.length >= 10}
                            onClick={() =>
                              setDraft(
                                checked
                                  ? selected.filter((v) => v !== key)
                                  : [...selected, key]
                              )
                            }
                          >
                            <span className='flex min-w-0 flex-col gap-1'>
                              <ModelIdentity
                                name={choice.model}
                                icon={choice.icon}
                                size={20}
                                fallbackIcon={<Fingerprint />}
                              />
                              <span className='text-muted-foreground truncate text-xs'>
                                {choice.channel} / {choice.endpoint}
                              </span>
                            </span>
                            <Mark aria-hidden className='shrink-0' />
                          </Button>
                        )
                      })}
                    </div>
                  </>
                )}
              </Card>
            ) : (
              <div className='grid min-w-0 flex-1 gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(15rem,20vw,22rem)]'>
                {current && <RunDetails run={current} />}
                <TestHistory
                  runs={runs}
                  selected={current}
                  onSelect={setPast}
                />
              </div>
            )}
          </div>
        )}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

function RunDetails({ run }: { run: Run }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const batch = run.result || run.state
  const reports = batch?.reports ?? []
  return (
    <div className='flex min-w-0 flex-col gap-3'>
      {running(run) && (
        <Card className='flex-row items-center p-4'>
          <LoadingState inline size='sm' message={t('Running')} />
          {formatNumber(batch?.completed ?? 0, locale)} /{' '}
          {formatNumber(run.payload.targets.length * 3, locale)}
        </Card>
      )}
      {run.error && <ErrorState className='min-h-32' title={t(run.error)} />}
      {batch && reports.length > 0 && (
        <FingerprintResults
          key={run.task_id}
          reports={reports}
          bank={batch.bank}
        />
      )}
    </div>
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
