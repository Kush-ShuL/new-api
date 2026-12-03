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
import { z } from 'zod'

import type { PlaygroundRequestBody } from '../types'

export const decisionTypes = ['predicate', 'choice', 'score'] as const
export type DecisionType = (typeof decisionTypes)[number]

const questionSchema = z.looseObject({
  type: z.enum(decisionTypes),
  instructions: z.string(),
  choices: z.array(z.looseObject({ value: z.string() })).optional(),
  levels: z.array(z.looseObject({ label: z.string() })).optional(),
})

// Rich content parts and native question extensions remain editable as JSON.
export const decisionFormSchema = z.looseObject({
  input: z.string(),
  questions: z.array(questionSchema),
})
export type DecisionForm = z.infer<typeof decisionFormSchema>
export const emptyDecisionQuestion = {
  type: 'predicate',
  instructions: '',
} as const
export const initialDecisionDraft = JSON.stringify(
  {
    input: '',
    questions: [emptyDecisionQuestion],
  },
  null,
  2
)

export function isDecisionReady(body: PlaygroundRequestBody | null): boolean {
  if (!body || !Array.isArray(body.questions) || !body.questions.length) {
    return false
  }
  if (
    typeof body.input === 'string'
      ? !body.input.trim()
      : !Array.isArray(body.input) || !body.input.length
  ) {
    return false
  }
  const form = decisionFormSchema.safeParse(body)
  if (!form.success) return true
  return form.data.questions.every((question) => {
    if (!question.instructions.trim()) return false
    if (question.type === 'predicate') return true
    const values =
      question.type === 'choice'
        ? question.choices?.map((entry) => entry.value.trim())
        : question.levels?.map((entry) => entry.label.trim())
    return Boolean(
      values &&
      values.length >= 2 &&
      values.every(Boolean) &&
      (question.type === 'score'
        ? values.length <= 10
        : new Set(values).size === values.length)
    )
  })
}
