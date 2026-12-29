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
import { formatNumber, formatTimestamp } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'

import { fetchDashboard, running, submitPlan, targetKey, type Run } from './api'
import { FingerprintResults } from './results'

export function Fingerprints() {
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
  const saved = schedule?.targets?.map(targetKey) ?? []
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
  for (const entry of schedule?.targets ?? []) {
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
        {t('Model fingerprints')}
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
          <div className='space-y-4'>
            <Card data-card-hover='false' className='gap-2 p-4'>
              <div className='grid min-w-0 items-end gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]'>
                <div className='min-w-0 space-y-1.5'>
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
                <div className='space-y-1.5'>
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
                <div className='flex flex-wrap gap-2'>
                  <Button
                    variant='outline'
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
            {runs.length === 0 ? (
              <Card
                data-card-hover='false'
                className='relative isolate p-4 sm:p-5'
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
                        {t('No fingerprint tests yet')}
                      </h3>
                      <p className='text-muted-foreground'>
                        {t(
                          'Select models to compare their number distributions and reference matches.'
                        )}
                      </p>
                    </div>
                    <div className='grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'>
                      {choices.slice(0, 12).map((choice) => {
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
              <div className='grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]'>
                {current && <RunDetails run={current} />}
                <Card data-card-hover='false' className='gap-2 p-3'>
                  <h3 className='px-2 font-semibold'>{t('Test history')}</h3>
                  <div className='max-h-96 space-y-1 overflow-y-auto'>
                    {runs.map((run) => (
                      <Button
                        key={run.task_id}
                        variant='ghost'
                        aria-pressed={current === run}
                        onClick={() => setPast(run.task_id)}
                        className='aria-pressed:bg-accent h-auto w-full flex-col items-stretch gap-1 px-2 py-2 text-left'
                      >
                        <span className='flex min-w-0 justify-between gap-2'>
                          <span className='truncate'>
                            {run.payload.targets[0]?.model}
                          </span>
                          <span className='text-muted-foreground text-xs'>
                            {run.payload.targets.length > 1 &&
                              `+${formatNumber(run.payload.targets.length - 1, locale)}`}
                          </span>
                        </span>
                        <span className='text-muted-foreground flex justify-between gap-1 text-xs'>
                          <span>
                            {formatTimestamp(run.created_at).slice(5, 16)}
                          </span>
                          <span>
                            {run.status === 'failed' ? t('Failed') : null}
                            {running(run) && t('Running')}
                            {run.status === 'succeeded' && t('Completed')}
                          </span>
                        </span>
                      </Button>
                    ))}
                  </div>
                </Card>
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
    <div className='min-w-0 space-y-3'>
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
