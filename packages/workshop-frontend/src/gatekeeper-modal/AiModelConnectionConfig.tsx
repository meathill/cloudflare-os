import { Fragment } from 'react'
import { Select, type PortalContainer } from '@cloudflare/kumo'
import type { AiChatAuthorInfo } from '@gadgets/workshop-shared/api'
import { ConnectionConfigField } from './ConnectionConfigField'

export interface AiModelConnectionConfigProps {
  chatModels: AiChatAuthorInfo[]
  decisionModels: AiChatAuthorInfo[]
  /** Fallback option when the binding's current model isn't in the viewer's available model list. */
  currentModelFallback?: { id: string; label: string }
  selectedModelId: string | undefined
  onSelectedModelIdChange: (id: string | undefined) => void
  /** Why there is no model to pick, said in place of the picker. */
  emptyNote?: string
  selectContainer?: PortalContainer
}

export function AiModelConnectionConfig({
  chatModels,
  decisionModels,
  currentModelFallback,
  selectedModelId,
  onSelectedModelIdChange,
  emptyNote,
  selectContainer,
}: AiModelConnectionConfigProps) {
  const knownModels = [...chatModels, ...decisionModels]
  const showFallback = Boolean(
    currentModelFallback && !knownModels.some(model => model.id === currentModelFallback.id),
  )
  const groups = [
    { label: '语言模型', models: chatModels },
    { label: '决策模型', models: decisionModels },
  ].filter(group => group.models.length > 0)

  return (
    <section className="grid gap-3">
      <ConnectionConfigField
        label="模型"
        description="语言模型生成文本，决策模型通过概率回答问题。"
      >
        {emptyNote ? <p className="text-sm text-kumo-subtle">{emptyNote}</p> : (
          <Select
            aria-label="选择 AI 模型"
            className="w-full text-sm [&_button]:!h-9"
            container={selectContainer}
            placeholder="选择 AI 模型"
            // Null rather than undefined while the models load, which would leave the Select
            // uncontrolled, ignoring the model it is given once they have.
            value={selectedModelId ?? null}
            onValueChange={(v) => onSelectedModelIdChange((v as string | null) ?? undefined)}
            renderValue={(id) =>
              knownModels.find((m) => m.id === id)?.name
                ?? (currentModelFallback?.id === id ? currentModelFallback.label : id)}
          >
            {showFallback && currentModelFallback && (
              <>
                <Select.Option value={currentModelFallback.id}>
                  {currentModelFallback.label}
                </Select.Option>
                {groups.length > 0 && <Select.Separator />}
              </>
            )}
            {groups.map((group, index) => (
              <Fragment key={group.label}>
                {index > 0 && <Select.Separator />}
                <Select.Group>
                  <Select.GroupLabel>{group.label}</Select.GroupLabel>
                  {group.models.map(model => (
                    <Select.Option key={model.id} value={model.id}>
                      {model.name}
                    </Select.Option>
                  ))}
                </Select.Group>
              </Fragment>
            ))}
          </Select>
        )}
      </ConnectionConfigField>
    </section>
  )
}
