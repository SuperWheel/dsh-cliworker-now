import { LlmError } from '@deepseek-ai/dsh-llm'
import { CatalogChoiceUnavailable } from './catalog-choice-unavailable.ts'
import { SettingsCatalogCache } from './settings-catalog-cache.ts'
import { CliAccountBindingError } from './cli-account-binding.ts'
import { prepareFollowupCopy } from './followup-directory.ts'
import { publishSiblingOutsideTool } from './harness-model-guard.ts'
import type { NativeAttachment } from './native-attachments.mjs'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { type RunOrigin } from './native-approval-policy.ts'
import {
  CLI_LABELS,
  cliOf,
  workerName,
  type Preference,
  type TaskMode,
  type RoleSnapshot,
  type Worker,
} from '../shared/types.ts'
import { type WorkerPermissionReceipt } from '../shared/worker-permissions.ts'
import { type Submission } from './runtime.ts'
import { JOB_OUTPUT_BYTES, workerJobOutcome } from './worker-job-result.ts'
import type { ServiceContext } from './service-context.ts'

export { STOPPED_BY_USER_GUIDANCE } from './worker-job-result.ts'

export async function launch(
  this: ServiceContext,
  agent: Agent,
  title: string,
  prompt: string,
  preference: Preference,
  mode: TaskMode,
  workerId?: string,
  identity?: { agentName?: string; role?: RoleSnapshot; initiator?: Worker['initiator'] },
  signal: AbortSignal = this.disposed.signal,
  restartSourceId?: string,
  queuedAdmission?: { id: string; expectedRunId: string; priority?: boolean },
  preparationId?: string,
  submissionId?: string,
  attachments?: readonly NativeAttachment[],
  origin: RunOrigin = 'user',
  questionSessionId?: string,
): Promise<string> {
  const proof = workerId ? undefined : this.selectionProofs.get(preference)
  this.selectionProofs.delete(preference)
  if (workerId && !preparationId)
    return this.runtime.prepareFollowup(
      agent.id,
      workerId,
      signal,
      (control, id) =>
        this.launch(
          agent,
          title,
          prompt,
          preference,
          mode,
          workerId,
          identity,
          control,
          restartSourceId,
          queuedAdmission,
          id,
          submissionId,
          attachments,
          origin,
          questionSessionId,
        ),
      queuedAdmission,
      submissionId,
    )
  this.assertExecution(agent, true)
  const previous = workerId ? this.runtime.get(agent.id, workerId) : undefined
  this.assertAccessSupported(agent, cliOf(preference), previous?.level)
  this.runtime.assertCliEnabled(cliOf(preference))
  if (this.accounts.isBusy(cliOf(preference)))
    throw new Error('此 CLI 正在管理账号，请先关闭账号终端再启动任务')
  const project = this.project(agent)
  if (proof && proof.project !== project) throw new Error('项目已变更，请重新选择')
  if (previous?.isolation && previous.project !== project) throw new Error('项目已变更，请在原项目继续')
  await using copy = previous?.isolation
    ? await prepareFollowupCopy(this.runtime, previous, signal)
    : undefined
  const directory = previous?.isolation?.path ?? project
  const cli = cliOf(preference)
  let currentBinding: string | undefined
  if (
    proof &&
    proof.parent === agent.id &&
    proof.cli === cli &&
    proof.model === preference.model &&
    proof.effort === preference.effort
  ) {
    try {
      currentBinding = await this.readAccountBinding(cli, this.backend, this.options, project, signal)
    } catch (error) {
      signal.throwIfAborted()
      if (!(error instanceof CliAccountBindingError)) throw error
      // Inconclusive identity cannot reuse a proof. Fall through to full authorization.
    }
  }
  const catalogRevision = this.settingsCatalogs?.revision(cli) ?? 0
  const authorized =
    proof &&
    proof.binding === currentBinding &&
    proof.catalogRevision === this.settingsCatalogs?.revision(cli) &&
    proof.pathRevision === this.options?.cliExecutablePaths?.revision(cli)
      ? { binding: proof.binding, preference }
      : await this.authorizeChoice(
          preference,
          this.backend,
          this.options,
          directory,
          signal,
          currentBinding,
          agent,
        ).catch((error: unknown) => {
          if (workerId && error instanceof CatalogChoiceUnavailable) {
            signal.throwIfAborted()
            // The native picker reloads on open. Replace the stale display
            // snapshot without changing the Worker's preference or admitting it.
            this.settingsCatalogs ??= new SettingsCatalogCache(this.runtime.storage.directory)
            this.settingsCatalogs.remember(directory, error.snapshot, catalogRevision)
            throw new LlmError(
              '当前 CLI 已不再提供原模型或思考强度。本轮未启动，原会话已保留。请打开 Worker 输入框的模型菜单，重新选择模型和思考强度后重新发送。',
              'MODEL_UNSUPPORTED',
            )
          }
          throw error
        })
  const { binding, preference: authorizedPreference } = authorized
  if (authorizedPreference.model !== preference.model) throw new Error('模型与思考强度不匹配，请重新选择')
  if (!workerId) await this.dshSubagents.readDirectoryNames(agent.id, signal)
  signal.throwIfAborted()
  this.assertExecution(agent, true)
  this.runtime.assertCliEnabled(cliOf(preference))
  if (this.accounts.isBusy(cliOf(preference))) throw new Error('请先关闭账号终端')
  if (this.project(agent) !== project) throw new Error('项目已变更，请重新选择')
  if (restartSourceId) this.runtime.assertLegacyRestart(agent.id, restartSourceId)
  if (identity?.initiator && !workerId) this.runtime.assertSiblingCapacity(agent.id)
  let submission: Submission | undefined
  // Fixed when the turn is admitted: a later parent change applies from the next turn.
  let permission:
    | { permission: Pick<WorkerPermissionReceipt, 'level' | 'name' | 'source'>; permissionSummary: string }
    | undefined
  const publish = () =>
    agent.ctx.get('jobs')!.start({
      kind: 'cliworker',
      owner: agent.id,
      label: `${CLI_LABELS[cliOf(preference)]} · ${title} · ${workerId ? '续聊' : '新任务'}：${prompt.replace(/\s+/g, ' ').slice(0, 100)}`,
      outputLimitBytes: JOB_OUTPUT_BYTES,
      run: () => {
        const bridge = this.harnessConversation
        const submitted = this.runtime.submit(
          agent.id,
          project,
          title,
          prompt,
          preference,
          mode,
          workerId,
          { ...identity, origin },
          binding,
          queuedAdmission,
          preparationId,
          submissionId,
          attachments,
          bridge?.namesOnActivation && !workerId
            ? async (worker, taskSignal) => {
                signal.throwIfAborted()
                const admission = new AbortController()
                const cancel = () => admission.abort(signal.reason)
                signal.addEventListener('abort', cancel, { once: true })
                try {
                  const accepted = await bridge.ensure(agent, worker, {
                    initialRunId: worker.runId,
                    signal: AbortSignal.any([admission.signal, taskSignal]),
                  })
                  this.runtime.storage.save({ ...worker, harnessConversation: accepted })
                  worker.harnessConversation = accepted
                  this.runtime.storage.workers.set(worker.id, worker)
                  this.runtime.changed()
                } finally {
                  signal.removeEventListener('abort', cancel)
                }
              }
            : undefined,
          workerId && 'doubao' in authorized && authorized.doubao ? authorized : undefined,
        )
        copy?.admit()
        submission = submitted
        const admittedPermission = (permission = this.permissionReceipt(agent, submitted.worker))
        // Approvals of this exact turn surface where it was started.
        const runId = submitted.worker.runId
        if (runId) {
          const origins = (this.runOrigins ??= new Map())
          origins.set(runId, origin)
          if (questionSessionId) (this.runQuestionSessions ??= new Map()).set(runId, questionSessionId)
          void submitted.done.finally(() => {
            origins.delete(runId)
            this.runQuestionSessions?.delete(runId)
          })
        }
        return {
          cancel: submitted.cancel,
          done: submitted.done.then((worker) => workerJobOutcome(worker, prompt, admittedPermission)),
        }
      },
    })
  const id = identity?.initiator ? publishSiblingOutsideTool(publish) : publish()
  if (!submission) throw new Error('Harness did not publish the worker job')
  this.nativeRunDone.set(submission.worker.runId, { workerId: submission.worker.id, done: submission.done })
  const runId = submission.worker.runId
  void submission.done.then(
    (outcome) => {
      if (!this.disposed.signal.aborted) this.completedRuns.retain(outcome)
      this.nativeRunDone.delete(runId)
    },
    () => {
      this.nativeRunDone.delete(runId)
    },
  )
  try {
    this.runtime.attachJob(submission.worker, id)
    await submission.nameReady
  } catch (error) {
    // Admission already happened. Do not leave a process running without a
    // receipt when the job binding cannot be persisted.
    const admitted = submission
    const outcomes = await Promise.allSettled([
      Promise.resolve().then(() => admitted.cancel()),
      admitted.done,
    ])
    const failures = outcomes.filter((item): item is PromiseRejectedResult => item.status === 'rejected')
    if (failures.length)
      throw new AggregateError(
        [error, ...failures.map((item) => item.reason)],
        '任务登记失败；取消或清理报告异常',
      )
    throw error
  }
  return JSON.stringify({
    cli: cliOf(submission.worker.preference),
    workerId: submission.worker.id,
    agentName: workerName(submission.worker),
    runId: submission.worker.runId,
    jobId: id,
    status: submission.worker.status,
    model: submission.worker.preference.model,
    effort: submission.worker.preference.effort,
    // Report this tier as is; a Worker without its own level follows the parent preset.
    ...(permission ?? this.permissionReceipt(agent, submission.worker)),
  })
}
