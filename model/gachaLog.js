import base from "./base.js"
import fetch from "node-fetch"
import { mergePool } from "./uigf.js"
import { replaceRecord, selectedUid, selectRecord } from "./recordStore.js"
import fs from "node:fs"
import common from "../../../lib/common/common.js"
import { inspectRecordLink } from "./recordLinkType.js"
import NoteUser from "./mys/NoteUser.js"

export default class GachaLog extends base {
  constructor(e) {
    super(e)
    this.model = "gachaLog"

    if (!e.isSr && e.msg) e.isSr = /\/(common|hkrpg)\//.test(e.msg)

    this.urlKey = `${this.prefix}url:`
    /** 绑定的uid */
    this.uidKey = this.e.isSr ? `Yz:srJson:mys:qq-uid:${this.userId}` : `Yz:genshin:mys:qq-uid:${this.userId}`
    this.path = this.e.isSr ? `./data/srJson/${this.e.user_id}/` : `./data/gachaJson/${this.e.user_id}/`

    const gsPool = [
      { type: 301, typeName: "角色" },
      { type: 302, typeName: "武器" },
      { type: 500, typeName: "集录" },
      { type: 200, typeName: "常驻" }
    ]

    const srPool = [
      { type: 11, typeName: "角色" },
      { type: 12, typeName: "光锥" },
      { type: 21, typeName: "角色联动" },
      { type: 22, typeName: "光锥联动" },
      { type: 1, typeName: "常驻" },
      { type: 2, typeName: "新手" }
    ]

    this.pool = e.isSr ? srPool : gsPool
  }

  async logUrl() {
    let url = this.e.msg

    /** 处理url */
    let param = this.dealUrl(url)
    if (!param) return

    if (!await this.checkUrl(param)) return

    this.e.reply("链接发送成功，数据获取中……")

    // 是否全量更新抽卡记录
    this.fetchFullLog = await this.isFetchFullLog()

    const lines = []
    let failed = 0
    let completed = 0
    for (const [i, pool] of this.pool.entries()) {
      this.type = pool.type
      this.typeName = pool.typeName
      const tag = '[' + this.typeName + '] '
      try {
        const result = await this.updateLog()
        if (result.error) {
          failed++
          lines.push(tag + result.error)
        } else if (result.empty) {
          lines.push(tag + '暂无抽卡记录')
        } else {
          completed++
          const changes = []
          if (result.num) changes.push('新增 ' + result.num + ' 条')
          if (result.corrected) changes.push('校正 ' + result.corrected + ' 条')
          lines.push(tag + (changes.join('，') || '暂无新记录'))
        }
      } catch (error) {
        failed++
        logger.error('[抽卡记录] ' + tag + '处理失败 ' + (error.code || error.name))
        lines.push(tag + '处理失败，请检查本地记录或稍后重试')
      }
      if (i <= 1) await common.sleep(500)
    }
    const prefix = this.e.isSr ? '*' : '#'
    if (failed) {
      lines.push(completed ? '\n抽卡记录部分更新成功，请稍后重试。' : '\n抽卡记录更新失败，请稍后重试。')
    } else {
      lines.push(completed ? '\n抽卡记录更新完成。' : '\n各卡池均暂无抽卡记录。')
    }
    if (completed) {
      lines.push('记录展示与统计请使用 Miao-Plugin：', '【' + prefix + '抽卡记录】查看记录',
        '【' + prefix + '抽卡统计】查看统计', '【' + prefix + '导出记录】导出记录数据')
    }
    await this.e.reply(lines.join('\n'))
    if (this.fetchFullLog && completed && !failed) await this.setFetchFullLog(false)
    return true
  }

  dealUrl(url) {
    // 已明确识别为充值/自助查询的链接不进入抽卡模块，避免 csc authkey 被误校验。
    const link = inspectRecordLink(url)
    if (link.isSrPay) return false

    // timestamp=1641338980〈=zh-cn 修复链接有奇怪符号
    url = url.replace(/〈=/g, "&")
    if (url.includes("getGachaLog?")) url = url.split("getGachaLog?")[1]
    if (url.includes("index.html?")) url = url.split("index.html?")[1]

    // 处理参数
    let arr = new URLSearchParams(url).entries()

    let params = {}
    for (let val of arr) {
      params[val[0]] = val[1]
    }

    if (!params.authkey) {
      this.e.reply("链接复制错误")
      return false
    }

    // 去除#/,#/log
    params.authkey = params.authkey.replace(/#\/|#\/log/g, "")

    return params
  }

  async checkUrl(param) {
    this.firstPage = null
    const type = this.pool[0].type
    const first = region => this.requestPage({ gacha_type: type, size: 20, page: 1, end_id: 0, authkey: param.authkey, region })
    let res
    if (!param.region) {
      res = await first(this.e.isSr ? "prod_gf_cn" : "cn_gf01")
      if (!res?.data?.region) res = await first(this.e.isSr ? "prod_official_usa" : "os_usa")
      if (!res?.data?.region) {
        await this.e.reply("链接复制错误或已失效")
        return false
      }
      param.region = res.data.region
    } else {
      res = await first(param.region)
    }

    if (res.retcode == -109) {
      await this.e.reply("2.3版本后，反馈的链接已无法查询！请用安卓方式获取链接")
      return false
    }

    if (res.retcode == -101) {
      await this.e.reply("该链接已失效，请重新进入游戏，重新复制链接")
      return false
    }
    if (res.retcode == 400) {
      await this.e.reply("获取数据错误")
      return false
    }
    if (res.retcode == -100) {
      if (this.e.msg.length == 1000) {
        await this.e.reply("输入法限制，链接复制不完整，请更换输入法复制完整链接")
        return false
      }
      await this.e.reply("链接不完整，请长按全选复制全部内容（可能输入法复制限制），或者复制的不是历史记录页面链接")
      return false
    }
    if (res.retcode != 0) {
      await this.e.reply("链接复制错误")
      return false
    }

    if (Array.isArray(res?.data?.list) && res.data.list.length > 0) {
      if (!/^\d+$/.test(String(res.data.list[0]?.uid))) {
        await this.e.reply('抽卡记录中缺少角色信息，请稍后重试')
        return false
      }
      this.uid = res.data.list[0].uid
      this.firstPage = res
      await redis.setEx(this.uidKey, 3600 * 24 * 30, String(this.uid))

      /** 保存authkey */
      await redis.setEx(`${this.urlKey}${this.uid}`, 86400, param.authkey)

      return true
    } else {
      await this.e.reply("暂无数据，请等待记录后再查询")
      return false
    }
  }

  // 同一轮校验、切换卡池及翻页均串行，保留额外的池间和分页等待。
  async requestPage(param) {
    if (this.requested) await common.sleep(1000)
    this.requested = true
    return this.logApi(param)
  }

  async logApi(param) {
    // 调用一次接口判断链接是否正确
    let logUrl = "https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog?"
    /** 国际服 */
    if (!["cn_gf01", "cn_qd01"].includes(param.region)) {
      logUrl = "https://public-operation-hk4e-sg.hoyoverse.com/gacha_info/api/getGachaLog?"
    }

    let logParam = new URLSearchParams({
      authkey_ver: 1,
      lang: "zh-cn", // 只支持简体中文
      gacha_type: 301,
      page: 1,
      size: 20,
      end_id: 0,
      ...param
    }).toString()
    const isLd = [21, 22].includes(param.gacha_type)
    let GachaLog =  isLd ? 'getLdGachaLog' : 'getGachaLog'
    if (this.e.isSr) {
      logUrl = `https://public-operation-hkrpg.mihoyo.com/common/gacha_record/api/${GachaLog}?`
      if (!["prod_gf_cn", "prod_qd_cn"].includes(param.region)) {
        logUrl = `https://public-operation-hkrpg-sg.hoyoverse.com/common/gacha_record/api/${GachaLog}?`
      }
      logParam = new URLSearchParams({
        authkey_ver: 1,
        lang: "zh-cn", // 只支持简体中文
        gacha_type: 11,
        page: 1,
        size: 20,
        game_biz: "hkrpg_cn",
        end_id: 0,
        ...param
      }).toString()
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const res = await fetch(logUrl + logParam, { signal: controller.signal })
      if (!res?.ok) return { retcode: 400 }
      const result = await res.json()
      return result && typeof result === 'object' ? result : { retcode: 400 }
    } catch (error) {
      logger.error('[获取抽卡记录失败] ' + error.name)
      return { retcode: 400 }
    } finally {
      clearTimeout(timer)
    }
  }

  async setFetchFullLog(flag) {
    const redisKey = `Yz:settings:fetchFullLog:${this.userId}`
    if (flag) {
      await redis.set(redisKey, 1, { EX: 600 })
      return this.e.reply("已开启全量更新抽卡记录，在10分钟内您的首次抽卡记录将全量更新，用于修复在官方记录有效期内可能发生的数据错误")
    } else {
      await redis.del(redisKey)
      return this.e.reply("已关闭全量更新抽卡记录")
    }
  }

  async isFetchFullLog() {
    const redisKey = `Yz:settings:fetchFullLog:${this.userId}`
    return !!(await redis.get(redisKey))
  }

  async updateLog() {
    const authkey = await redis.get(this.urlKey + this.uid)
    if (!authkey) return { error: '获取失败，请重新刷新' }
    const local = this.readJson()
    const result = await this.getAllLog(local.ids, authkey, local.list.length === 0)
    if (result.error || result.empty) return result
    if (!result.list.length) return { num: 0 }

    // 翻页时可能有导入操作。落盘前重新读取，合并期间不再让出事件循环。
    const current = this.readJson()
    const merged = mergePool(current.list, result.list)
    if (merged.added || merged.corrected || merged.list.length !== current.list.length) {
      this.writeJson(merged.list)
    }
    return { num: merged.added, corrected: merged.corrected }
  }

  async getAllLog(ids, authkey, firstRun) {
    const list = []
    const seen = new Set()
    const cursors = new Set()
    let endId = 0
    for (let page = 1; ; page++) {
      // 校验时取得的角色池首页和分页参数相同，只消费一次。
      const cached = page === 1 && this.type === this.pool[0].type && this.firstPage
      if (cached) this.firstPage = null
      const res = cached || await this.requestPage({
        gacha_type: this.type, page, end_id: endId, authkey, region: this.getServer()
      })
      const rows = res?.data?.list
      if (res?.retcode !== 0 || !Array.isArray(rows)) return { error: '获取失败，请稍后重试' }
      if (!rows.length) return { list, empty: page === 1 }
      if (page === 1 && this.type === 301 && (firstRun || this.fetchFullLog)) {
        const mode = firstRun ? '首次获取' : '全量更新'
        await this.e.reply('开始获取' + this.typeName + '记录，' + mode + '数据较多，请耐心等待...')
      }
      const cursor = String(rows.at(-1)?.id ?? '')
      if (!cursor || cursor === '0' || cursors.has(cursor)) return { error: '分页游标缺失或重复，已停止获取' }
      cursors.add(cursor)
      for (const row of rows) {
        const id = String(row?.id ?? '')
        if (!/^\d+$/.test(id) || id === '0' || (typeof row.id === 'number' && !Number.isSafeInteger(row.id)) ||
            (row.uid != null && String(row.uid) !== String(this.uid))) {
          return { error: '记录格式或角色不一致，已停止获取' }
        }
        if (!this.fetchFullLog && ids.has(id)) return { list }
        if (seen.has(id)) continue
        seen.add(id)
        list.push({ ...row, id, gacha_type: String(row.gacha_type || this.type) })
      }
      endId = cursor
      await common.sleep((page + 1) % 3 === 0 ? 500 : 300)
    }
  }

  async getUid() {
    const game = this.e.isSr ? 'sr' : 'gs'
    try {
      const current = this.uid ? String(this.uid) : await selectedUid(await NoteUser.create(this.e), game)
      const types = this.pool.map(pool => pool.type)
      if (!this.e.isSr) types.push(100)
      const hasData = uid => /^\d+$/.test(uid) && types.some(type =>
        fs.statSync(this.path + uid + '/' + type + '.json', { throwIfNoEntry: false })?.isFile())
      const candidates = current ? [current] : fs.existsSync(this.path) ? fs.readdirSync(this.path) : []
      const result = selectRecord(current, candidates.filter(hasData), game, '抽卡')
      if (result.uid) {
        this.uid = result.uid
        return this.uid
      }
      await this.e.reply(result.message)
    } catch {
      await this.e.reply('无法读取当前角色或抽卡记录，请稍后重试')
    }
    return false
  }

  readJson() {
    const file = this.path + this.uid + '/' + this.type + '.json'
    const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []
    if (!Array.isArray(list)) throw new Error('本地抽卡记录格式异常')
    const ids = new Set()
    for (const row of list) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('本地记录格式异常')
      if (row.id) ids.add(String(row.id))
    }
    return { list, ids }
  }

  writeJson(data) {
    if (!Array.isArray(data)) throw new Error('抽卡记录格式异常')
    replaceRecord(this.path + this.uid + '/' + this.type + '.json', JSON.stringify(data, null, '\t'), true)
  }

  getServer() {
    switch (String(this.uid).slice(0, -8)) {
      case "1":
      case "2":
        return this.e.isSr ? "prod_gf_cn" : "cn_gf01" // 官服
      case "5":
        return this.e.isSr ? "prod_qd_cn" : "cn_qd01" // B服
      case "6":
        return this.e.isSr ? "prod_official_usa" : "os_usa" // 美服
      case "7":
        return this.e.isSr ? "prod_official_euro" : "os_euro" // 欧服
      case "8":
      case "18":
        return this.e.isSr ? "prod_official_asia" : "os_asia" // 亚服
      case "9":
        return this.e.isSr ? "prod_official_cht" : "os_cht" // 港澳台服
    }
    return "cn_gf01"
  }
}
