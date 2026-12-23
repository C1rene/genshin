import { isDomesticUid } from './mys/serverType.js'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

// 先在目标目录写完临时文件，替换失败时保留原文件。
export function replaceRecord(file, text, backup = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    fs.writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
    if (backup && fs.existsSync(file)) {
      const previous = temp + '.bak'
      try {
        fs.copyFileSync(file, previous)
        fs.renameSync(previous, file + '.bak')
      } finally {
        if (fs.existsSync(previous)) fs.unlinkSync(previous)
      }
    }
    fs.renameSync(temp, file)
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp)
  }
}

// NoteUser.getUid 在未选择时会自动设置首个角色。优先读取保存的显式选择。
export async function selectedUid(user, game) {
  if (!user) throw new Error('账号信息不可用')
  const uid = user._games ? user._games[game]?.uid : await user.getUid?.(game)
  return String(uid || '').trim()
}

export function selectRecord(current, uids, game) {
  if (current && !isDomesticUid(current, game)) return { message: '仅支持国服角色记录' }
  uids = uids.filter(uid => isDomesticUid(uid, game))
  const cmd = game === 'sr' ? '*' : '#'
  if (current && uids.includes(current)) return { uid: current }
  if (!current && uids.length === 1) return { uid: uids[0] }
  if (!current && uids.length > 1) return { message: '有多个角色，请用【' + cmd + 'uid】选择角色后重试' }
  return { message: (current ? '当前角色' : '') + '暂无抽卡记录，请先发送【' + cmd + '更新抽卡记录】' }
}
