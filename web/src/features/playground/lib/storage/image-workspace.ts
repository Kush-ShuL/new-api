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
import type { PlaygroundInputImage } from '../playground-images'

export type PlaygroundTaskForm = {
  group: string
  model: string
  prompt: string
  size: string
  customSize: string
  quality: string
  draft: string
}

export type PlaygroundTaskSnapshot = {
  form: PlaygroundTaskForm
  images: PlaygroundInputImage[]
  result: { response: unknown; questions?: unknown } | null
}

const STORE = 'workspaces'
let database: Promise<IDBDatabase> | undefined

function openImageDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('new-api-playground-images', 1)
    request.addEventListener('upgradeneeded', () =>
      request.result.createObjectStore(STORE)
    )
    request.addEventListener('error', () => reject(request.error))
    request.addEventListener('success', () => {
      const db = request.result
      db.addEventListener('versionchange', () => {
        db.close()
        database = undefined
      })
      resolve(db)
    })
  }).catch((error: unknown) => {
    database = undefined
    throw error
  })
  return database
}

export async function readImageWorkspace(
  owner: number
): Promise<Partial<PlaygroundTaskSnapshot>> {
  const db = await openImageDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE)
    const store = tx.objectStore(STORE)
    const form = store.get([owner, 'form'])
    const images = store.get([owner, 'images'])
    const result = store.get([owner, 'result'])
    tx.addEventListener('complete', () =>
      resolve({
        form: form.result,
        images: images.result,
        result: result.result,
      })
    )
    tx.addEventListener('abort', () => reject(tx.error))
  })
}

export async function writeImageWorkspace(
  owner: number,
  patch: Partial<PlaygroundTaskSnapshot>
): Promise<void> {
  const db = await openImageDatabase()
  return new Promise((resolve, reject) => {
    // Separate records keep typing in the prompt from cloning the images again.
    const tx = db.transaction(STORE, 'readwrite')
    for (const [key, value] of Object.entries(patch)) {
      tx.objectStore(STORE).put(value, [owner, key])
    }
    tx.addEventListener('complete', () => resolve())
    tx.addEventListener('abort', () => reject(tx.error))
  })
}
