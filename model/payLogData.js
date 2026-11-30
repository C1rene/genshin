import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import fetch from 'node-fetch'
import moment from 'moment'
import fs from 'fs'
import base from './base.js'

if (!fs.existsSync('./data/payLog/')) {
  fs.mkdirSync('./data/payLog/', { recursive: true })
}

export class PayData {
  constructor (authKey = '') {
    this.#authkey = encodeURIComponent(authKey)
  }

  #genShinId = ''
  #authkey = ''

  // 结晶流水与大月卡原石流水分开保存，避免混合接口数据时丢失记录。
  #crystalData = []
  #primogemData = []

  #seenCrystalEndIds = new Set()
  #seenPrimogemEndIds = new Set()
  #seenCrystalRecordIds = new Set()
  #seenPrimogemRecordIds = new Set()

  /** 获取普通结晶/充值流水 */
  async getOringinalData (id = '') {
    return await this.getPagedData('crystal', id)
  }

  /** 获取大月卡原石流水 */
  async getPrimogemLog (id = '') {
    return await this.getPagedData('primogem', id)
  }

  /** 与星铁一致，统一处理分页、去重和接口错误 */
  async getPagedData (type, id = '') {
    const isPrimogem = type === 'primogem'
    const label = isPrimogem ? '原神大月卡记录' : '原神充值记录'
    const api = isPrimogem ? 'getPrimogemLog' : 'getCrystalLog'

    let res
    try {
      res = await fetch(this.getUrl(api) + encodeURIComponent(id || ''), this.headers)
    } catch (error) {
      console.error(`[${label}][请求异常]`, error)
      return { errorMsg: `${label}接口请求失败：${error?.message || error}` }
    }

    let ret
    try {
      ret = await res.json()
    } catch (error) {
      console.error(`[${label}][响应解析异常]`, error)
      return { errorMsg: `${label}接口响应解析失败：${error?.message || error}` }
    }

    const check = this.checkResult(ret, label)
    if (check?.errorMsg) return check

    const list = ret?.data?.list
    if (!Array.isArray(list)) {
      console.error(`[${label}][数据结构异常]`, ret)
      return { errorMsg: `${label}数据结构异常：${ret?.message || ret?.retcode || '未返回data.list'}` }
    }

    const target = isPrimogem ? this.#primogemData : this.#crystalData
    const seenRecordIds = isPrimogem ? this.#seenPrimogemRecordIds : this.#seenCrystalRecordIds

    for (const item of list) {
      const recordId = String(item?.id || '')
      if (recordId) {
        if (seenRecordIds.has(recordId)) continue
        seenRecordIds.add(recordId)
      }
      target.push(item)
    }

    if (list.length === 20) {
      const endId = String(list[19]?.id || '')
      if (!endId) {
        console.error(`[${label}] 满20条但最后一条不存在id：`, list[19])
        return { errorMsg: `${label}分页失败：最后一条记录缺少id` }
      }

      const seenEndIds = isPrimogem ? this.#seenPrimogemEndIds : this.#seenCrystalEndIds
      if (seenEndIds.has(endId)) {
        console.error(`[${label}] 检测到重复分页游标：`, endId)
        return { errorMsg: `${label}分页异常：接口返回了重复游标` }
      }
      seenEndIds.add(endId)

      return await this.getPagedData(type, endId)
    }

    return true
  }

  async getUserInfo () {
    let res
    try {
      res = await fetch(this.getUrl('getUserInfo'), this.headers)
    } catch (error) {
      console.error('[原神用户信息][请求异常]', error)
      return { errorMsg: `原神用户信息接口请求失败：${error?.message || error}` }
    }

    let ret
    try {
      ret = await res.json()
    } catch (error) {
      console.error('[原神用户信息][响应解析异常]', error)
      return { errorMsg: `原神用户信息接口响应解析失败：${error?.message || error}` }
    }

    const check = this.checkResult(ret, '原神用户信息')
    if (check?.errorMsg) return check

    const data = ret?.data
    if (data?.uid) return data
    return { errorMsg: '获取失败，可能是链接已过期或不正确' }
  }

  checkResult (ret, label = '原神充值记录') {
    const retcode = Number(ret?.retcode)
    if (retcode === -101 || retcode === -100) {
      return retcode === -101
        ? { errorMsg: '您的链接过期，请重新获取' }
        : { errorMsg: '链接不正确，请重新获取' }
    }

    if (/unknown auth appid/i.test(ret?.message || '')) {
      return { errorMsg: '抽卡或其他链接现已无法获取充值记录，请发送客服页面的链接！' }
    }

    if (ret?.retcode !== undefined && retcode !== 0) {
      return { errorMsg: `${label}请求失败：${ret?.message || ret?.retcode}` }
    }

    return { errorMsg: '' }
  }

  /** 对普通充值流水和大月卡流水分别筛选、归档 */
  async filtrateData () {
    // 新接口不返回 UID，先通过用户信息接口取得 UID。
    const userInfo = await this.getUserInfo()
    if (userInfo?.errorMsg) return userInfo
    this.#genShinId = String(userInfo.uid)

    const crystalResult = await this.getOringinalData()
    if (crystalResult?.errorMsg) return crystalResult

    const primogemResult = await this.getPrimogemLog()
    if (primogemResult?.errorMsg) return primogemResult

    if (this.#crystalData.length === 0 && this.#primogemData.length === 0) {
      return { errorMsg: '未获取到您的任何充值数据' }
    }

    this.sortRecords(this.#crystalData)
    this.sortRecords(this.#primogemData)

    // 与原神原有档位顺序保持一致：
    // 大月卡、小月卡、648、328、198、98、30、6。
    const price = [680, 300, 8080, 3880, 2240, 1090, 330, 60]
    const doublePrice = [0, 0, 12960, 6560, 3960, 1960, 600, 120]

    const monthMap = new Map()
    let totalCrystal = 0
    let recognizedCount = 0

    const ensureMonth = (item) => {
      // 新旧接口分别可能使用 datetime 或 time，均兼容。
      const logTime = item?.datetime || item?.time || ''
      const date = moment(logTime)
      if (!date.isValid()) {
        console.error('[原神充值记录] 无法识别时间：', item)
        return null
      }

      const key = date.format('YYYY-MM')
      if (!monthMap.has(key)) {
        monthMap.set(key, {
          key,
          month: `${date.month() + 1}月`,
          payNum: [0, 0, 0, 0, 0, 0, 0, 0]
        })
      }
      return monthMap.get(key)
    }

    // 普通充值/结晶流水：不把非正数或未识别档位计入统计。
    for (const item of this.#crystalData) {
      const num = Number(item?.add_num)
      if (!Number.isFinite(num) || num <= 0) continue

      let payIndex = -1
      for (let i = 0; i < price.length; i++) {
        if (num === price[i] || (doublePrice[i] > 0 && num === doublePrice[i])) {
          payIndex = i
          break
        }
      }
      if (payIndex < 0) continue

      const month = ensureMonth(item)
      if (!month) continue

      month.payNum[payIndex]++
      if (num !== 680) totalCrystal += num
      recognizedCount++
    }

    // 大月卡原石流水单独处理。
    // Number() 同时兼容 API 返回的 680 和 "680"，不再因类型不同被过滤。
    for (const item of this.#primogemData) {
      const num = Number(item?.add_num)
      if (num !== 680) continue

      const month = ensureMonth(item)
      if (!month) continue

      month.payNum[0]++
      recognizedCount++
    }

    if (recognizedCount === 0) {
      return { errorMsg: '已获取到流水，但未识别到可统计的充值记录' }
    }

    const monthData = [...monthMap.values()]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map(({ month, payNum }) => ({ month, payNum }))

    return {
      uid: this.#genShinId,
      crystal: totalCrystal,
      monthData
    }
  }

  sortRecords (records) {
    records.sort((a, b) => {
      const aId = String(a?.id || '0')
      const bId = String(b?.id || '0')
      try {
        const aa = BigInt(aId)
        const bb = BigInt(bId)
        if (aa === bb) return 0
        return aa > bb ? -1 : 1
      } catch (error) {
        return this.getLogTime(b) - this.getLogTime(a)
      }
    })
  }

  getLogTime (item) {
    const date = moment(item?.datetime || item?.time || '')
    return date.isValid() ? date.valueOf() : 0
  }

  headers = {
    headers: {
      accept: 'application/json, text/plain, */*',
      'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6',
      'sec-fetch-dest': 'empty',
      'sec-fetch-mode': 'cors',
      'sec-fetch-site': 'same-site'
    },
    referrer: 'https://webstatic.mihoyo.com/',
    referrerPolicy: 'strict-origin-when-cross-origin',
    method: 'GET',
    mode: 'cors',
    credentials: 'include'
  }

  getUrl (api = 'getCrystalLog') {
    const baseUrl = 'https://hk4e-api.mihoyo.com/common/hk4e_self_help_query/User'
    const isUserInfo = api === 'getUserInfo'
    const isCrystalLog = api === 'getCrystalLog'
    const url = isUserInfo ? '/GetUserInfo' : isCrystalLog ? '/GetCrystalLog' : '/GetPrimogemLog'

    let params = ''
    params += '?selfquery_type=1'
    params += '&sign_type=2'
    params += '&auth_appid=csc'
    params += '&authkey_ver=1'
    params += '&game_biz=hk4e_cn'
    params += '&win_direction=portrait'
    params += '&bbs_auth_required=true'
    params += '&bbs_game_role_required=hk4e_cn'
    params += '&app_client=bbs'
    params += '&lang=zh-cn'
    params += '&csc_authkey_required=true'
    params += '&authkey=' + this.#authkey
    params += '&page_id=1'

    if (!isUserInfo) {
      params += '&add_type=produce'
      params += '&size=20'
      params += '&end_id='
    }

    return baseUrl + url + params
  }
}

export class HtmlData extends base {
  constructor (data = {}) {
    super()
    this.monthData = Array.isArray(data.monthData) ? data.monthData : []
    this.crystal = Number(data.crystal) || 0
    this.uid = data.uid || ''
    this.model = 'payLog'
  }

  crystal = 0
  uid = ''
  monthData = []

  price = [68, 30, 648, 328, 198, 98, 30, 6]

  getBarData () {
    return this.monthData.map(v => ({
      type: v.month,
      sales: (Array.isArray(v.payNum) ? v.payNum : [])
        .reduce((sum, val, index) => sum + (Number(val) || 0) * (this.price[index] || 0), 0)
    }))
  }

  getTopData () {
    const maxMonth = this.maxcConsumption()
    const sum = this.sumConsumption()
    return [
      {
        title: '总消费',
        value: '￥' + this.getBarData().reduce((total, val) => total + val.sales, 0)
      },
      {
        title: '总结晶',
        value: this.crystal
      },
      {
        title: '消费最多',
        value: maxMonth.type
      },
      {
        title: maxMonth.type + '消费',
        value: '￥' + maxMonth.sales
      },
      ...sum
    ]
  }

  getPieData () {
    const data = this.sumConsumption()
    const pieData = []
    data.forEach((val, index) => {
      const value = val.value * this.price[index]
      if (value) pieData.push({ value, name: val.title })
    })
    return pieData
  }

  maxcConsumption () {
    const data = this.getBarData()
    if (data.length === 0) return { type: '-', sales: 0 }
    return [...data].sort((a, b) => b.sales - a.sales)[0]
  }

  sumConsumption () {
    const titles = ['大月卡', '小月卡', '648', '328', '198', '98', '30', '6']
    const totals = new Array(titles.length).fill(0)

    this.monthData.forEach(val => {
      const payNum = Array.isArray(val.payNum) ? val.payNum : []
      payNum.forEach((count, index) => {
        if (index < totals.length) totals[index] += Number(count) || 0
      })
    })

    return titles.map((title, index) => ({
      title,
      value: totals[index]
    }))
  }
}

export async function renderImg (data) {
  const htmlData = new HtmlData(data)
  const imgDatas = {
    ...htmlData.screenData,
    topData: htmlData.getTopData(),
    barData: JSON.stringify(htmlData.getBarData()),
    pieData: JSON.stringify(htmlData.getPieData()),
    saveId: htmlData.uid,
    uid: htmlData.uid
  }

  return await puppeteer.screenshot('payLog', imgDatas)
}
