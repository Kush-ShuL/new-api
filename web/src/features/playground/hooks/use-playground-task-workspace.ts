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
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { createStore } from 'zustand/vanilla'

import { useAuthStore } from '@/stores/auth-store'

import { DEFAULT_GROUP } from '../constants'
import { initialDecisionDraft } from '../lib/playground-decisions'
import {
  readImageWorkspace,
  writeImageWorkspace,
  type PlaygroundTaskSnapshot,
} from '../lib/storage/image-workspace'
import type { PlaygroundTaskMode } from '../types'

type Workspace = PlaygroundTaskSnapshot & {
  request: AbortController | null
  error: string | null
}

function createWorkspace(
  mode: PlaygroundTaskMode,
  saved: Partial<PlaygroundTaskSnapshot> = {}
) {
  return createStore<Workspace>(() => ({
    form: {
      group: DEFAULT_GROUP,
      model: '',
      prompt: '',
      size: 'default',
      customSize: '',
      quality: 'default',
      draft: mode === 'decision' ? initialDecisionDraft : '',
      ...saved.form,
    },
    images: saved.images ?? [],
    result: saved.result ?? null,
    request: null,
    error: null,
  }))
}

export function usePlaygroundTaskWorkspace(mode: PlaygroundTaskMode) {
  const { t } = useTranslation()
  const owner = useAuthStore((state) => state.auth.user?.id)
  const local = useMemo(() => createWorkspace(mode), [mode])
  const image = useQuery({
    queryKey: ['playground-image-workspace', owner ?? null],
    enabled: mode === 'image',
    initialData: mode === 'image' && owner == null ? local : undefined,
    staleTime: 'static',
    gcTime: Infinity,
    networkMode: 'always',
    structuralSharing: false,
    queryFn: async () => {
      if (owner == null) return createWorkspace('image')
      const snapshot = await readImageWorkspace(owner).catch(() => {
        toast.error(t('Failed to load'), { id: 'playground-image-load' })
        return {}
      })
      const store = createWorkspace('image', snapshot)
      store.subscribe((state, previous) => {
        const patch: Partial<PlaygroundTaskSnapshot> = {}
        if (state.form !== previous.form) patch.form = state.form
        if (state.images !== previous.images) patch.images = state.images
        if (state.result !== previous.result) patch.result = state.result
        if (Object.keys(patch).length) {
          void writeImageWorkspace(owner, patch).catch(() =>
            toast.error(t('Failed to save'), { id: 'playground-image-save' })
          )
        }
      })
      return store
    },
  })
  return {
    store: mode === 'image' ? (image.data ?? local) : local,
    restoring: mode === 'image' && !image.data,
  }
}
