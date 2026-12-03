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
import { BracesIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  CodeBlock,
  CodeBlockCopyButton,
} from '@/components/ai-elements/code-block'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatPercent } from '@/lib/format'

import { asPlaygroundObject } from '../lib/playground-json'

export function PlaygroundDecisionResult(props: {
  response: unknown
  questions: unknown
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const data = asPlaygroundObject(props.response)
  const questions = Array.isArray(props.questions)
    ? props.questions.map(asPlaygroundObject)
    : []
  const answers = Array.isArray(data?.answers) ? data.answers : []
  const results = answers.flatMap((item, index) => {
    const answer = asPlaygroundObject(item)
    if (!answer) return []
    let label: string
    let value: string
    if (answer.type === 'predicate' && typeof answer.probability === 'number') {
      label = t('Probability')
      value = formatPercent(answer.probability * 100)
    } else if (
      answer.type === 'choice' &&
      (typeof answer.choice === 'string' || typeof answer.choice === 'boolean')
    ) {
      label = t('Answer')
      value =
        typeof answer.choice === 'boolean'
          ? t(answer.choice ? 'Yes' : 'No')
          : answer.choice
    } else if (answer.type === 'score' && typeof answer.score === 'number') {
      label = t('Score')
      value = formatNumber(answer.score, locale)
    } else {
      return []
    }
    const question =
      typeof answer.name === 'string'
        ? (questions.find((q) => q?.name === answer.name) ?? questions[index])
        : questions[index]
    const title =
      typeof question?.instructions === 'string'
        ? question.instructions
        : String(answer.name || t('Question'))
    const answerKey =
      typeof answer.name === 'string' ? answer.name : `question-${index}`
    return [
      <li key={answerKey} className='grid gap-2 py-4 first:pt-0'>
        <h3 className='text-base font-medium [overflow-wrap:anywhere]'>
          {title}
        </h3>
        <dl className='flex flex-wrap gap-x-8 gap-y-2'>
          <div>
            <dt className='text-muted-foreground text-xs'>{label}</dt>
            <dd className='text-xl font-semibold [overflow-wrap:anywhere] tabular-nums'>
              {value}
            </dd>
          </div>
          {typeof answer.confidence === 'number' && (
            <div>
              <dt className='text-muted-foreground text-xs'>
                {t('Confidence')}
              </dt>
              <dd className='text-xl font-semibold tabular-nums'>
                {formatPercent(answer.confidence * 100)}
              </dd>
            </div>
          )}
        </dl>
      </li>,
    ]
  })

  return (
    <div className='grid min-w-0 content-start gap-4'>
      {results.length > 0 && (
        <ol className='divide-border divide-y'>{results}</ol>
      )}
      <Collapsible
        defaultOpen={results.length !== answers.length || !results.length}
      >
        <CollapsibleTrigger
          render={<Button variant='outline' size='sm' type='button' />}
        >
          <BracesIcon />
          {t('Raw JSON')}
        </CollapsibleTrigger>
        <CollapsibleContent className='pt-3'>
          <CodeBlock
            code={JSON.stringify(props.response, null, 2) ?? ''}
            language='json'
            showToolbar
          >
            <CodeBlockCopyButton />
          </CodeBlock>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
