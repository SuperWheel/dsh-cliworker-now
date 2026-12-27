import { installHeaderAgentNames } from './header-agent-names.ts'
import { HarnessTokenTotals, headerListOwners, installHarnessTokenTotals } from './harness-token-totals.ts'
import { DshConversation } from './dsh-subagents.tsx'
import type { Context } from '@deepseek-ai/cordis'
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { PropsRuntime, PropsRenderSlots, SlotCore } from '@deepseek-ai/dsh-client-ui-slots'
import { Button, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { WorkspaceSelectedHandler } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import remoteContribution from 'dsh-cliworker-now/remote'
import { active } from '../shared/types.ts'
import { ApprovalSessionRetention } from './approval-session-retention.tsx'
import { Panel } from './panel.tsx'
import { NativePresentationProvider } from './native-presentation.tsx'
import { HarnessConversation, readHarnessConversationBinding } from './harness-conversation.tsx'
import { HarnessBindingRegistry } from './harness-binding-registry.ts'
import { HarnessNativeSessionSupports } from './harness-native-session-support.tsx'
import { HarnessPanelVisibleContext, installHarnessControlGuards } from './harness-control-guards.tsx'
import { installHarnessNativeContent } from './harness-native-content.tsx'
import { installHarnessNativeCommandMenu } from './harness-native-command-menu.tsx'
import { installHarnessReasoningRecords, reasoningRecordsStyles } from './harness-reasoning-records.tsx'
import { installHarnessNativeTelemetry } from './harness-native-telemetry.tsx'
import { HARNESS_COMMAND_SOURCE, installHarnessNativeCommands, type HarnessCommandFeatures } from './harness-native-commands.ts'
import { installHarnessWorkerGoal, workerGoalStyles } from './harness-worker-goal.tsx'
import { HarnessWorkerFork, HarnessForkNotice, installHarnessForkMenu, installHarnessForkRouting } from './harness-worker-fork.tsx'
import { installHarnessNativeAttachments } from './harness-native-attachments.ts'
import { useWorkers, type API } from './workers.ts'
import {
  styles,
  nativeChatStyles,
  modelPickerStyles,
  telemetryStyles,
  processStyles,
  contextInspectionStyles,
  nativeInteractionStyles,
  hoverFeedbackStyles,
  conversationInteractionStyles,
  settingsStyles,
  rolePresetStyles,
} from './styles.ts'
import { BrandIcon } from './icons.tsx'
import { cliUpdateSettingsStyles } from './cli-download-source.tsx'
import { cliUpdateStyles } from './cli-update-styles.ts'
import { installNativeJobOverlay } from './native-job-overlay.ts'
import { workerManagementStyles } from './management-styles.ts'
import { renameCopyStyles } from './rename-copy-styles.ts'
import { installClientLocale, t, useT } from './i18n.ts'
import { browserRootRecoveryEnv, installRootRecovery } from './root-recovery.ts'

const ID = 'dsh-cliworker-now'

export const inject = [
  'slots',
  'sidebarRightTabs',
  'sidebarRight',
  'remote',
  'configForms',
  'sessions',
  'conversation',
  'uiConversation',
  'uiSession',
  'uiWorkspace',
]
const installationKey = Symbol.for('dsh-cliworker-now.client.installation')
type Installation = { generation: symbol; release: () => Promise<void> }

export async function apply(ctx: Context): Promise<void> {
  const renderer = globalThis as typeof globalThis & { [installationKey]?: Installation }
  const previous = renderer[installationKey]?.release()
  const generation = Symbol()
  let cleanup: Promise<void> | undefined
  const child = ctx.plugin({
    name: ID,
    inject,
    async apply(scope: Context) {
      if (previous) await previous
      if (!cleanup && renderer[installationKey]?.generation === generation) installClient(scope)
    },
  })
  async function dispose() {
    // Cordis also owns the child. Join an unload already started by the parent,
    // and retain the predecessor barrier if a waiting generation is superseded.
    try {
      await child.dispose()
      while (child.inertia) await child.inertia
      await previous
    } finally {
      if (renderer[installationKey]?.generation === generation) delete renderer[installationKey]
    }
  }
  const release = () => (cleanup ??= dispose())
  renderer[installationKey] = { generation, release }
  ctx.effect(() => release, 'cliworker:window-installation')
  await child
}

function installClient(ctx: Context): void {
  installClientLocale(ctx)
  // A live enable/disable swaps the native UI sources and can blank the page; see root-recovery.ts.
  ctx.effect(
    () => installRootRecovery(browserRootRecoveryEnv(() => t('CLI Worker 刚刚启用或停用，DeepSeek Harness 需要完全退出后重新打开才能恢复界面。'), ctx)),
    'cliworker:root-recovery',
  )
  ctx.effect(() => ctx.remote.$mount(remoteContribution), 'cliworker:remote')
  ctx.inject(['remote:cliworker'], (scope) => {
    const remote = scope.remote,
      worker = remote.cliworker
    const api: API = { $stream: (options) => remote.$stream(options), cliworker: worker }
    scope.effect(() => installHeaderAgentNames(scope.slots, api))
    const nativeChatSettings = scope.configForms.get<{ transcriptView?: unknown }>('ui-chat')
    const harnessServices = { sessions: scope.sessions }
    const bindings = new HarnessBindingRegistry()
    scope.effect(() => () => bindings.clear())
    const tokenTotals = new HarnessTokenTotals()
    scope.effect(() => installHarnessTokenTotals(scope.uiSession, tokenTotals))
    scope.effect(() => installHarnessControlGuards(scope, bindings, api))
    scope.effect(() => installHarnessWorkerGoal(scope, bindings, api))
    const features: HarnessCommandFeatures = {
      goalReady: () => scope.slots.entries('conversation.input.dock').some((entry) => entry.options.id === 'goal'),
    }
    let forks: HarnessWorkerFork | undefined
    const forkListeners = new Set<() => void>()
    const subscribeForks = (listener: () => void) => { forkListeners.add(listener); return () => { forkListeners.delete(listener) } }
    const getForks = () => forks
    // feedbackUi is provided by Harness ui-message-feedback. Read it only in
    // its injected Cordis scope; the command source keeps the live callback.
    scope.inject(['feedbackUi' as never], (feedback) => {
      const ui = (feedback as unknown as { feedbackUi: { openSession(sessionId: string): void } }).feedbackUi
      feedback.effect(() => {
        const open = (sessionId: string) => ui.openSession(sessionId)
        features.openFeedback = open
        return () => { if (features.openFeedback === open) delete features.openFeedback }
      })
    })
    scope.inject(['uiWorkspace'], (navigation) => {
      navigation.effect(() => {
        const services = { sessions: navigation.sessions, uiConversation: navigation.uiConversation, uiWorkspace: navigation.uiWorkspace }
        const controller = new HarnessWorkerFork(services, bindings, api)
        forks = controller
        forkListeners.forEach((listener) => listener())
        features.fork = (sessionId) => { void controller.fork(sessionId) }
        features.forkReason = (sessionId) => controller.reason(sessionId)
        const releaseRouting = installHarnessForkRouting(services, controller)
        const releaseMenu = installHarnessForkMenu(navigation, bindings, controller)
        return () => {
          releaseMenu(); releaseRouting(); controller.dispose()
          if (forks === controller) {
            forks = undefined; delete features.fork; delete features.forkReason
            forkListeners.forEach((listener) => listener())
          }
        }
      })
    })
    scope.effect(() => installHarnessReasoningRecords(scope, bindings))
    const nativeTelemetry = installHarnessNativeTelemetry(scope, bindings, api)
    scope.effect(() => () => nativeTelemetry.dispose())
    scope.inject(['inputTriggers', 'commandUi'], (commands) => {
      commands.effect(() => {
        const attachments = installHarnessNativeAttachments({ sessions: scope.sessions, conversation: scope.conversation, inputTriggers: commands.inputTriggers }, bindings)
        const dispose = installHarnessNativeCommands(commands, bindings, api, attachments, features)
        const disposeMenu = installHarnessNativeCommandMenu(commands, bindings)
        return () => { disposeMenu(); dispose(); attachments.dispose() }
      })
    })
    function WorkerPanel(
      props: PropsRuntime<'sidebar.right.pane.tab'> & PropsRenderSlots<'cliworker.native.sidebar'> & {
        api: API
        openNativeSettings?: () => void
      },
    ) {
      useT()
      const { tab: { visible: panelVisible } } = props.useTabInfo()
      const address = props.useSession((session) => session.subagent?.address)
      const parentSessionId = address?.parentSessionId ?? props.sessionId
      return (
        <NativePresentationProvider source={nativeChatSettings}>
          <HarnessPanelVisibleContext.Provider value={panelVisible}>
          <Panel
            {...props}
            sessionId={parentSessionId}
            visible={panelVisible}
            activeHarnessSessionId={address?.childSessionId}
            renderSessionRetention={(workers) => (
              <ApprovalSessionRetention services={harnessServices} parentSessionId={parentSessionId} workers={workers} />
            )}
            renderDshConversation={(child) => (
              <DshConversation key={child.id} services={scope} child={child} api={api}
                renderConversation={(reference) => (
                  <props.SessionProvider session={reference}>
                    {props.renderSlot('cliworker.native.sidebar', { composerPresentation: 'main' })}
                  </props.SessionProvider>
                )}
              />
            )}
            renderHarnessConversation={(worker) => (
              <HarnessConversation
                key={worker.id}
                services={harnessServices}
                bindings={bindings}
                attachProjections={nativeTelemetry.attach}
                api={api}
                parentSessionId={parentSessionId}
                worker={worker}
                renderConversation={(reference) => (
                  <props.SessionProvider session={reference}>
                    {props.renderSlot('cliworker.native.sidebar', { composerPresentation: 'main', commandSource: HARNESS_COMMAND_SOURCE,
                      childImageUploads: worker.harnessConversation?.capabilities.attachments === true })}
                  </props.SessionProvider>
                )}
              />
            )}
          />
          </HarnessPanelVisibleContext.Provider>
        </NativePresentationProvider>
      )
    }
    let nativeSettingsOpen: (() => void) | undefined
    function NativeSettingsBridge({ open }: { open?: () => void }) {
      useEffect(() => {
        nativeSettingsOpen = open
        return () => {
          if (nativeSettingsOpen === open) nativeSettingsOpen = undefined
        }
      }, [open])
      return null
    }
    scope.effect(() =>
      scope.slots.inject('settings.section', () =>
        scope.slots.inject('shell.overlay', () => {
          // Harness 0.2.0-rc.2 compatibility: share the shell's existing root
          // handle. The renderer owns instance creation, binding and disposal;
          // we neither create its store nor redeclare its settings slots.
          // Use SlotCore's dynamic inspection signature; sidebar.settings is
          // owned by an optional native package, not declared by this plugin.
          const ledger: Pick<SlotCore, 'entriesOfSlot'> = scope.slots
          const handle = ledger.entriesOfSlot('sidebar.settings')[0]?.store
          if (
            !handle ||
            typeof handle === 'function' ||
            typeof handle.spec?.actions?.openSection !== 'function'
          )
            return () => {}
          const dispose = scope.slots.register(
            {
              name: 'shell.overlay',
              id: `${ID}.native-settings`,
              store: handle,
              inject: (actions) => ({
                open:
                  typeof actions.openSection === 'function' ? () => actions.openSection('models') : undefined,
              }),
            },
            NativeSettingsBridge,
          )
          return () => {
            nativeSettingsOpen = undefined
            dispose()
          }
        }),
      ),
    )
    scope.effect(() => {
      const style = document.createElement('style')
      style.textContent =
        styles +
        nativeChatStyles +
        modelPickerStyles +
        telemetryStyles +
        nativeInteractionStyles +
        hoverFeedbackStyles +
        conversationInteractionStyles +
        settingsStyles +
        cliUpdateSettingsStyles +
        cliUpdateStyles +
        rolePresetStyles +
        workerManagementStyles +
        renameCopyStyles +
        processStyles +
        contextInspectionStyles +
        reasoningRecordsStyles + workerGoalStyles
      document.head.append(style)
      return () => style.remove()
    })
    scope.effect(() => installNativeJobOverlay(document))
    scope.effect(() =>
      scope.sidebarRightTabs.register({
        id: ID,
        kind: 'cliworker',
        title: () => 'CLI Worker',
        guide: [
          {
            id: 'cliworker',
            order: 25,
            title: () => 'CLI Worker',
            description: () => t('查看各 CLI 子 Agent 的实时工作'),
            icon: () => <BrandIcon />,
          },
        ],
      }),
    )
    const openWorkspace: WorkspaceSelectedHandler = (workspaceId, adopt) =>
      scope.uiWorkspace.openWorkspace(workspaceId, adopt)
    scope.effect(() =>
      scope.slots.inject('sidebar.right.pane.tab', () =>
        scope.slots.register(
          {
            name: 'sidebar.right.pane.tab',
            key: ID,
            children: {
              'cliworker.native.sidebar': {
                kind: 'single',
                scope: 'session',
                inject: { openWorkspace },
              },
            },
            inject: () => ({
              api,
              openNativeSettings: () => {
                if (!nativeSettingsOpen) throw new Error(t('Harness 原生设置入口暂不可用'))
                nativeSettingsOpen()
              },
            }),
          },
          WorkerPanel,
        ),
      ),
    )
    scope.effect(() => installHarnessNativeContent(scope))
    function ListTotals({ parentSessionId }: { parentSessionId: string }) {
      const { snapshot, connecting } = useWorkers(api, parentSessionId)
      useLayoutEffect(() => {
        if (!connecting) tokenTotals.publish(parentSessionId, snapshot.tokenTotals)
      }, [snapshot, connecting, parentSessionId])
      return null
    }
    function Header({ sessionId, useSession, useSessions }: PropsRuntime<'conversation.session.header.utilities'>) {
      useT()
      const workerForks = useSyncExternalStore(subscribeForks, getForks)
      const address = useSession((session) => session.subagent?.address)
      const parentSessionId = address?.parentSessionId ?? sessionId
      const listOwners = useSessions((state) => headerListOwners(state.byId, sessionId, parentSessionId).join('\n'))
      const { snapshot, connecting } = useWorkers(api, parentSessionId)
      useLayoutEffect(() => {
        if (connecting) return
        tokenTotals.publish(parentSessionId, snapshot.tokenTotals)
        for (const worker of snapshot.workers) {
          if (worker.parentSessionId !== parentSessionId || !worker.harnessConversation) continue
          try {
            bindings.publish(
              readHarnessConversationBinding(worker.harnessConversation, parentSessionId),
              worker,
            )
          } catch {
            /* Invalid Host identity never scopes native controls. */
          }
        }
      }, [snapshot, connecting, parentSessionId])
      const seen = useRef(new Set<string>())
      useEffect(() => {
        seen.current.clear()
      }, [parentSessionId])
      const open = () => {
        if (scope.sidebarRight.mounted.getSnapshot() === sessionId) scope.sidebarRight.openTab('cliworker')
      }
      useEffect(() => {
        if (address) return
        const ids = snapshot.workers.filter((w) => active(w.status)).map((w) => w.runId)
        if (snapshot.configuring) ids.push('configuring')
        if (ids.some((id) => !seen.current.has(id))) {
          ids.forEach((id) => seen.current.add(id))
          open()
        }
      }, [snapshot, address])
      return (
        <>
          {listOwners && listOwners.split('\n').map((id) => <ListTotals key={id} parentSessionId={id} />)}
          <HarnessNativeSessionSupports bindings={bindings} conversation={scope.conversation} forks={workerForks} api={api} />
          {workerForks && <HarnessForkNotice forks={workerForks} />}
          <Tooltip label={t('打开 CLI Worker')} side="bottom" portal>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('打开 CLI Worker')}
              className="cwn-entry"
              icon={<BrandIcon size={16} />}
              onClick={open}
            />
          </Tooltip>
        </>
      )
    }
    scope.effect(() =>
      scope.slots.inject('conversation.session.header.utilities', () =>
        scope.slots.register({ name: 'conversation.session.header.utilities', id: ID, order: -20 }, Header),
      ),
    )
  })
}
