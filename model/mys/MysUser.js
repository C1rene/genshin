import { isDomesticUid, isDomesticContext } from './serverType.js'
/**
 * MysUser 米游社用户类
 * 主键ltuid
 *
 * 一个MysUser对应一个有效CK
 * 一个MysUser可能有多个MysUid关联记录
 */
import DailyCache from './DailyCache.js'
import BaseModel from './BaseModel.js'
import NoteUser from './NoteUser.js'
import MysUtil from './MysUtil.js'
import lodash from 'lodash'
import fetch from 'node-fetch'
import { MysUserDB, UserDB } from '../db/index.js'
import { Data } from '../../../miao-plugin/components/index.js'

const tables = {
  // ltuid-uid 查询表
  // 表结构：Key-List (key:ltuid，list-item: uid)
  detail: 'query-detail',

  // ltuid-uid 关系表，用于存储ltuid对应uid列表，一个uid仅属于一个ltuid
  // 表结构：Key-List (key:ltuid， value:uid/qq)
  uid: 'ltuid-uid',

  // ltuid-ck 关系表，用于存储ltuid对应ck信息
  // 表结构：Key-Value (key:ltuid， value:ck)
  ck: 'ltuid-ck',

  // ltuid-qq 关系表，用于存储ltuid对应qq，一个ltuid可被多个qq绑定
  // 表结构：Key-Value (key:ltuid， value:[qq])
  // 因为一个qq可以绑定多个ltuid，所以不适宜用Key-List
  qq: 'ltuid-qq',

  // ltuid 已删除的uid查询，供解绑ltuid后重新绑回的查询记录恢复
  // 表结构：Key-Value (key:ltuid，value：序列化uid数组）
  del: 'del-detail'
}

export default class MysUser extends BaseModel {

  constructor(ltuid) {
    super()
    if (!ltuid) {
      return false
    }
    // 检查实例缓存
    let self = this._getThis('mys', ltuid)
    if (!self) {
      self = this
    }
    this.ltuid = ltuid
    return self._cacheThis()
  }

  // 在仅传入ltuid时，必须是之前传入过的才能被识别
  static async create(ltuid, db = false) {
    ltuid = MysUtil.getLtuid(ltuid)
    if (!ltuid) {
      return false
    }
    let mys = new MysUser(ltuid)
    await mys.initDB(db)
    return mys
  }

  static async forEach(fn) {
    let dbs = await MysUserDB.findAll()
    await Data.forEach(dbs, async (db) => {
      if (db.type !== 'mys') return true
      let mys = await MysUser.create(db.ltuid, db)
      return await fn(mys)
    })
  }

  // 根据uid获取查询MysUser
  static async getByQueryUid(uid, game = 'gs', onlySelfCk = false) {
    if (!isDomesticUid(uid, MysUtil.getGameKey(game))) return false
    let servCache = DailyCache.create(uid, game)
    // 查找已经查询过的ltuid || 分配最少查询的ltuid

    // 根据ltuid获取mysUser 封装
    const create = async function (ltuid) {
      if (!ltuid) return false

      let ckUser = await MysUser.create(ltuid)
      if (!ckUser || ckUser.type !== "mys") {
        await servCache.zDel(tables.detail, ltuid)
        return false
      }

      // 若声明只获取自己ck，则判断uid是否为本人所有
      if (onlySelfCk && !ckUser.ownUid(uid, game)) {
        return false
      }

      return ckUser
    }

    // 优先复用该 UID 已关联的查询账号。
    let ret = await create(await servCache.zKey(tables.detail, uid))
    if (ret) {
      logger.mark(`[米游社查询][uid：${uid}]${logger.green(`[使用已查询ck：${ret.ltuid}]`)}`)
      return ret
    }

    // 若只获取自身ck，则无需走到分配逻辑
    if (onlySelfCk) {
      // 查询缓存可能因失效ck清理而缺失，回退扫描自身ck，避免误报暂无可用CK
      let ownUser = null
      await MysUser.forEach(async (mys) => {
        if (ownUser) return
        if (mys.ck && mys.ownUid(uid, game)) ownUser = mys
      })
      if (ownUser) {
        await servCache.zAdd(tables.detail, ownUser.ltuid, uid)
        logger.mark(`[米游社查询][uid：${uid}]${logger.green(`[使用自身ck：${ownUser.ltuid}]`)}`)
        return ownUser
      }
      return false
    }

    // 使用CK池内容，分配次数最少的一个ltuid
    ret = await create(await servCache.zMinKey(tables.detail))
    if (ret) {
      logger.mark(`[米游社查询][uid：${uid}]${logger.green(`[分配查询ck：${ret.ltuid}]`)}`)
      return ret
    }

    return false
  }

  static async eachServ(fn) {
    await MysUtil.eachServ(async (serv) => {
      await MysUtil.eachGame(async (game) => {
        let servCache = DailyCache.create(serv, game)
        await fn(servCache, serv, game)
      })
    })
  }

  // 清除当日缓存
  static async clearCache() {
    await MysUser.eachServ(async function (servCache) {
      await servCache.empty(tables.detail)
    })
    let cache = DailyCache.create()
    await cache.empty(tables.uid)
    await cache.empty(tables.ck)
    await cache.empty(tables.qq)
  }

  // 获取用户统计数据
  static async getStatData() {
    let totalCount = {}
    let ret = { servs: {} }
    await MysUser.eachServ(async function (servCache, serv) {
      let data = await servCache.zStat(tables.detail)
      let count = {}
      let list = []
      let query = 0
      const stat = (type, num) => {
        count[type] = num
        totalCount[type] = (totalCount[type] || 0) + num
      }
      lodash.forEach(data, (ds) => {
        list.push({
          ltuid: ds.value,
          num: ds.score
        })
        if (ds.score < 30) {
          query += ds.score
        }
      })
      stat('total', list.length)
      stat('normal', lodash.filter(list, ds => ds.num < 29).length)
      stat('disable', lodash.filter(list, ds => ds.num > 30).length)
      stat('query', query)
      stat('last', count.normal * 30 - count.query)
      list = lodash.sortBy(list, ['num', 'ltuid']).reverse()
      ret.servs[serv] = {
        list, count
      }
    })
    ret.count = totalCount
    return ret
  }

  /**
   * 删除失效用户
   * @returns {Promise<number>} 删除用户的个数
   */
  static async delDisable() {
    let count = 0
    await MysUser.eachServ(async function (servCache) {
      let cks = await servCache.zGetDisableKey(tables.detail)
      for (let ck of cks) {
        if (await servCache.zDel(tables.detail, ck, true)) {
          count++
        }
        let ckUser = await MysUser.create(ck)
        if (ckUser?.type === 'mys') {
          await ckUser.delWithUser()
        }
      }
    })
    return count
  }

  // 供查询、兑换和账本使用的角色登录信息。
  getCkInfo(game = 'gs') {
    return {
      ck: this.ck,
      uid: this.getUid(game),
      qq: '',
      ltuid: this.ltuid
    }
  }

  getUidData(uid, game = 'gs') {
    game = this.gameKey(game)
    if (!this.hasUid(uid, game)) {
      return false
    }
    return {
      uid,
      type: 'ck',
      ltuid: this.ltuid,
      game
    }
  }

  hasUid(uid, game = 'gs') {
    game = this.gameKey(game)
    return this.getUids(game).includes(uid + '')
  }

  getUid(game = 'gs') {
    return this.getUids(game)[0]
  }

  getUids(game = 'gs') {
    let gameKey = this.gameKey(game)
    return this.type === 'mys' ? (this.uids?.[gameKey] || []).filter(uid => isDomesticUid(uid, gameKey)) : []
  }

  getUidInfo() {
    let ret = []
    MysUtil.eachGame((game, gameDs) => {
      let uids = this.getUids(game)
      if (uids && uids.length > 0) {
        ret.push(`【${gameDs.name}】:${uids.join(', ')}`)
      }
    })
    return ret.join('\n')
  }

  /**
   * 刷新mysUser的UID列表
   * @returns {Promise<{msg: string, status: number}>}
   */
  async reqMysUid() {
    let err = (msg = 'error', status = 1) => {
      return { status, msg }
    }

    if (this.type !== 'mys') return err('仅支持国服账号')
    const response = await this.getGameRole('mys')
    if (Number(response?.retcode) === -100) return err('该ck已失效，请重新登录获取')
    if (response?.retcode !== 0) return err(response?.message || '无法获取国服角色')
    this.type = 'mys'
    let playerList = Array.isArray(response.data?.list) ? response.data.list : []
    playerList = playerList.filter(v => [
      'hk4e_cn',
      'hkrpg_cn',
      'nap_cn',
      'nxx_cn',
      'bh3_cn',
      'bh2_cn',
      'hyg_cn',
    ].includes(v.game_biz) && isDomesticUid(v.game_uid, this.getGameKey(v.game_biz)) && isDomesticContext(v.region, v.game_biz))
    if (!playerList || playerList.length <= 0) {
      return err('该账号尚未绑定原神、星铁、绝区零、未定、崩三、崩二或星布谷地角色')
    }


    /** 米游社默认展示的角色 */
    for (let val of playerList) {
      this.addUid(val.game_uid, this.getGameKey(val.game_biz))
    }
    await this.save()
    return { status: 0, msg: '' }
  }

  // 根据game_biz 判断是哪个游戏
  getGameKey(gameBiz) {
    switch (gameBiz) {
      case 'hk4e_cn':
        return 'gs'
      case 'hkrpg_cn':
        return 'sr'
      case 'nap_cn':
        return 'zzz'
      case 'nxx_cn':
        return 'wd'
      case 'bh3_cn':
        return 'bh3'
      case 'bh2_cn':
        return 'bh2'
      case 'hyg_cn':
        return 'pet'
      default:
        return 'gs'
    }
  }

  async getGameRole(serv = 'mys') {
    if (serv !== 'mys') return false
    let ck = this.ck
    let url = {
      mys: 'https://api-takumi.mihoyo.com/binding/api/getUserGameRolesByCookie',
    }

    let res = await fetch(url[serv], { method: 'get', headers: { Cookie: ck } })
    if (!res.ok) return false
    res = await res.json()

    return res
  }

  getCache(game = 'gs') {
    if (!this.cache) {
      this.cache = {}
    }
    const { cache } = this
    if (game !== 'config') {
      game = this.gameKey(game)
    }
    if (!cache[game]) {
      cache[game] = DailyCache.create(this.type, game)
    }
    return cache[game]
  }

  // 初始化数据
  async initDB(db = false) {
    if (this.db && !db) {
      return
    }
    db = db && db !== true ? db : await MysUserDB.find(this.ltuid, true)
    this.db = db
    this.setCkData(db)
  }

  // 设置ck数据
  setCkData(data = {}) {
    this.ck = data.ck || this.ck || ''
    if ('type' in data) this.type = data.type
    this.device = data.device || this.device || MysUtil.getDeviceGuid()
    this.uids = this.uids || {}
    let self = this
    MysUtil.eachGame((game) => {
      self.uids[game] = data?.uids?.[game] || self.uids[game] || []
    })
  }

  async save() {
    await this.db.saveDB(this)
  }

  // 为当前MysUser绑定uid
  addUid(uid, game = 'gs') {
    if (lodash.isArray(uid)) {
      for (let u of uid) {
        this.addUid(u, game)
      }
      return true
    }
    uid = '' + uid
    if (/\d{8,10}/.test(uid)) {
      let gameKey = this.gameKey(game)
      if (!isDomesticUid(uid, gameKey)) return false
      let uids = this.uids[gameKey]
      if (!uids.includes(uid)) {
        uids.push(uid)
      }
    }
    return true
  }

  // 初始化当前MysUser缓存记录
  async initCache() {
    if (this.type !== 'mys') return
    if (!this.ltuid || !this.ck) {
      return
    }
    let self = this
    await MysUtil.eachGame(async (game) => {
      let uids = self.getUids(game)
      await this.addQueryUid(uids, game)
      let cache = self.getCache(game)
      let cacheSearchList = await cache.get(tables.del, this.ltuid, true)
      // 这里不直接插入，只插入当前查询记录中没有的值
      if (cacheSearchList && cacheSearchList.length > 0) {
        for (let searchedUid of cacheSearchList) {
          if (!isDomesticUid(searchedUid, game)) continue
          // 检查对应uid是否有新的查询记录
          if (!await this.getQueryLtuid(searchedUid, game)) {
            await this.addQueryUid(searchedUid, game)
          }
        }
      }
    })
    return true
  }

  async disable(game = 'gs') {
    let cache = this.getCache(game)
    await cache.zDel(tables.detail, this.ltuid)
    logger.mark(`[标记无效ck][game:${game}, ltuid:${this.ltuid}`)
  }

  //
  /**
   * 删除缓存, 供User解绑CK时调用
   * @returns {Promise<boolean>}
   */
  async del() {
    // TODO 检查一ltuid多绑定的情况
    // 将查询过的uid缓存起来，以备后续重新绑定时恢复
    let self = this
    await MysUtil.eachGame(async (game) => {
      let uids = await this.getQueryUids(game)
      let cache = self.getCache(game)
      await cache.set(tables.del, uids)
      // 标记ltuid为失效
      await cache.zDel(tables.detail, this.ltuid)
    })
    await self.db.destroy()
    self._delCache()
    logger.mark(`[删除失效ck][ltuid:${this.ltuid}]`)
  }

  // 删除MysUser用户记录，会反向删除User中的记录及绑定关系
  async delWithUser() {
    // Redis 中旧的 ltuid-qq 表并非所有绑定入口都会维护，改为以 UserDB 为准。
    const rows = await UserDB.findAll()
    const owners = (rows || []).filter(row => {
      if (row?.type && row.type !== 'qq') return false
      return String(row?.ltuids || '').split(',').map(value => value.trim()).includes(String(this.ltuid))
    })

    for (const row of owners) {
      const user = await NoteUser.create(row.id)
      if (user) await user.delMysUser(this.ltuid)
    }

    // 若没有任何 QQ 绑定，直接清理孤立 CK；有绑定但删除失败时不误删共享数据。
    const remaining = await UserDB.findAll()
    const stillBound = (remaining || []).some(row => {
      if (row?.type && row.type !== 'qq') return false
      return String(row?.ltuids || '').split(',').map(value => value.trim()).includes(String(this.ltuid))
    })
    if (!stillBound && owners.length === 0) await this.del()
    return !stillBound
  }

  // 为当前用户添加uid查询记录
  async addQueryUid(uid, game = 'gs') {
    if (lodash.isArray(uid)) {
      for (let u of uid) {
        await this.addQueryUid(u, game)
      }
      return
    }
    if (this.type === 'mys' && uid && isDomesticUid(uid, this.gameKey(game))) {
      let cache = this.getCache(game)
      await cache.zAdd(tables.detail, this.ltuid, uid)
    }
  }

  // 获取当前用户已查询uid列表
  async getQueryUids(game = 'gs') {
    let cache = this.getCache(game)
    return await cache.zList(tables.detail, this.ltuid)
  }

  // 根据uid获取查询ltuid
  async getQueryLtuid(uid, game = 'gs') {
    let cache = this.getCache(game)
    return await cache.zKey(tables.detail, uid)
  }

  // 检查指定uid是否为当前MysUser所有
  ownUid(uid, game = 'gs') {
    if (!uid) {
      return false
    }
    let gameKey = this.gameKey(game)
    return this.getUids(gameKey).includes(uid + '')
  }
}
