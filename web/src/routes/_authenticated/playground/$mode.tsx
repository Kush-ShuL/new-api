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
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'

import { Main } from '@/components/layout'
import { PlaygroundTask } from '@/features/playground/components/playground-task'
import type { PlaygroundTaskMode } from '@/features/playground/types'
import { isSidebarModuleEnabled } from '@/lib/nav-modules'

export const Route = createFileRoute('/_authenticated/playground/$mode')({
  beforeLoad: ({ params }): { playgroundMode: PlaygroundTaskMode } => {
    if (!isSidebarModuleEnabled('chat', 'playground')) {
      throw redirect({ to: '/dashboard' })
    }
    if (params.mode !== 'image' && params.mode !== 'decision') throw notFound()
    return { playgroundMode: params.mode }
  },
  component: PlaygroundTaskPage,
})

function PlaygroundTaskPage() {
  const { playgroundMode } = Route.useRouteContext()
  return (
    <Main className='p-0'>
      <PlaygroundTask key={playgroundMode} mode={playgroundMode} />
    </Main>
  )
}
