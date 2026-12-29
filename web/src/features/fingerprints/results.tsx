import { Fingerprint } from 'lucide-react'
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
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'

import { EmptyState } from '@/components/empty-state'
import { ModelIdentity } from '@/components/model-identity'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'

import { type Report, targetKey } from './api'

const colors = [
  '#0d9488',
  '#e88a26',
  '#4787e5',
  '#e9597a',
  '#72a635',
  '#bf6640',
  '#1894ad',
  '#d39c0e',
  '#71849c',
  '#c64455',
]

export function Distribution(props: { reports: Report[]; active: number }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const id = useId().replaceAll(/[^a-zA-Z0-9]/g, '')
  const series = props.reports
    .map((report, index) => ({
      report,
      index,
      key: `s${index}`,
      color: colors[index],
    }))
    .filter((s) => s.report.numbers > 0)
  const config = Object.fromEntries(
    series.map((s) => [
      s.key,
      { label: `${s.report.model} / ${s.report.channel}`, color: s.color },
    ])
  )
  const data = Array.from({ length: 36 }, (_, i) => ({
    range: `${formatNumber(i * 10 + 1, locale)}–${formatNumber(Math.min(355, i * 10 + 10), locale)}`,
    ...Object.fromEntries(
      series.map((s) => [
        s.key,
        (s.report.histogram[i] * 100) / s.report.numbers,
      ])
    ),
  }))
  if (!series.length) return null
  return (
    <div className='min-w-0'>
      <h3 className='font-semibold'>{t('Number distribution')}</h3>
      <ChartContainer config={config} className='mt-3 aspect-auto h-56 w-full'>
        <AreaChart
          data={data}
          margin={{ left: 0, top: 8, bottom: 0, right: 14 }}
        >
          <defs>
            {series.map((s) => (
              <linearGradient
                key={s.key}
                id={id + s.key}
                x1='0'
                y1='0'
                x2='0'
                y2='1'
              >
                <stop offset='0%' stopColor={s.color} stopOpacity={0.36} />
                <stop offset='100%' stopColor={s.color} stopOpacity={0.015} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} strokeDasharray='3 5' />
          <XAxis
            dataKey='range'
            tickLine={false}
            axisLine={false}
            tickMargin={10}
            minTickGap={18}
          />
          <YAxis
            tickFormatter={(value: number) => formatPercent(value)}
            axisLine={false}
            tickLine={false}
            width={46}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                className='max-w-[min(82vw,28rem)]'
                formatter={(value, name) => (
                  <div className='flex w-full min-w-0 items-center justify-between gap-3'>
                    <span className='truncate'>
                      {config[String(name)]?.label}
                    </span>
                    <b>{formatPercent(Number(value))}</b>
                  </div>
                )}
              />
            }
          />
          {series.map((s) => (
            <Area
              key={s.key}
              dataKey={s.key}
              type='monotone'
              stroke={s.color}
              fill={`url(#${id + s.key})`}
              strokeWidth={s.index === props.active ? 2.5 : 1.5}
              opacity={s.index === props.active ? 1 : 0.5}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ChartContainer>
    </div>
  )
}

function Matches(props: { report: Report; color: string }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const r = props.report
  const messages: Record<string, string> = {
    failed: t('Sample request failed'),
    unavailable: t('Model or channel unavailable'),
    not_model: t('Patterned sequence'),
    unscorable: t('No usable samples'),
  }
  if (!r.matches?.length) {
    return (
      <EmptyState
        className='min-h-32'
        icon={Fingerprint}
        title={messages[r.decision] || t('No usable samples')}
      />
    )
  }
  const calibrated = r.decision === 'scored' && r.matches[0].probability != null
  return (
    <div className='min-w-0 space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-1'>
        <h3 className='font-semibold'>
          {calibrated ? t('Reference matches') : t('Partial ranking')}
        </h3>
        <span className='text-muted-foreground text-xs'>
          {t('Valid samples')} {formatNumber(r.used, locale)}/3
        </span>
      </div>
      {r.matches.map((item, i) => (
        <div key={item.model}>
          <div className='flex items-center justify-between gap-2 text-sm'>
            <span className='truncate' title={item.model}>
              {item.display_name || item.model}
            </span>
            <span
              className={cn('shrink-0 tabular-nums', !i && 'font-semibold')}
            >
              {calibrated && item.probability != null
                ? formatPercent(item.probability * 100)
                : formatNumber(item.score, locale)}
            </span>
          </div>
          {calibrated && (
            <div className='bg-muted/70 mt-1.5 h-1.5 overflow-hidden rounded-full'>
              <div
                className='h-full rounded-full'
                style={{
                  width: `${100 * (item.probability ?? 0)}%`,
                  backgroundColor: props.color,
                  opacity: i ? 0.6 : 1,
                }}
              />
            </div>
          )}
        </div>
      ))}
      <p className='text-muted-foreground text-xs'>
        {calibrated
          ? t('Probabilities compare only models in the reference library.')
          : t('Scores only. Three valid samples are needed for probabilities.')}
      </p>
    </div>
  )
}

export function FingerprintResults(props: { reports: Report[]; bank: string }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [selected, setSelected] = useState('')
  const active = Math.max(
    0,
    props.reports.findIndex((r) => targetKey(r) === selected)
  )
  const current = props.reports[active]
  if (!current) return null
  return (
    <Card data-card-hover='false' className='gap-4 p-4 sm:p-5'>
      <div className='flex flex-wrap gap-2'>
        {props.reports.map((r, i) => (
          <Button
            variant='outline'
            key={targetKey(r)}
            onClick={() => setSelected(targetKey(r))}
            aria-pressed={i === active}
            className='aria-pressed:bg-accent max-w-full gap-2'
          >
            <span
              className='size-2 shrink-0 rounded-full'
              style={{ backgroundColor: colors[i] }}
            />
            <ModelIdentity name={r.model} size={17} />
            <span className='text-muted-foreground max-w-32 truncate'>
              {r.channel}
            </span>
          </Button>
        ))}
      </div>
      <div
        className={cn(
          'grid gap-6',
          props.reports.some((r) => r.numbers > 0) &&
            'xl:grid-cols-[minmax(0,1.8fr)_minmax(15rem,1fr)]'
        )}
      >
        <Distribution reports={props.reports} active={active} />
        <Matches report={current} color={colors[active]} />
      </div>
      <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs'>
        <span>
          {current.endpoint} / {formatNumber(current.numbers, locale)}{' '}
          {t('Accepted numbers')}
        </span>
        <span>
          {t('Reference library')}: {props.bank}
        </span>
      </div>
    </Card>
  )
}
