import { EFFORTS, type ModelChoice } from '../shared/types.ts'

const INVALID_CATALOG = '豆包 CLI 返回的模型目录无法识别，请在终端检查 model list --json'

export function parseDoubaoCatalog(stdout: string): ModelChoice[] {
  try {
    const response = JSON.parse(stdout)
    const result = response?.result
    if (
      response?.type !== 'result' ||
      response.subtype !== 'success' ||
      response.is_error !== false ||
      result?.type !== 'model_list' ||
      !Array.isArray(result.models)
    )
      throw new Error()
    const ids = new Set<string>()
    const models: ModelChoice[] = []
    for (const item of result.models) {
      if (
        typeof item?.id !== 'string' ||
        !item.id.trim() ||
        typeof item.name !== 'string' ||
        !item.name.trim() ||
        ids.has(item.id) ||
        !Array.isArray(item.efforts) ||
        typeof item.is_default !== 'boolean'
      )
        throw new Error()
      const efforts = EFFORTS.filter((effort) => effort !== 'default' && item.efforts.includes(effort))
      const defaultEffort = efforts.find((effort) => effort === item.default_effort)
      if (!defaultEffort) throw new Error()
      ids.add(item.id)
      models.push({
        id: item.id,
        label: item.name,
        efforts: ['default', ...efforts],
        defaultEffort,
        isDefault: item.is_default,
      })
    }
    return models.sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
  } catch {
    throw new Error(INVALID_CATALOG)
  }
}
