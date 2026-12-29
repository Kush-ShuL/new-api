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
import { useQuery } from '@tanstack/react-query'
import {
  CalendarDays,
  Check,
  CircleHelp,
  RefreshCw,
  CircleAlert,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AvailabilityFrame } from '@/components/availability-frame'
import { StaticDataTable } from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { ModelIdentity } from '@/components/model-identity'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'
import {
  formatDateStr,
  formatNumber,
  formatPercent,
  formatTimestamp,
} from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  fetchCalendar,
  verdictOf,
  targetKey,
  type CalendarData,
  type Observation,
  type Verdict,
} from './api'

const tones = {
  match:
    'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/25',
  mismatch:
    'bg-rose-500/15 text-rose-800 dark:text-rose-300 hover:bg-rose-500/25',
  unknown:
    'bg-amber-500/15 text-amber-900 dark:text-amber-300 hover:bg-amber-500/25',
}
const icons = { match: Check, mismatch: CircleAlert, unknown: CircleHelp }
const states = ['match', 'mismatch', 'unknown'] as const
function useLabels() {
  const { t } = useTranslation()
  return {
    match: t('Consistent'),
    mismatch: t('Inconsistent'),
    unknown: t('Inconclusive'),
  }
}

type CalendarRow = {
  model: string
  channel: string
  icon?: string
  days: Map<string, Observation[]>
}

function byModel(data: CalendarData, dates: string[]) {
  const rows = new Map<string, CalendarRow>()
  for (const event of data.events) {
    const day = formatDateStr(new Date(event.time * 1000))
    if (!dates.includes(day)) continue
    const key = targetKey(event)
    const row = rows.get(key) ?? {
      model: event.model,
      channel: event.channel,
      days: new Map<string, Observation[]>(),
    }
    const list = row.days.get(day) ?? []
    list.push({
      ...event,
      verdict: verdictOf(event.verdict, event.probability),
    })
    row.days.set(day, list)
    rows.set(key, row)
  }
  for (const choice of data.choices) {
    const key = targetKey(choice)
    rows.set(key, { ...choice, days: rows.get(key)?.days ?? new Map() })
  }
  return [...rows.entries()].sort(([, a], [, b]) => b.days.size - a.days.size)
}

function DayDetails({
  events,
  day,
  close,
}: {
  events: Observation[]
  day: string
  close: () => void
}) {
  const { t } = useTranslation()
  const labels = useLabels()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
      title={events[0].model}
      description={`${day} / ${events[0].channel}`}
      contentClassName='sm:max-w-xl'
    >
      <div className='space-y-3'>
        {[...events]
          .sort((a, b) => b.time - a.time)
          .map((item) => {
            const Icon = icons[item.verdict]
            return (
              <div key={item.id} className='flex min-w-0 items-center gap-3'>
                <span
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-xl',
                    tones[item.verdict]
                  )}
                >
                  <Icon className='size-4' aria-hidden />
                </span>
                <div className='min-w-0 flex-1'>
                  <div className='truncate font-medium' title={item.prediction}>
                    {item.prediction ||
                      (item.decision === 'failed'
                        ? t('Sample request failed')
                        : t('No usable samples'))}
                  </div>
                  <span className='text-muted-foreground text-xs'>
                    {formatTimestamp(item.time).slice(11)} /{' '}
                    {item.scheduled
                      ? t('Scheduled tests')
                      : t('Manual detection')}
                  </span>
                </div>
                <span className='shrink-0 text-right text-sm'>
                  {labels[item.verdict]}
                  {item.probability != null && (
                    <span className='text-muted-foreground block text-xs'>
                      {formatPercent(item.probability * 100)}
                    </span>
                  )}
                </span>
              </div>
            )
          })}
      </div>
    </Dialog>
  )
}

function DayCell({
  events,
  day,
}: {
  events: Observation[] | undefined
  day: string
}) {
  const { t, i18n } = useTranslation()
  const labels = useLabels()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [open, setOpen] = useState(false)
  if (!events?.length) {
    return (
      <TableCell className='p-1 text-center' aria-label={t('Not tested')}>
        <div className='bg-muted/35 text-muted-foreground/60 grid h-11 place-items-center rounded-lg'>
          —
        </div>
      </TableCell>
    )
  }
  let verdict: Verdict = 'unknown'
  if (events.some((e) => e.verdict === 'mismatch')) verdict = 'mismatch'
  else if (events.every((e) => e.verdict === 'match')) verdict = 'match'
  const values = events.flatMap((e) =>
    e.probability == null ? [] : [e.probability]
  )
  const confidence = values.length
    ? formatPercent(
        (values.reduce((sum, v) => sum + v, 0) * 100) / values.length
      )
    : '—'
  const Icon = icons[verdict]
  const summary = states
    .map(
      (v) =>
        `${labels[v]} ${formatNumber(events.filter((e) => e.verdict === v).length, locale)}`
    )
    .join(', ')
  return (
    <TableCell className='p-1'>
      <Button
        variant='ghost'
        className={cn(
          'h-12 w-full flex-col gap-0.5 rounded-lg px-1 tabular-nums',
          tones[verdict]
        )}
        title={`${summary} / ${t('Average confidence')}: ${confidence}`}
        aria-label={`${events[0].model} / ${events[0].channel} / ${day}: ${labels[verdict]}, ${t('{{total}} checks', { total: formatNumber(events.length, locale) })}, ${confidence}`}
        onClick={() => setOpen(true)}
      >
        <span className='flex items-center gap-1'>
          <Icon aria-hidden className='size-3.5' />
          {confidence}
        </span>
        <span data-table-text='secondary' className='opacity-80'>
          {t('{{total}} checks', {
            total: formatNumber(events.length, locale),
          })}
        </span>
      </Button>
      {open && (
        <DayDetails events={events} day={day} close={() => setOpen(false)} />
      )}
    </TableCell>
  )
}

export function FingerprintOverview() {
  const { t, i18n } = useTranslation()
  const labels = useLabels()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [range, setRange] = useState(7)
  const [search, setSearch] = useState('')
  const query = useQuery({
    queryKey: ['fingerprint-calendar'],
    queryFn: fetchCalendar,
    refetchInterval: 60000,
  })
  const today = formatDateStr(new Date(query.dataUpdatedAt))
  const days = useMemo(
    () =>
      Array.from({ length: range }, (_, i) => {
        const day = new Date(`${today}T12:00:00`)
        day.setDate(day.getDate() - i)
        return formatDateStr(day)
      }),
    [today, range]
  )
  const rows = useMemo(
    () => (query.data ? byModel(query.data, days) : []),
    [query.data, days]
  )
  const filter = search.trim().toLowerCase()
  const visible = rows.filter(([, r]) =>
    `${r.model} ${r.channel}`.toLowerCase().includes(filter)
  )
  const dateFormat = new Intl.DateTimeFormat(locale, {
    month: 'numeric',
    day: 'numeric',
  })
  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>
        {t('Model fingerprints')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <div role='group' aria-label={t('Time range')} className='flex gap-1'>
          {[7, 30].map((n) => (
            <Button
              size='sm'
              key={n}
              variant={range === n ? 'default' : 'ghost'}
              aria-pressed={range === n}
              onClick={() => setRange(n)}
            >
              {n === 7 ? t('7 days') : t('30 days')}
            </Button>
          ))}
        </div>
        <Button
          size='icon'
          variant='ghost'
          aria-label={t('Refresh')}
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw className='size-4' />
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='flex h-full min-h-0 flex-col gap-3'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='text-muted-foreground flex flex-wrap items-center gap-3 text-xs'>
              {states.map((v) => {
                const Icon = icons[v]
                return (
                  <span key={v} className='inline-flex items-center gap-1.5'>
                    <Icon
                      aria-hidden
                      className={cn('size-5 rounded-md p-1', tones[v])}
                    />
                    {labels[v]}
                  </span>
                )
              })}
              <span>— {t('Not tested')}</span>
            </div>
            <Input
              type='search'
              aria-label={t('Search models or channels')}
              placeholder={t('Search models or channels')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className='w-full sm:w-60'
            />
          </div>
          {query.isPending && <LoadingState />}
          {query.isError && !query.data && (
            <ErrorState onRetry={() => void query.refetch()} />
          )}
          {query.data && visible.length === 0 && (
            <EmptyState
              icon={CalendarDays}
              title={
                filter ? t('No models found') : t('No fingerprint tests yet')
              }
            />
          )}
          {visible.length > 0 && (
            <AvailabilityFrame label={t('Model fingerprints')}>
              <StaticDataTable
                className='overflow-visible rounded-none border-0'
                tableProps={{
                  withContainer: false,
                  'aria-label': t('Model fingerprints'),
                  style: {
                    width: `max(var(--availability-viewport-width, 0px), calc(var(--availability-model-width) + ${days.length * 6.5}rem))`,
                  },
                }}
                tableClassName='table-fixed border-separate border-spacing-0'
              >
                <TableHeader>
                  <TableRow className='hover:bg-transparent'>
                    <TableHead
                      scope='col'
                      className='sticky top-0 left-0 z-50 h-12 w-(--availability-model-width) px-4'
                    >
                      {t('Models and channels')}
                    </TableHead>
                    {days.map((day, i) => (
                      <TableHead
                        key={day}
                        scope='col'
                        className={cn(
                          'sticky top-0 z-40 h-12 px-1 text-center',
                          !i && 'text-primary font-semibold'
                        )}
                      >
                        {i === 0
                          ? t('Today')
                          : dateFormat.format(new Date(`${day}T12:00:00`))}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map(([key, row]) => (
                    <TableRow key={key} className='hover:bg-transparent'>
                      <TableHead
                        scope='row'
                        className='sticky left-0 z-20 h-14 max-w-(--availability-model-width) px-4 py-1.5'
                      >
                        <ModelIdentity
                          name={row.model}
                          icon={row.icon || row.model}
                          size={19}
                        />
                        <span
                          data-table-text='secondary'
                          className='text-muted-foreground block truncate'
                        >
                          {row.channel}
                        </span>
                      </TableHead>
                      {days.map((day) => (
                        <DayCell
                          key={day}
                          day={day}
                          events={row.days.get(day)}
                        />
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </StaticDataTable>
            </AvailabilityFrame>
          )}
          <p className='text-muted-foreground text-xs'>
            {t(
              'Daily checks and average confidence. At 90% or higher, a matching model is green and a different model is red. Low confidence or insufficient evidence is yellow.'
            )}
          </p>
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
