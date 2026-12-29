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
import { Clock3, Play, Save, ListChecks } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import {
  fetchDashboard,
  running,
  submitPlan,
  targetKey,
  verdictOf,
  type Run,
} from './api'
import { celebrate } from './celebrate'
import { ModelArtwork } from './model-art'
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
  const [view, setView] = useState<Run | null>()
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
  const active = view === undefined && busy ? runs[0] : view
  const current =
    !scheduling && active
      ? (runs.find((r) => r.task_id === active.task_id) ?? active)
      : undefined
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
    onMutate: ({ action, plan }) => {
      if (action === 'run' && !plan.retry) {
        setView({
          task_id: '',
          payload: plan,
          status: 'pending',
          result: null,
          state: null,
          error: '',
        })
      }
      return { previous: view }
    },
    onError: (_, v, context) => {
      if (v.action === 'run' && !v.plan.retry) setView(context?.previous)
    },
    onSuccess: async (result, v) => {
      if (v.action === 'run') {
        submitted.current = result.data
        setView((previous) => {
          if (previous === null || previous?.task_id === result.data) {
            return previous
          }
          return {
            task_id: result.data,
            payload: v.plan,
            status: 'pending',
            state: null,
            result: null,
            error: '',
          }
        })
      } else toast.success(t('Schedule saved'))
      await query.refetch()
    },
  })
  useEffect(() => {
    if (!current?.task_id || current.task_id !== submitted.current) return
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
          <Button variant='outline' onClick={() => setView(null)}>
            <ListChecks />
            {t('Select models')}
          </Button>
        )}
        {!scheduling && !current && (
          <div className='flex flex-wrap items-center gap-2'>
            {busy && (
              <Button variant='ghost' onClick={() => setView(runs[0])}>
                <Clock3 />
                {t('Running')}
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
              <div className='flex min-h-full min-w-0 flex-col gap-4'>
                <Samples
                  run={current}
                  choices={choices}
                  busy={busy && runs[0].task_id !== current.task_id}
                  retry={({ channel_id, model }, index, sourceId) =>
                    action.mutateAsync({
                      action: 'run',
                      plan: {
                        hours: 0,
                        targets: [{ channel_id, model }],
                        options: current.payload.options,
                        retry: { task_id: sourceId, index },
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
