import { useEffect, useRef, useState } from 'react'
import {
  Button,
  StateDot,
  Input,
  Menu,
  MenuItemButton,
  IconChevronDownOutlineRegular,
  IconChevronRightOutlineRegular,
  IconCheckOutlineRegular,
  type MenuEntry,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  active,
  cliOf,
  CLI_LABELS,
  type CliId,
  type ModelChoice,
  type Preference,
  type Worker,
} from '../shared/types.ts'
import { modelName } from '../shared/models.ts'
import { displayModelName, visibleModelChoices } from '../shared/model-presentation.ts'
import { value, type API } from './workers.ts'
import { operationMessage } from './operation-error.ts'
import { effortLabel, t, useT } from './i18n.ts'
import { BrandIcon } from './icons.tsx'
import { hostText } from './operation-error.ts'

/** Native menu primitive with the same model / effort drill-in flow as Harness ModelSelect. */
export function WorkerModelMenu({
  worker,
  api,
  sessionId,
  disabled,
  disabledReason,
}: {
  worker: Worker
  api: API
  sessionId: string
  disabled: boolean
  disabledReason?: string
}) {
  useT()
  const cli = cliOf(worker.preference)
  const [open, setOpen] = useState(false)
  const [pane, setPane] = useState<'root' | 'model' | 'effort'>('root')
  const [catalog, setCatalog] = useState<{ cli: CliId; models: ModelChoice[] }>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState(worker.preference)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    setSelection(worker.preference)
  }, [worker.id, worker.preference.model, worker.preference.effort, worker.preference.cli])
  useEffect(() => {
    if (!worker.conversationId) return
    const controller = new AbortController()
    setLoading(true)
    setCatalog(undefined)
    setError('')
    void api.cliworker
      .catalogForWorker(sessionId, worker.id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        const next = JSON.parse(value(result))
        if (next.cli !== cli) throw new Error(t('收到不匹配的 CLI 模型目录，请重试'))
        if (!Array.isArray(next.models) || !next.models.length)
          throw new Error(hostText(next.notice) || t('此 CLI 未返回可用模型，请登录或刷新重试'))
        setCatalog(next)
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setCatalog(undefined)
          setError(operationMessage(e))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [api, sessionId, worker.id, worker.conversationId, cli, attempt])
  const identity = modelName(selection)
  const chosen = catalog?.models.find(
    (m) => m.id === identity || Object.values(m.variants ?? {}).includes(selection.model),
  )
  const visible = visibleModelChoices(catalog?.models ?? [], selection.model)
  const name = visible.find((model) => model.id === chosen?.id)?.label ?? displayModelName(selection)
  const locked = disabled || saving || active(worker.status)
  const choicesLocked = locked || loading || !catalog || !!error
  const close = () => {
    if (!saving) {
      setOpen(false)
      setPane('root')
      setQuery('')
    }
  }
  const save = async (next: Preference) => {
    if (
      choicesLocked ||
      next.cli !== cli ||
      !catalog?.models.some((item) => item.id === next.model && item.efforts?.includes(next.effort))
    )
      return
    setSaving(true)
    setError('')
    try {
      value(await api.cliworker.configureWorker(sessionId, worker.id, JSON.stringify(next)))
      if (alive.current) {
        setSelection(next)
        setOpen(false)
        setPane('root')
        setQuery('')
      }
    } catch (e) {
      if (alive.current) setError(operationMessage(e))
    } finally {
      if (alive.current) setSaving(false)
    }
  }
  const cell = (label: string, text: string) => (
    <span className="cwn-model-cell">
      <span>{label}</span>
      <span className="cwn-model-cell-value">{text}</span>
      <IconChevronRightOutlineRegular size={12} />
    </span>
  )
  const items: MenuEntry[] =
    pane === 'root'
      ? [
          { id: 'model', label: cell(t('模型'), name), disabled: choicesLocked },
          {
            id: 'effort',
            label: cell(t('思考强度'), effortLabel(selection.effort)),
            disabled: choicesLocked || !chosen,
          },
        ]
      : [
          { id: 'back', label: t('‹ 返回'), disabled: saving },
          ...(pane === 'effort'
            ? (chosen?.efforts ?? []).map((e) => ({ id: e, label: effortLabel(e), disabled: choicesLocked }))
            : []),
        ]
  return (
    <Menu
      open={open}
      portal
      align="end"
      side="top"
      className="cwn-model-menu"
      listClassName="cwn-model-popover"
      items={items}
      selectedId={pane === 'effort' ? selection.effort : undefined}
      onClose={close}
      onSelect={(id) => {
        if (id === 'back') {
          setPane('root')
          return
        }
        if (choicesLocked) return
        if (pane === 'root') {
          setPane(id as 'model' | 'effort')
          return
        }
        if (pane === 'effort' && chosen?.efforts?.includes(id as Preference['effort']))
          void save({ cli, model: chosen.id, effort: id as Preference['effort'] })
      }}
      anchor={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cwn-compose-model"
          disabled={locked}
          aria-label={t('模型与强度')}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => (open ? close() : setOpen(true))}
          title={
            disabledReason ||
            (active(worker.status)
              ? t('本轮结束后可以修改模型与强度')
              : `${name} · ${effortLabel(selection.effort)}`)
          }
        >
          <span>{name}</span>
          <span className="cwn-model-effort">{effortLabel(selection.effort)}</span>
          <IconChevronDownOutlineRegular className="cwn-model-chevron" size={12} />
        </Button>
      }
    >
      {pane === 'model' && (
        <>
          <Input
            className="cwn-model-search"
            aria-label={t('搜索模型')}
            placeholder={t('搜索模型')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="cwn-model-provider">
            {cli === 'doubao' && (
              <>
                <BrandIcon cli={cli} size={16} />{' '}
              </>
            )}
            {CLI_LABELS[cli]}
          </div>
          {visible
            .filter((m) => `${m.id} ${m.label}`.toLowerCase().includes(query.toLowerCase()))
            .map((m) => (
              <MenuItemButton
                key={m.id}
                disabled={choicesLocked}
                onSelect={() => {
                  const effort = m.efforts?.includes(selection.effort) ? selection.effort : m.efforts?.[0]
                  if (effort) void save({ cli, model: m.id, effort })
                }}
              >
                <span className="cwn-model-cell">
                  <span title={m.label}>{m.label}</span>
                  {m.id === chosen?.id && <IconCheckOutlineRegular size={14} />}
                </span>
              </MenuItemButton>
            ))}
        </>
      )}
      {loading && (
        <div className="cwn-model-provider" role="status">
          <StateDot state="ongoing" size={14} /> {t('正在读取模型目录…')}
        </div>
      )}
      {saving && (
        <div className="cwn-model-provider" role="status">
          <StateDot state="ongoing" size={14} /> {t('正在保存模型设置…')}
        </div>
      )}
      {error && (
        <div className="cwn-model-feedback" role="status">
          {error}
          <Button type="button" variant="ghost" size="sm" onClick={() => retry((n) => n + 1)}>
            {t('重试')}
          </Button>
        </div>
      )}
    </Menu>
  )
}
