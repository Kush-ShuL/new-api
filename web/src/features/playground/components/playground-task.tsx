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
import { useMutation, useQuery } from '@tanstack/react-query'
import { BracesIcon, ImageIcon, ListChecksIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import {
  CodeBlock,
  CodeBlockCopyButton,
} from '@/components/ai-elements/code-block'
import { Loader } from '@/components/ai-elements/loader'
import { JsonCodeEditor } from '@/components/json-code-editor'
import { ModelGroupSelector } from '@/components/model-group-selector'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

import { getUserGroups, getUserModels } from '../api'
import {
  API_ENDPOINTS,
  DEFAULT_GROUP,
  PLAYGROUND_GROUP_HEADER,
} from '../constants'
import { getGroupFallback, parseRequestErrorDetails } from '../lib'
import {
  initialDecisionDraft,
  isDecisionReady,
} from '../lib/playground-decisions'
import {
  buildPlaygroundImageRequest,
  getPlaygroundImageSources,
} from '../lib/playground-images'
import { parsePlaygroundJSON } from '../lib/playground-json'
import type { PlaygroundTaskMode } from '../types'
import { PlaygroundDecisionResult } from './playground-decision-result'
import { PlaygroundDecisionSettings } from './playground-decision-settings'
import {
  PlaygroundImageSettings,
  type PlaygroundInputImage,
} from './playground-image-settings'

export function PlaygroundTask({ mode }: { mode: PlaygroundTaskMode }) {
  const { t } = useTranslation()
  const isImage = mode === 'image'
  const [group, setGroup] = useState(DEFAULT_GROUP as string)
  const [model, setModel] = useState('')
  const [prompt, setPrompt] = useState('')
  const [size, setSize] = useState('default')
  const [customSize, setCustomSize] = useState('')
  const [quality, setQuality] = useState('default')
  const [inputImage, setInputImage] = useState<PlaygroundInputImage | null>(
    null
  )
  const [draft, setDraft] = useState(isImage ? '' : initialDecisionDraft)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])
  const inputPreview = inputImage?.preview
  useEffect(() => {
    if (inputPreview) return () => URL.revokeObjectURL(inputPreview)
  }, [inputPreview])

  const groups = useQuery({
    queryKey: ['playground-groups'],
    queryFn: getUserGroups,
  })
  const selectedGroup = getGroupFallback(groups.data ?? [], group) ?? group
  const models = useQuery({
    queryKey: ['playground-models', selectedGroup],
    queryFn: () => getUserModels(selectedGroup),
    enabled: groups.isSuccess && Boolean(groups.data.length),
  })
  const withInputImage = Boolean(inputImage)
  const availableModels = useMemo(() => {
    const endpoint = isImage ? 'image-generation' : 'openai-decisions'
    const output = isImage ? 'image' : 'decision'
    return (models.data ?? []).filter((option) => {
      if (!option.endpoints?.includes(endpoint)) return false
      if (
        option.modelType &&
        option.modelType !== output &&
        !(mode === 'decision' && option.modelType === 'chat')
      ) {
        return false
      }
      if (
        option.outputModalities?.length &&
        !option.outputModalities.includes(output)
      ) {
        return false
      }
      if (isImage && option.inputModalities?.length) {
        return (
          option.inputModalities.includes('text') &&
          (!withInputImage || option.inputModalities.includes('image'))
        )
      }
      return true
    })
  }, [isImage, mode, models.data, withInputImage])
  const selectedModel =
    availableModels.find((option) => option.value === model)?.value ??
    availableModels[0]?.value ??
    ''
  const payload = parsePlaygroundJSON(draft)
  const requestedSize =
    size === 'custom' ? customSize.trim().replace(/\s*[x×]\s*/i, 'x') : size
  const customSizeInvalid =
    size === 'custom' && !/^[1-9]\d*x[1-9]\d*$/.test(requestedSize)
  const task = useMutation({
    meta: { errorToast: false },
    mutationFn: async (signal: AbortSignal) => {
      const extra = { ...payload }
      delete extra.group
      const { endpoint, body } = isImage
        ? buildPlaygroundImageRequest(
            {
              model: selectedModel,
              prompt,
              size: requestedSize === 'default' ? undefined : requestedSize,
              quality: quality === 'default' ? undefined : quality,
              file: inputImage?.file,
            },
            extra
          )
        : {
            endpoint: API_ENDPOINTS.DECISIONS,
            body: { ...extra, model: selectedModel },
          }
      const response = await api.post<unknown>(endpoint, body, {
        signal,
        skipErrorHandler: true,
        headers: {
          [PLAYGROUND_GROUP_HEADER]: encodeURIComponent(selectedGroup),
        },
      })
      return { response: response.data, questions: payload?.questions }
    },
  })
  const canSubmit =
    Boolean(payload && selectedModel) &&
    (isImage
      ? Boolean(prompt.trim()) && !customSizeInvalid
      : isDecisionReady(payload)) &&
    !task.isPending
  const imageSources = useMemo(
    () => (isImage ? getPlaygroundImageSources(task.data?.response) : []),
    [isImage, task.data]
  )

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit) return
    const controller = new AbortController()
    request.current = controller
    task.mutate(controller.signal)
  }

  function cancelRequest() {
    request.current?.abort()
    task.reset()
  }

  const title = isImage ? t('Image generation') : t('Decision test')
  const resultTitle = isImage ? t('Output Images') : t('Result')
  const EmptyIcon = isImage ? ImageIcon : ListChecksIcon

  return (
    <div
      data-playground-workspace
      className='grid min-h-0 flex-1 content-start overflow-y-auto @3xl/content:grid-cols-[clamp(19rem,32%,32rem)_minmax(0,1fr)] @3xl/content:grid-rows-[minmax(0,1fr)] @3xl/content:content-stretch @3xl/content:overflow-hidden'
    >
      <form
        aria-label={title}
        className='flex min-h-0 min-w-0 flex-col border-b @3xl/content:border-e @3xl/content:border-b-0'
        onSubmit={handleSubmit}
      >
        <div className='grid min-h-0 min-w-0 content-start gap-5 px-4 pt-5 sm:px-6 @3xl/content:flex-1 @3xl/content:overflow-y-auto @3xl/content:pb-4'>
          <h1 className='text-xl font-semibold tracking-tight'>{title}</h1>
          <ModelGroupSelector
            align='start'
            side='bottom'
            selectedModel={selectedModel}
            models={availableModels}
            onModelChange={setModel}
            selectedGroup={selectedGroup}
            groups={groups.data ?? []}
            onGroupChange={setGroup}
            disabled={task.isPending || groups.isPending}
            className='h-9 w-full max-w-full'
          />
          {models.isSuccess && !availableModels.length && (
            <p role='status' className='text-muted-foreground -mt-3 text-sm'>
              {t('No models available in this category')}
            </p>
          )}
          {isImage ? (
            <>
              <PlaygroundImageSettings
                prompt={prompt}
                size={size}
                customSize={customSize}
                customSizeInvalid={
                  customSizeInvalid && Boolean(customSize.trim())
                }
                quality={quality}
                inputImage={inputImage}
                disabled={task.isPending}
                onPromptChange={setPrompt}
                onSizeChange={setSize}
                onCustomSizeChange={setCustomSize}
                onQualityChange={setQuality}
                onImageChange={setInputImage}
              />
              <Collapsible>
                <CollapsibleTrigger
                  render={
                    <Button
                      type='button'
                      variant='ghost'
                      size='sm'
                      className='-ms-2'
                    />
                  }
                >
                  <BracesIcon aria-hidden='true' />
                  {t('Extra parameters')}
                </CollapsibleTrigger>
                <CollapsibleContent className='pt-2'>
                  <JsonCodeEditor
                    ariaLabel={t('Extra parameters')}
                    aria-invalid={!payload}
                    disabled={task.isPending}
                    placeholder='{}'
                    value={draft}
                    onChange={setDraft}
                    heightClassName='h-28'
                  />
                </CollapsibleContent>
                {!payload && (
                  <p role='alert' className='text-destructive text-sm'>
                    {t('JSON must be an object')}
                  </p>
                )}
              </Collapsible>
            </>
          ) : (
            <PlaygroundDecisionSettings
              draft={draft}
              body={payload}
              disabled={task.isPending}
              onChange={setDraft}
            />
          )}
        </div>
        <div className='flex shrink-0 gap-2 px-4 py-4 sm:px-6'>
          {task.isPending && (
            <Button type='button' variant='outline' onClick={cancelRequest}>
              {t('Cancel')}
            </Button>
          )}
          <Button className='h-10 flex-1' type='submit' disabled={!canSubmit}>
            {task.isPending && <Loader />}
            {isImage ? t('Generate') : t('Run test')}
          </Button>
        </div>
      </form>
      <section
        aria-label={resultTitle}
        aria-busy={task.isPending}
        className='flex min-h-64 min-w-0 flex-col @3xl/content:min-h-0'
      >
        <h2 className='shrink-0 px-4 pt-5 pb-3 text-base font-medium sm:px-6'>
          {resultTitle}
        </h2>
        <div
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col p-4 sm:p-6 @3xl/content:overflow-y-auto',
            isImage &&
              'bg-[radial-gradient(var(--border)_0.85px,transparent_0.85px)] bg-size-[16px_16px]'
          )}
        >
          {task.isError && (
            <p
              role='alert'
              className='text-destructive text-sm [overflow-wrap:anywhere]'
            >
              {t(parseRequestErrorDetails(task.error).errorMessage)}
            </p>
          )}
          {task.isPending && (
            <div
              className='grid flex-1 place-items-center'
              role='status'
              aria-label={t('Loading...')}
            >
              <Loader />
            </div>
          )}
          {task.isIdle && (
            <Empty>
              <EmptyHeader>
                <EmptyMedia>
                  <EmptyIcon
                    className='text-muted-foreground size-6'
                    aria-hidden='true'
                  />
                </EmptyMedia>
                <EmptyTitle className='text-muted-foreground font-normal'>
                  {isImage
                    ? t('No images generated yet')
                    : t('Run a test to see the result')}
                </EmptyTitle>
              </EmptyHeader>
            </Empty>
          )}
          {task.isSuccess && !isImage && (
            <PlaygroundDecisionResult
              response={task.data.response}
              questions={task.data.questions}
            />
          )}
          {task.isSuccess &&
            isImage &&
            (imageSources.length > 0 ? (
              <div
                className={cn(
                  'grid flex-1 items-center justify-items-center gap-4',
                  imageSources.length > 1 &&
                    'content-start @2xl/content:grid-cols-2'
                )}
              >
                {imageSources.map((source) => (
                  <img
                    key={source}
                    src={source}
                    alt={t('Generated image')}
                    className='block max-h-[65svh] max-w-full rounded-lg object-contain @3xl/content:max-h-[calc(100svh-var(--app-header-height,0px)-8rem)]'
                    referrerPolicy='no-referrer'
                  />
                ))}
              </div>
            ) : (
              <CodeBlock
                code={JSON.stringify(task.data.response, null, 2) ?? ''}
                language='json'
                showToolbar
              >
                <CodeBlockCopyButton />
              </CodeBlock>
            ))}
        </div>
      </section>
    </div>
  )
}
