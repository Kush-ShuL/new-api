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
import { ArrowRight, Check, Fingerprint } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pie, PieChart } from 'recharts'

import { EmptyState } from '@/components/empty-state'
import { ModelIdentity } from '@/components/model-identity'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ChartContainer, ChartTooltip } from '@/components/ui/chart'
import { Progress } from '@/components/ui/progress'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'

import { type Report, targetKey } from './api'
import { ModelArt } from './model-art'

const colors = ['var(--primary)', '#13b8a6', '#f6a538', '#ed738a', '#7186ac']
type Candidate = NonNullable<Report['matches']>[number]
const nameOf = (item: Candidate) => item.display_name || item.model

function MatchRing({ matches }: { matches: Candidate[] }) {
  const { t } = useTranslation()
  const segments = matches.map((item, index) => ({
    name: nameOf(item),
    value: item.probability ?? 0,
    fill: colors[index],
  }))
  const rest = 1 - segments.reduce((sum, v) => sum + v.value, 0)
  if (rest > 0.00001) {
    segments.push({ name: t('Other'), value: rest, fill: 'var(--muted)' })
  }
  const top = segments[0]
  return (
    <div className='flex min-w-0 flex-col items-center justify-center gap-3'>
      <div
        role='img'
        aria-label={`${top.name}: ${formatPercent(top.value * 100)}`}
        className='relative aspect-square w-[min(100%,clamp(11rem,31dvh,22rem))]'
      >
        <ChartContainer
          config={{}}
          className='absolute inset-0 aspect-square size-full'
        >
          <PieChart margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
            <Pie
              data={segments}
              dataKey='value'
              nameKey='name'
              innerRadius='79%'
              outerRadius='98%'
              startAngle={90}
              endAngle={-270}
              stroke='none'
              paddingAngle={0}
              isAnimationActive={false}
            />
            <ChartTooltip
              formatter={(value, name) => [
                formatPercent(Number(value) * 100),
                name,
              ]}
              contentStyle={{
                borderRadius: 14,
                background: 'var(--popover)',
                borderColor: 'var(--border)',
              }}
              itemStyle={{ color: 'var(--popover-foreground)' }}
            />
          </PieChart>
        </ChartContainer>
        <div
          aria-hidden
          className='from-primary/10 pointer-events-none absolute inset-[14%] flex flex-col items-center justify-center gap-1 rounded-full bg-radial to-transparent'
        >
          <ModelArt model={matches[0].model} size={34} />
          <strong className='text-3xl font-semibold tracking-tight tabular-nums'>
            {formatPercent(top.value * 100)}
          </strong>
          <span className='text-muted-foreground text-xs'>
            {t('Top match')}
          </span>
        </div>
      </div>
      <span
        className='max-w-full truncate text-base font-semibold'
        title={top.name}
      >
        {top.name}
      </span>
    </div>
  )
}

function Matches({ report }: { report: Report }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const messages: Record<string, string> = {
    failed: t('Sample request failed'),
    unavailable: t('Model or channel unavailable'),
    not_model: t('Patterned sequence'),
    unscorable: t('No usable samples'),
  }
  if (!report.matches?.length) {
    return (
      <EmptyState
        className='min-h-48'
        icon={Fingerprint}
        title={messages[report.decision] || t('No usable samples')}
      />
    )
  }
  const calibrated =
    report.decision === 'scored' && report.matches[0].probability != null
  return (
    <div
      className={cn(
        'grid flex-1 items-center gap-5 sm:gap-8',
        calibrated && 'md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'
      )}
    >
      {calibrated && <MatchRing matches={report.matches} />}
      <div className='flex min-w-0 flex-col gap-4 md:gap-[clamp(0.875rem,2.2dvh,1.75rem)]'>
        <div className='flex items-baseline justify-between gap-2'>
          <h3 className='text-base font-semibold'>
            {calibrated ? t('Reference matches') : t('Partial ranking')}
          </h3>
          <span className='text-muted-foreground text-xs'>
            {calibrated ? t('Probability') : t('Score')}
          </span>
        </div>
        {report.matches.map((item, i) => {
          const percent =
            calibrated && item.probability != null
              ? item.probability * 100
              : null
          return (
            <div
              key={item.model}
              className='min-w-0 space-y-2'
              style={{ '--match-color': colors[i] } as CSSProperties}
            >
              <div className='flex min-w-0 items-center gap-2'>
                <ModelArt model={item.model} size={21} />
                <span
                  className={cn('truncate', !i && 'font-semibold')}
                  title={item.model}
                >
                  {nameOf(item)}
                </span>
                <span className='ms-auto shrink-0 font-medium tabular-nums'>
                  {percent == null
                    ? formatNumber(item.score, locale)
                    : formatPercent(percent)}
                </span>
              </div>
              {percent != null && (
                <Progress
                  aria-label={nameOf(item)}
                  value={percent}
                  className='[&_[data-slot=progress-indicator]]:rounded-full [&_[data-slot=progress-indicator]]:bg-(--match-color) [&_[data-slot=progress-track]]:h-2'
                />
              )}
            </div>
          )
        })}
        <p className='text-muted-foreground text-xs'>
          {calibrated
            ? t('Probabilities compare only models in the reference library.')
            : t(
                'Scores only. Three valid samples are needed for probabilities.'
              )}
        </p>
      </div>
    </div>
  )
}

export function FingerprintResults(props: {
  reports: Report[]
  bank: string
  renderActions?: (report: Report) => ReactNode
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [selected, setSelected] = useState('')
  const current =
    props.reports.find((r) => targetKey(r) === selected) ?? props.reports[0]
  if (!current) return null
  return (
    <Card
      data-card-hover='false'
      className='flex-1 gap-5 p-4 sm:p-5 xl:gap-6 xl:p-6'
    >
      <div className='grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2'>
        {props.reports.map((r) => {
          const first = r.matches?.[0]
          return (
            <Button
              variant='outline'
              key={targetKey(r)}
              onClick={() => setSelected(targetKey(r))}
              aria-pressed={current === r}
              className='bg-background/30 aria-pressed:border-primary/60 aria-pressed:bg-primary/8 h-auto min-w-0 flex-col items-stretch gap-1.5 rounded-xl px-3 py-3 text-left'
            >
              <span className='flex min-w-0 items-center justify-between gap-1'>
                <ModelIdentity
                  name={r.model}
                  icon={r.icon}
                  size={19}
                  fallbackIcon={<ModelArt model={r.model} size={19} />}
                />
                {current === r && <Check className='text-primary shrink-0' />}
              </span>
              <span className='text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs'>
                <span className='truncate'>{r.channel || r.model}</span>
                {first && (
                  <>
                    <ArrowRight className='size-3' />
                    <ModelArt model={first.model} size={15} />
                    <span className='truncate'>{nameOf(first)}</span>
                    {r.decision === 'scored' && first.probability != null && (
                      <span className='text-foreground ms-auto shrink-0 font-semibold'>
                        {formatPercent(first.probability * 100)}
                      </span>
                    )}
                  </>
                )}
              </span>
            </Button>
          )
        })}
      </div>
      <Matches report={current} />
      <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs'>
        <span className='text-foreground font-medium'>
          {t('Valid samples')} {formatNumber(current.used, locale)}/3
        </span>
        {props.renderActions?.(current)}
        <span>{current.endpoint}</span>
        <span>
          {formatNumber(current.numbers, locale)} {t('Accepted numbers')}
        </span>
        {props.bank && (
          <span className='break-all'>
            {t('Reference library')}: {props.bank}
          </span>
        )}
      </div>
    </Card>
  )
}
