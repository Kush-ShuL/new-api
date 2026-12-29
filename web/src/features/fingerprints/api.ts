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
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export type Target = { channel_id: number; model: string }
export type Choice = Target & {
  channel: string
  icon?: string
  endpoint: string
}
export type Plan = { targets: Target[]; hours: number }
export type Report = Choice & {
  decision: string
  consistency?: Verdict
  used: number
  numbers: number
  matches:
    | {
        model: string
        display_name: string
        probability: number | null
        score: number
      }[]
    | null
}
type Batch = { bank: string; completed: number; reports: Report[] | null }
export type Run = {
  task_id: string
  status: string
  created_at: number
  payload: Plan
  result: Batch | null
  state: Batch | null
  error: string
}
export type Dashboard = { choices: Choice[]; schedule: Plan; runs: Run[] }

export const targetKey = (v: Target) => `${v.channel_id}:${v.model}`
export const running = (v?: Run) =>
  v?.status === 'pending' || v?.status === 'running'
const path = '/api/channel/fingerprints'
export type Verdict = 'match' | 'mismatch' | 'unknown'
export type Observation = Target & {
  id: number
  channel: string
  time: number
  verdict: Verdict
  prediction?: string
  probability?: number
  decision: string
  scheduled: boolean
}
export type CalendarData = { choices: Choice[]; events: Observation[] }
export async function fetchCalendar(): Promise<CalendarData> {
  const res = await api.get(path, { params: { view: 'overview' } })
  return requireServerSuccess(res.data).data
}
export async function fetchDashboard(): Promise<Dashboard> {
  const res = await api.get(path)
  return requireServerSuccess(res.data).data
}
export async function submitPlan(input: {
  action: 'run' | 'schedule'
  plan: Plan
}) {
  const res = await api.post(`${path}/${input.action}`, input.plan)
  return requireServerSuccess(res.data)
}
