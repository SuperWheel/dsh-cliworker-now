import { NATIVE_TRANSPORTS } from './native-worker.ts'
import type { CliId } from '../shared/types.ts'

/** Unknown transport at tool entry defers the Kimi check to admission. */
export function readOnlyDispatchError(cli: CliId, transport?: string | null): string | undefined {
  if (cli === 'kimi' && transport !== undefined && transport !== NATIVE_TRANSPORTS.kimi)
    return 'Kimi 非交互模式不支持只读派遣'
  if (cli === 'doubao') return '豆包 CLI 不支持规划模式'
  if (cli === 'qoder' || cli === 'qodercn') return 'Qoder 当前 ACP 未公开只读规划模式，无法安全执行规划任务'
}
