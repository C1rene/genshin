import plugin from '../../../lib/plugins/plugin.js'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import fetch from 'node-fetch'
import yaml from 'yaml'
import Cfg from '../model/Cfg.js'
import NoteUser from '../model/mys/NoteUser.js'
import MysApi from '../model/mys/mysApi.js'
import { isDomesticUid, isDomesticContext } from '../model/mys/serverType.js'
import { games, parsePayLink, PayData, PayError } from '../model/payLogRequest.js'
import { mergeRecords, renderImgData } from '../model/payLogData.js'

const command = /^#?(原神|星铁|星穹铁道|绝区零|\*|%|％)?(刷新|更新)?(充值|消费|氪金)(记录|统计)(帮助)?$/
const serviceLink = /https:\/\/\S*(?:user-game-search|self-help-query|nap-self-help|hk4e_self_help_query|hkrpg_self_help_inquiry|nap_self_help_query|bill-record-user|customer-claim|player-log|user\.mihoyo\.com|auth_appid=csc)/i
const pending = new Set()

function gameOf (prefix, e) {
  if (prefix === '原神') return 'gs'
  if (['星铁', '星穹铁道', '*'].includes(prefix)) return 'sr'
  if (prefix) return 'zzz'
  return e.game || (e.isSr ? 'sr' : e.isZzz ? 'zzz' : 'gs')
}

// 只读取发起者自己的当前角色，不接受 @ 或指定 UID 代查。
async function currentRole (e, game) {
  // 消费信息只允许登录绑定者查看，不沿用战绩查询的主子账号代查。
  const owner = String(e.originalUserId || e.user_id || '')
  if (!owner || /[\\/\0]/.test(owner) || owner === '.' || owner === '..' || /^[A-Za-z]:/.test(owner)) throw new PayError('用户标识无效')
  const user = await NoteUser.create(owner)
  const uid = String(user.getUid(game) || '')
  if (uid && !isDomesticUid(uid, game)) throw new PayError('仅支持国服充值记录')
  const role = uid && user.getUidData(uid, game)
  const mys = role?.type === 'ck' && user.mysUsers[role.ltuid]
  if (!/^\d{6,10}$/.test(uid) || !mys?.ck || !mys.hasUid(uid, game) || String(mys.ltuid) !== MysApi.getLtuid(mys.ck)) {
    throw new PayError(`请先登录绑定本人的${games[game].name}账号，并切换到对应的已登录 UID`)
  }
  const api = new MysApi(uid, mys.ck, { game, device: mys.device, log: false })
  if (mys.type !== 'mys' || !api.server || !isDomesticContext(api.server)) {
    throw new PayError('仅支持国服充值记录，请检查已绑定角色的区服')
  }
  return { owner, game, uid, region: api.server, mys, api }
}

async function getPayKey ({ owner, mys, api }) {
  const sks = await Cfg.getsks(false, owner)
  const sk = sks[`${mys.ltuid}_${owner}`]
  if (!sk?.sk || String(sk.userId) !== owner || String(sk.stuid) !== String(mys.ltuid) || sk.type !== 'mys') {
    throw new PayError('未找到当前角色的有效登录信息，请重新绑定本人账号或私聊使用官方客服查询链接')
  }
  api.cookie = sk.sk
  const result = await api.getData('AuthKey', { auth_appid: 'csc' }, false, true)
  if (Number(result?.retcode) !== 0 || !result?.data?.authkey) throw new PayError('客服授权失败，请重新登录本人账号')
  return result.data.authkey
}

function load (file) {
  if (!fs.existsSync(file)) return {}
  const data = yaml.parse(fs.readFileSync(file, 'utf8'))
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new PayError('充值存档格式异常，未覆盖原存档')
  return data
}

function save (file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.${randomUUID()}.tmp`
  try {
    fs.writeFileSync(temp, yaml.stringify(data), { flag: 'wx', mode: 0o600 })
    fs.renameSync(temp, file)
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp)
  }
}

export class payLog extends plugin {
  dirPath = path.resolve('./data/payLog')

  constructor () {
    super({
      name: '充值记录', dsc: '原神、星铁、绝区零充值记录与消费统计', event: 'message', priority: 299,
      rule: [
        { reg: command, fnc: 'payLog' },
        { reg: serviceLink, fnc: 'getAuthKey', log: false }
      ]
    })
  }

  async payLog (e) {
    const match = command.exec(e.msg)
    if (!match) return false
    const game = gameOf(match[1], e)
    if (!Object.hasOwn(games, game)) return false
    if (match[5]) return this.payLogHelp(e)
    return this.query(e, game, Boolean(match[2]))
  }

  async getAuthKey (e) {
    if (/auth_appid=webview_gacha|gacha_info|gacha_record|get(?:ld)?gachalog/i.test(e.msg)) return false
    if (!e.msg.includes('authkey=')) return false
    if (e.isGroup || e.group) {
      await e.reply('客服链接含登录授权，请立即撤回，不要在群内发送。')
      return true
    }
    const link = parsePayLink(e.msg)
    if (!link) {
      await e.reply('无法识别国服官方客服自助查询链接，请检查游戏和区服。')
      return true
    }
    return this.query(e, link.game, true, link)
  }

  async query (e, game, update, link) {
    if (e.at) return e.reply('充值记录仅限查询本人当前角色')
    let lock
    try {
      const role = await currentRole(e, game)
      const { uid, owner, region } = role
      if (link?.region && link.region !== region) throw new PayError('客服链接与当前角色区服不符')
      // 按游戏、用户和角色隔离国服流水。
      const userKey = encodeURIComponent(owner)
      const file = path.join(this.dirPath, game, 'cn', userKey, `${uid}.yaml`)
      if (pending.has(file)) return e.reply('该角色的充值记录正在更新，请稍候')
      lock = file
      pending.add(lock)
      let data = load(file)
      if (fs.existsSync(file) && (String(data.uid) !== uid || data.game !== game || data.region !== region ||
        data.overseas !== false || !Array.isArray(data.rows))) throw new PayError('存档角色、区服或格式不符，未覆盖原存档')
      if (!data.uid || update) {
        await e.reply(`正在查询${games[game].name}充值记录，请稍候…`)
        const key = link?.authKey || await getPayKey(role)
        const client = new PayData(key, { game, uid, region, transport: fetch })
        const rows = await client.filtrateData()
        if (!rows.length) throw new PayError('官方本次未返回充值记录，原存档未变动')
        data = mergeRecords({ game, uid, region }, data.rows || [], rows)
        save(file, data)
      }
      const img = await renderImgData(data)
      await e.reply(await this.renderImg('genshin', 'html/payLog/payLog', img, { retType: 'base64' }))
    } catch (error) {
      await e.reply(error instanceof PayError ? error.message : '充值记录查询、存档或渲染失败，请稍后重试')
    } finally {
      if (lock) pending.delete(lock)
    }
    return true
  }

  payLogHelp (e) {
    return e.reply([
      '仅限查询本人当前已登录的国服角色，群聊结果全群可见。',
      '#充值记录 · 原神',
      '*充值记录 · 星穹铁道',
      '%充值记录 · 绝区零',
      '首次查询自动获取，之后查看存档。使用「更新」或「刷新」重新查询。',
      '「充值」「消费」「氪金」通用，结尾可用「记录」或「统计」。',
      '例如 #刷新消费记录、*更新氪金统计、%刷新充值记录。',
      '也可私聊发送本人的国服官方客服自助查询链接。请勿发送抽卡链接。',
      '金额按国服人民币标价估算，仅供参考。'
    ].join('\n'))
  }
}
