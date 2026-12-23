import NoteUser from './mys/NoteUser.js'
import MysUser from './mys/MysUser.js'
import common from '../../../lib/common/common.js'
import MysApi from './mys/mysApi.js'
import fs from 'node:fs'
import yaml from 'yaml'
import _ from 'lodash'
import SignPermission from './SignPermission.js'
import VerificationStats from './VerificationStats.js'
import { emitLtuidBindingChanged } from './AccountBindingEventBridge.js'
import { skAccountId, isDomesticUid, isDomesticContext } from './mys/serverType.js'
let sqlite3
try {
  sqlite3 = (await import('sqlite3')).default
} catch (err) {
  logger.error('导入sqlite3失败，本插件不支持Yunzai-Bot，非Yunzai-Bot请检查依赖')
}

const _path = process.cwd().replace(/\\/g, '/')
const configCache = new Map()

class Cfg {
  constructor() {
    this.file = `${_path}/plugins/genshin/config`
    this.defile = `${_path}/plugins/genshin/defSet`
    this.resfile = `${_path}/plugins/genshin/resources/`
    this.dir = `${_path}/plugins/genshin/yaml`
  }

  get api(){ return this.getConfig('api') }

  getMysVersions(config = this.getConfig('config')) {
    return { mysAppVersion: config.mysAppVersion, mysSdkVersion: config.mysSdkVersion }
  }

  getDsSalt(field, config = this.getConfig('config')) {
    return config[field]
  }

  /** 用户配置 */
  getConfig(app, y = true) {
    const file = this.file + '/' + app + '.yaml'
    if (!y) return fs.readFileSync(file, 'utf8')
    const stat = fs.statSync(file, { bigint: true })
    const version = [stat.ino, stat.mtimeNs, stat.ctimeNs, stat.size].join('/')
    let entry = configCache.get(file)
    if (!entry || entry.version !== version) {
      entry = { version, value: yaml.parse(fs.readFileSync(file, 'utf8')) }
      configCache.set(file, entry)
    }
    // 调用方可能直接修改结果，不能让修改泄漏到下一次读取。
    return _.cloneDeep(entry.value)
  }

  getdef(app, y = true) {
    if (y)
      return yaml.parse(fs.readFileSync(`${this.defile}/${app}.yaml`, 'utf8'))
    else
      return fs.readFileSync(`${this.defile}/${app}.yaml`, 'utf8')
  }

  setConfig(app, data, y = true) {
    if (y) data = yaml.stringify(data)
    const file = this.file + '/' + app + '.yaml'
    configCache.delete(file)
    return fs.writeFileSync(file, data, 'utf8')
  }

  setCk(ck, device_id) {
    return _.trim(ck, ';') + `; _MHYUUID=${device_id}; `
  }

  async signCk(targetQQs = null) {
    let config = this.getConfig('config')

    const collect = async (qqs, source = null) => {
      let allow = new Set((qqs || []).map(v => String(v)).filter(Boolean))
      let { cks: allCks } = source || await this.getcks(true)
      let signck = _.fromPairs(config.game.map((game) => [game, {}]))
      let signuid = _.fromPairs(config.game.map((game) => [game, []]))

      if (allow.size === 0)
        return { cks: signck, uids: signuid }

      for (let g of config.game)
        for (let uid in allCks[g])
          if (allow.has(String(allCks[g][uid].qq)))
            signck[g][uid] = allCks[g][uid]

      for (let g of config.game)
        signuid[g] = _.map(signck[g], 'uid')

      return { cks: signck, uids: signuid }
    }

    // 主人手动批量任务传入明确QQ范围时，只处理这些QQ。
    if (Array.isArray(targetQQs))
      return await collect(targetQQs)

    // 游戏群名单已改为黑名单，需要从完整账号集合中排除“仅属于黑名单群”的QQ；
    // 不能再把白名单群成员集合当作全部可签到账号。
    let all = await this.getcks(true)
    let candidateQQs = _.uniq(config.game.flatMap(game =>
      Object.values(all.cks[game] || {}).map(ck => String(ck?.qq ?? '')).filter(Boolean)
    ))
    let autoQQs = await SignPermission.getAutoQQs('game', candidateQQs)
    if (autoQQs === null) {
      logger.mark('[自动签到]未限制游戏签到范围，查询全部ck')
      return all
    }

    logger.mark(`[自动签到]按游戏签到权限筛选QQ，共${autoQQs.length}人`)
    return await collect(autoQQs, all)
  }

  async getcks(all, qq = '', note = false) {
    if (qq) qq = Number(qq) || String(qq)
    this.banUid = this.getConfig('banuid')
    let config = this.getConfig('config')
    this.white = this.getConfig('white')

    this.Game = note ? ['gs', 'sr', 'zzz'] : config.game
    let cks = _.fromPairs(this.Game.map((game) => [game, {}]))
    let uids = _.fromPairs(this.Game.map((game) => [game, {}]))

    const dbPath = `${_path}/data/db/data.db`
    const db = new sqlite3.Database(dbPath)
    const Users = `select id as qq, ltuid, ck, device, uids  from Users 
	 left join MysUsers on Users.ltuids Like '%' ||MysUsers.ltuid||'%'
	 where ${all ? `` : `Users.id = '${qq}' and`}
    Users.id is not null and MysUsers.ck is not null and MysUsers.type = 'mys';`
    try {
      const rows = await new Promise((resolve, reject) => {
        db.all(Users, [], (err, rows) => {
          if (err) {
            reject(err)
          } else {
            resolve(rows)
          }
        })
      })

      for (let key of this.Game) {
        for (let row of rows) {
          const Data = JSON.parse(row.uids)
          for (let i in Data[key]) {
            if (this.banUid[key]?.includes(Number(Data[key][i]))) continue
            let uid = String(Data[key][i])
            if (!isDomesticUid(uid, key)) continue
            let ck = {
              [uid]: {
                qq: row.qq,
                uid: uid,
                ck: this.setCk(row.ck, row.device),
                skid: `${row.ltuid}_${row.qq}`,
                game_biz: '',
                region: '',
                device_id: row.device,
                ltuid: row.ltuid
              }
            }
            cks[key] = Object.assign({}, cks[key], ck)
          }
          if (!note && ['bh3', 'bh2'].includes(key)) cks = await this.otherck(key, row, cks)
        }
      }
      for (let game of this.Game)
        uids[game] = _.map(cks[game], 'uid')

      return { cks, uids }
    } catch (err) {
      logger.mark(`抛出异常: ${err.message}`)
      return { cks, uids }
    } finally {
      db.close()
    }
  }

  async otherck(game, row, cks) {
    let ck = this.setCk(row.ck, row.device)
    const Data = JSON.parse(row.uids)
    for (let i in Data[game]) {
      if (this.banUid[game]?.includes(Number(Data[game][i]))) continue
      let uid = String(Data[game][i])
      let usergame = JSON.parse(await redis.get(`genshin:usergame:${uid}:${game}_role`))
      if (usergame) {
        if (!isDomesticContext(usergame.region, usergame.game_biz)) { delete cks[game][uid]; continue }
        let CK = {
          [uid]: {
            qq: row.qq,
            uid: uid,
            ck: ck,
            skid: `${row.ltuid}_${row.qq}`,
            game_biz: usergame.game_biz,
            region: usergame.region,
            device_id: row.device,
            ltuid: row.ltuid
          }
        }
        cks[game] = Object.assign({}, cks[game], CK)
      } else {
        let mysApi = new MysApi('', ck, { log: false }, '', '', game)
        let res
        if (game == 'bh2') {
          res = await mysApi.getData('bh2_cn')
        } else {
          res = await mysApi.getData('bh3_cn')
        }

        const roleList = res?.data?.list
        // 单个 UID 查询失败或没有角色时只跳过该 UID，不中断同一账号的其他 UID。
        if (res?.retcode !== 0 || !Array.isArray(roleList) || roleList.length === 0) {
          delete cks[game][uid]
          continue
        }

        let data = roleList.find(item => String(item.game_uid) === uid)
        if (!data) {
          delete cks[game][uid]
          continue
        }

        let CK = {
          [uid]: {
            qq: row.qq,
            uid: uid,
            ck: ck,
            skid: `${row.ltuid}_${row.qq}`,
            game_biz: data.game_biz,
            region: data.region,
            device_id: row.device,
            ltuid: row.ltuid
          }
        }
        cks[game] = Object.assign({}, cks[game], CK)
        await redis.set(`genshin:usergame:${uid}:${game}_role`, JSON.stringify({
          game_biz: data.game_biz,
          region: data.region
        }))
      }
    }
    await common.sleep(_.random(500, 1000))
    return cks
  }

  async signSk(targetQQs = null) {
    const collect = async (qqs, source = null) => {
      let allow = new Set((qqs || []).map(v => String(v)).filter(Boolean))
      let signSks = {}
      if (allow.size === 0) return { sks: signSks, ltuids: [] }

      let allSks = source || await this.getsks(true)
      for (let id in allSks)
        if (allow.has(String(allSks[id].userId))) signSks[id] = allSks[id]

      return { sks: signSks, ltuids: _.map(signSks, 'id') }
    }

    if (Array.isArray(targetQQs)) return await collect(targetQQs)

    const allSks = await this.getsks(true)
    const candidateQQs = _.uniq(Object.values(allSks).map(item => String(item?.userId || '')).filter(Boolean))
    const autoQQs = await SignPermission.getAutoQQs('coin', candidateQQs)
    if (autoQQs === null) {
      logger.mark('[米币自动签到]未限制米币签到范围，查询全部sk')
      return { sks: allSks, ltuids: _.map(allSks, 'id') }
    }

    logger.mark(`[米币自动签到]按新米币签到权限筛选QQ，共${autoQQs.length}人`)
    return await collect(autoQQs, allSks)
  }

  async getsks(all, qq, includeIncomplete = false) {
    const list = {}
    if (!fs.existsSync(this.dir)) return list
    const files = all ? fs.readdirSync(this.dir).filter(name => name.endsWith('.yaml')) : [String(qq) + '.yaml']
    for (const file of files) {
      const fileUserId = file.slice(0, -5)
      const filePath = `${this.dir}/${file}`
      if (!fs.existsSync(filePath)) continue
      try {
        const records = yaml.parse(fs.readFileSync(filePath, 'utf8'))
        for (const item of Object.values(records || {})) {
          const stuid = skAccountId(item, fileUserId)
          if (!stuid || (!includeIncomplete && !item.ltoken)) continue
          const id = `${stuid}_${fileUserId}`
          const current = list[id] ??= {
            id, userId: fileUserId, stuid, type: 'mys',
            stoken: item.stoken, mid: item.mid || '', ltoken: item.ltoken || '', roles: []
          }
          current.ltoken ||= item.ltoken || ''
          current.mid ||= item.mid || ''
          const role = {
            uid: String(item.uid || ''),
            region: item.region || '',
            region_name: item.region_name || '',
            game_biz: item.game_biz || ''
          }
          if (!current.roles.some(entry => _.isEqual(entry, role))) current.roles.push(role)
        }
      } catch (error) {
        logger.error(`[SK] 读取${file}失败：${error.message}`)
      }
    }

    for (const item of Object.values(list)) {
      // 一个账号可能对应多个游戏角色，取信息最完整的一条用于展示。
      const score = role => Object.values(role).filter(Boolean).length
      Object.assign(item, _.maxBy(item.roles, score))
      item.sk = `stuid=${item.stuid};stoken=${item.stoken};mid=${item.mid};${item.ltoken ? `ltoken=${item.ltoken};` : ''}`
    }
    return list
  }

  /** 将刷新后得到的新 Ltoken 回写到所有包含该 stuid 的 SK YAML 记录。 */
  updateSkLtoken(stuid, ltoken) {
    if (!stuid || !ltoken || !fs.existsSync(this.dir)) return 0
    let updated = 0

    for (const file of fs.readdirSync(this.dir).filter(name => name.endsWith('.yaml'))) {
      const filePath = `${this.dir}/${file}`
      try {
        const data = yaml.parse(fs.readFileSync(filePath, 'utf8'))
        if (!data || typeof data !== 'object') continue
        let changed = false

        for (const value of Object.values(data)) {
          if (skAccountId(value, file.slice(0, -5)) !== String(stuid)) continue
          value.ltoken = ltoken
          changed = true
          updated++
        }

        if (changed) fs.writeFileSync(filePath, yaml.stringify(data), 'utf8')
      } catch (error) {
        logger.warn(`[SK Ltoken更新] ${file} 更新失败：${error.message}`)
      }
    }

    return updated
  }

  async user(e) {
    return await NoteUser.create(e)
  }

  async delck(ltuid, qq) {
    qq = Number(qq) || String(qq)
    let e = {
      user_id: qq,
      qq,
      msg: "删除ck",
      isSr: false,
      isZzz: false
    }

    let user = await this.user(e)
    let mys = await MysUser.create(ltuid)
    if (!mys) return

    await user.delMysUser(ltuid)
  }

  async delsk(qq, stuid) {
    if (!stuid) return
    const file = `${this.dir}/${String(qq)}.yaml`
    if (!fs.existsSync(file)) return
    let sks = yaml.parse(fs.readFileSync(file, 'utf-8')) || {}
    let removed = false
    for (const [key, item] of Object.entries(sks)) {
      if (skAccountId(item, qq) !== String(stuid)) continue
      delete sks[key]
      removed = true
    }
    if (!removed) return false
    logger.mark(`[qq:${qq}][stuid:${stuid}]删除失效sk`)
    if (_.isEmpty(sks)) fs.unlinkSync(file)
    else fs.writeFileSync(file, yaml.stringify(sks), 'utf8')

    const removedLtuids = [String(stuid)]
    emitLtuidBindingChanged({
      userId: String(qq),
      addedLtuids: [],
      removedLtuids,
      source: 'genshin.delsk'
    })
    await VerificationStats.onQQUnbind(qq, stuid)
    return true
  }

  countTime(time) {
    let hour = Math.floor((time / 3600) % 24)
    let min = Math.floor((time / 60) % 60)
    let sec = Math.floor(time % 60)
    let msg = ''
    if (hour > 0) msg += `${hour}小时`
    if (min > 0) msg += `${min}分钟`
    if (sec > 0) msg += `${sec}秒`
    return msg
  }

}

export default new Cfg()
