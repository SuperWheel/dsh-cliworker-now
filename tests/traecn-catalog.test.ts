import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../src/host/process.ts'
import { discoverTraecnModels } from '../src/host/traecn-accounts.ts'
import { traecnMetadata } from './fixtures/traecn-metadata.ts'
import { capturedTraecnModels } from './fixtures/traecn-models.ts'

const captured = JSON.stringify(capturedTraecnModels, null, 2)
const windows = captured.replaceAll('\n', '\r\n')
const executable = 'C:\\Program Files\\TRAE\\traecli.exe'

async function discover(output: string, stderr = '', exitCode = 0) {
  const { backend, calls } = traecnMetadata((argv) =>
    argv.includes('status')
      ? { output: '', stderr: 'Logged in using Trae\r\n' }
      : { output, stderr, exitCode },
  )
  const models = await discoverTraecnModels(
    backend,
    DEFAULT_CONFIG,
    executable,
    'C:\\project',
    new AbortController().signal,
  )
  expect(calls.map((call) => call.argv)).toEqual([
    [executable, 'login', 'status'],
    [executable, 'models', '--json'],
  ])
  return models
}

describe('模拟 TRAE CN 目录查询，回放脱敏实采条目', () => {
  it.each([
    ['macOS 实采字段', captured, ''],
    ['模拟 CRLF', windows, ''],
    ['模拟 BOM 和 CRLF', '\uFEFF' + windows, ''],
    [
      '模拟 ANSI 和前置提示',
      '\uFEFF\x1b[33m[WARN] update available\x1b[0m\r\nLoading models...\r\n' + windows,
      '',
    ],
    ['模拟 stderr 提示', windows, 'update available\r\n'],
  ])('%s 只发布有原生 ID 的模型', async (_, output, stderr) => {
    await expect(discover(output, stderr)).resolves.toEqual([
      { id: 'Doubao-Seed-2.1-Turbo', label: 'Seed-2.1-Turbo', efforts: ['default'] },
      { id: 'Doubao-Seed-2.1-Pro', label: 'Seed-2.1-Pro-0915', efforts: ['default'] },
    ])
  })

  it('保留旧目录中仅有 config_name 的条目', async () => {
    await expect(discover('[{"config_name":"SIMULATED-old"}]')).resolves.toEqual([
      { id: 'SIMULATED-old', label: 'SIMULATED-old', efforts: ['default'] },
    ])
  })

  it.each([
    JSON.stringify(capturedTraecnModels.slice(0, 1)),
    '[{"config_name":"ok"},{"config_name":" "}]',
    '[{"config_name":"ok"},null]',
    '[{"config_name":"ok"},{"config_name":1}]',
    '[]\n' + captured,
    '{\n"models":\n' + captured + '\n}',
    captured + '\ntrailing text',
    captured.slice(0, -1),
    'No JSON output',
  ])('拒绝无效目录 #%#', async (output) => {
    await expect(discover(output)).rejects.toThrow('TRAE CN 模型目录格式无效')
  })

  it('保留 stderr 套餐限制与非零退出错误', async () => {
    const reason = 'Current Trae enterprise plan does not support CLI usage.'
    await expect(discover(captured, reason)).rejects.toThrow(reason)
    await expect(discover(captured, 'error', 1)).rejects.toThrow('TRAE CN 模型查询失败')
  })
})
