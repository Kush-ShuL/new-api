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
import { PlusIcon, XIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { JsonCodeEditor } from '@/components/json-code-editor'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

import {
  decisionFormSchema,
  decisionTypes,
  emptyDecisionQuestion,
  type DecisionForm,
  type DecisionType,
} from '../lib/playground-decisions'
import type { PlaygroundRequestBody } from '../types'

export function PlaygroundDecisionSettings(props: {
  draft: string
  body: PlaygroundRequestBody | null
  disabled: boolean
  onChange: (draft: string) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [mode, setMode] = useState('form')
  const parsed = decisionFormSchema.safeParse(props.body)
  const form = parsed.success ? parsed.data : null
  const typeLabels: Record<DecisionType, string> = {
    predicate: t('Yes or no'),
    choice: t('Single choice'),
    score: t('Rating scale'),
  }

  function update(next: DecisionForm) {
    props.onChange(JSON.stringify(next, null, 2))
  }

  function updateQuestion(
    index: number,
    next: DecisionForm['questions'][number]
  ) {
    if (!form) return
    update({
      ...form,
      questions: form.questions.map((question, i) =>
        i === index ? next : question
      ),
    })
  }

  return (
    <Tabs value={mode} onValueChange={setMode} className='min-w-0 gap-4'>
      <TabsList aria-label={t('Request format')} className='w-fit'>
        <TabsTrigger value='form' disabled={!form}>
          {t('Fields')}
        </TabsTrigger>
        <TabsTrigger value='json'>{t('JSON')}</TabsTrigger>
      </TabsList>
      <TabsContent value='form' className='grid gap-5'>
        {form && (
          <>
            <div className='grid gap-2'>
              <Label htmlFor={id}>{t('Input')}</Label>
              <Textarea
                id={id}
                value={form.input}
                disabled={props.disabled}
                className='min-h-24'
                placeholder={t('Enter the text to evaluate')}
                onChange={(e) => update({ ...form, input: e.target.value })}
              />
            </div>
            {form.questions.map((question, index) => {
              const fieldId = `${id}-question-${index}`
              return (
                <fieldset
                  key={fieldId}
                  className='grid min-w-0 gap-2'
                  disabled={props.disabled}
                >
                  <div className='flex items-center justify-between gap-2'>
                    <Label htmlFor={fieldId}>{t('Question')}</Label>
                    <div className='flex min-w-0 items-center gap-1'>
                      <Select
                        value={question.type}
                        disabled={props.disabled}
                        onValueChange={(value: DecisionType | null) => {
                          if (!value || value === question.type) return
                          const next = { ...question, type: value }
                          delete next.choices
                          delete next.levels
                          if (value === 'choice') next.choices = []
                          if (value === 'score') next.levels = []
                          updateQuestion(index, next)
                        }}
                      >
                        <SelectTrigger
                          size='sm'
                          aria-label={t('Question type')}
                        >
                          <SelectValue>{typeLabels[question.type]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {decisionTypes.map((type) => (
                            <SelectItem key={type} value={type}>
                              {typeLabels[type]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {form.questions.length > 1 && (
                        <Button
                          type='button'
                          size='icon-sm'
                          variant='ghost'
                          aria-label={t('Remove question')}
                          onClick={() =>
                            update({
                              ...form,
                              questions: form.questions.filter(
                                (_, i) => i !== index
                              ),
                            })
                          }
                        >
                          <XIcon />
                        </Button>
                      )}
                    </div>
                  </div>
                  <Textarea
                    id={fieldId}
                    value={question.instructions}
                    placeholder={t('What should the model decide?')}
                    onChange={(e) =>
                      updateQuestion(index, {
                        ...question,
                        instructions: e.target.value,
                      })
                    }
                  />
                  {question.type !== 'predicate' && (
                    <div className='mt-2 grid gap-2'>
                      <Label htmlFor={`${fieldId}-options`}>
                        {question.type === 'choice'
                          ? t('Choices (one per line)')
                          : t('Levels (lowest to highest)')}
                      </Label>
                      <Textarea
                        id={`${fieldId}-options`}
                        value={
                          question.type === 'choice'
                            ? (question.choices
                                ?.map((c) => c.value)
                                .join('\n') ?? '')
                            : (question.levels
                                ?.map((l) => l.label)
                                .join('\n') ?? '')
                        }
                        onChange={(e) => {
                          const lines = e.target.value.split('\n')
                          updateQuestion(
                            index,
                            question.type === 'choice'
                              ? {
                                  ...question,
                                  choices: lines.map((value, i) => ({
                                    ...question.choices?.[i],
                                    value,
                                  })),
                                }
                              : {
                                  ...question,
                                  levels: lines.map((label, i) => ({
                                    ...question.levels?.[i],
                                    label,
                                  })),
                                }
                          )
                        }}
                      />
                    </div>
                  )}
                </fieldset>
              )
            })}
            <Button
              variant='ghost'
              type='button'
              size='sm'
              disabled={props.disabled}
              className='-ms-2 justify-self-start'
              onClick={() =>
                update({
                  ...form,
                  questions: [...form.questions, emptyDecisionQuestion],
                })
              }
            >
              <PlusIcon />
              {t('Add question')}
            </Button>
          </>
        )}
      </TabsContent>
      <TabsContent value='json'>
        <JsonCodeEditor
          ariaLabel={t('Request body')}
          value={props.draft}
          onChange={props.onChange}
          aria-invalid={!props.body}
          disabled={props.disabled}
          heightClassName='h-80'
        />
        {!props.body && (
          <p role='alert' className='text-destructive mt-2 text-sm'>
            {t('JSON must be an object')}
          </p>
        )}
      </TabsContent>
    </Tabs>
  )
}
