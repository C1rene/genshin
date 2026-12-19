import NoteUser from './mys/NoteUser.js'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'yaml'
import { replaceRecord, selectedUid, selectRecord } from './recordStore.js'

function read(file) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
  if (!text.trim()) throw new Error('文件为空')
  const records = yaml.parse(text)
  if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error('文件结构异常')
  for (const [uid, row] of Object.entries(records)) {
    if (!/^\d+$/.test(uid) || !row || typeof row !== 'object' || Array.isArray(row) ||
        (row.uid != null && String(row.uid) !== uid) || !Array.isArray(row.monthData)) {
      throw new Error('角色记录结构异常')
    }
  }
  return records
}

function failure(action, error) {
  logger.error('[充值记录] ' + action + '失败，' + (error.code || error.name))
  return '充值记录' + action + '失败，未覆盖原文件，请检查本地记录文件及读写权限'
}

export async function showPayLog(app, e, game) {
  let uid
  try {
    uid = await selectedUid(await NoteUser.create(e), game)
  } catch {
    await app.reply('无法读取当前角色，请稍后重试')
    return true
  }
  let records
  try {
    records = read(path.join(app.dirPath, e.user_id + '.yaml'))
  } catch (error) {
    await app.reply(failure('读取', error))
    return true
  }
  const result = selectRecord(uid, Object.keys(records), game, '充值')
  if (result.message) await app.reply(result.message)
  else await app.sendPayLog({ ...records[result.uid], uid: result.uid })
  return true
}

export function savePayLog(app, data) {
  const uid = String(data?.uid || '')
  if (!/^\d+$/.test(uid) || !Array.isArray(data.monthData)) return '充值记录缺少有效的角色信息或月份数据，未保存'
  const file = path.join(app.dirPath, app.e.user_id + '.yaml')
  try {
    const records = read(file)
    records[uid] = data
    replaceRecord(file, yaml.stringify(records))
  } catch (error) {
    return failure('保存', error)
  }
}
