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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ModelIdentity } from '@/components/model-identity'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { type Choice, targetKey } from './api'
import { ModelArt } from './model-art'
import { formats } from './options'

export function ModelList(props: {
  choices: Choice[]
  selected: string[]
  onChange: (keys: string[]) => void
  format: string
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [search, setSearch] = useState('')
  const filter = search.trim().toLowerCase()
  const rows = props.choices.filter((c) =>
    `${c.model} ${c.channel}`.toLowerCase().includes(filter)
  )
  const supports = (c: Choice) =>
    !props.format || (c.formats ?? [c.endpoint]).includes(props.format)
  const allowed = rows.filter(supports).map(targetKey)
  const picked = props.selected.filter((k) => allowed.includes(k))
  const unpicked = props.selected.filter((k) => !allowed.includes(k))
  const all = allowed.length > 0 && picked.length === allowed.length
  const full = props.selected.length === 10
  return (
    <div className='flex min-w-0 flex-1 flex-col gap-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <Input
          type='search'
          aria-label={t('Search models or channels')}
          placeholder={t('Search models or channels')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className='sm:w-72'
        />
        <span className='text-muted-foreground text-xs'>
          {t('Select up to 10 models')} (
          {formatNumber(props.selected.length, locale)}/10)
        </span>
      </div>
      {rows.length === 0 ? (
        <EmptyState title={t('No models found')} />
      ) : (
        <StaticDataTable
          tableProps={{ 'aria-label': t('Models and channels') }}
          tableClassName='table-fixed'
        >
          <TableHeader>
            <TableRow>
              <TableHead className='w-11 px-3'>
                <Checkbox
                  aria-label={t('Select all (filtered)')}
                  disabled={!allowed.length}
                  checked={all}
                  indeterminate={!all && picked.length > 0}
                  onCheckedChange={() =>
                    props.onChange(
                      all || (full && picked.length > 0)
                        ? unpicked
                        : [...unpicked, ...allowed].slice(0, 10)
                    )
                  }
                />
              </TableHead>
              <TableHead>{t('Model')}</TableHead>
              <TableHead className='w-[30%]'>{t('Channel')}</TableHead>
              <TableHead className='hidden w-[24%] sm:table-cell'>
                {t('Request format')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => {
              const id = targetKey(c)
              const checked = props.selected.includes(id)
              const disabled = !checked && (full || !supports(c))
              const toggle = () => {
                if (disabled) return
                props.onChange(
                  checked
                    ? props.selected.filter((k) => k !== id)
                    : [...props.selected, id]
                )
              }
              return (
                <TableRow
                  key={id}
                  data-state={checked ? 'selected' : undefined}
                  className={disabled ? 'opacity-50' : 'cursor-pointer'}
                  onClick={toggle}
                >
                  <TableCell
                    className='px-3'
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Checkbox
                      aria-label={`${c.model} / ${c.channel}`}
                      checked={checked}
                      disabled={disabled}
                      onCheckedChange={toggle}
                    />
                  </TableCell>
                  <TableCell>
                    <ModelIdentity
                      name={c.model}
                      showId
                      icon={c.icon}
                      fallbackIcon={<ModelArt model={c.model} />}
                    />
                  </TableCell>
                  <TableCell className='truncate' title={c.channel}>
                    {c.channel}
                  </TableCell>
                  <TableCell className='hidden truncate sm:table-cell'>
                    {supports(c)
                      ? formats[props.format || c.endpoint] || c.endpoint
                      : t('Unavailable')}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </StaticDataTable>
      )}
    </div>
  )
}
