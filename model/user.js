import { isDomesticUid } from './mys/serverType.js'
import base from './base.js'
import lodash from 'lodash'
import MysInfo from './mys/mysInfo.js'
import NoteUser from './mys/NoteUser.js'
import MysUser from './mys/MysUser.js'
import { Data } from '#miao'
import { Player } from '#miao.models'

export default class User extends base {
  constructor(e) {
    super(e)
    this.model = 'bingCk'
  }

  /** 读取当前扫码登录及刷新流程使用的 v2 Cookie。 */
  static parseV2Ck(ck = '') {
    const param = {}
    String(ck || '').replace(/#|'|"/g, '').replace(/^\s*cookie\s*:\s*/i, '').split(';').forEach((item) => {
      const value = lodash.trim(item)
      const index = value.indexOf('=')
      if (index > -1) param[value.slice(0, index).trim()] = value.slice(index + 1).trim()
    })

    const ltokenV2 = param.ltoken_v2 || ''
    const cookieTokenV2 = param.cookie_token_v2 || ''
    const ltuidV2 = [param.ltuid_v2, param.account_id_v2].find(value => /^\d{4,10}$/.test(value || '')) || ''
    const midV2 = param.account_mid_v2 || param.ltmid_v2 || ''

    return { param, ltokenV2, cookieTokenV2, ltuidV2: String(ltuidV2), midV2: String(midV2) }
  }

  /** 生成唯一的严格 v2 CK 存储格式 */
  static buildV2Ck({ ltuid, ltoken, cookieToken, mid, mi18nLang } = {}) {
    let ck = `ltuid_v2=${ltuid};account_id_v2=${ltuid};cookie_token_v2=${cookieToken};ltoken_v2=${ltoken};ltmid_v2=${mid};account_mid_v2=${mid};`
    if (mi18nLang) ck += `mi18nLang=${mi18nLang};`
    return ck
  }

  async user() {
    return await NoteUser.create(this.e)
  }

  /** 供扫码登录及已绑定账号的刷新流程保存 CK。 */
  async bing() {
    let user = await this.user()
    if (!this.e.ck) {
      if (!this.e.AutoupCookie) await this.e.reply('请发送【#扫码登录】绑定账号')
      return false
    }

    const { param, ltokenV2, cookieTokenV2, midV2, ltuidV2 } = User.parseV2Ck(this.e.ck)

    if (!ltokenV2 || !cookieTokenV2 || !midV2 || !ltuidV2) {
      if (!this.e.AutoupCookie) await this.e.reply('登录信息不完整，请重新【#扫码登录】')
      return false
    }

    // TODO：独立的mys数据，不走缓存ltuid
    let mys = await MysUser.create(ltuidV2)
    if (!mys) {
      if (!this.e.AutoupCookie) await this.e.reply('登录信息有误，请重新【#扫码登录】')
      return false
    }

    if (mys.type !== 'mys') {
      if (!this.e.AutoupCookie) await this.e.reply('仅支持国服账号')
      return false
    }
    let data = {}
    data.ck = User.buildV2Ck({ ltuid: ltuidV2, ltoken: ltokenV2, cookieToken: cookieTokenV2, mid: midV2, mi18nLang: param.mi18nLang })
    /** 拼接ck */
    data.ltuid = ltuidV2

    mys.setCkData(data)

    /** 检查ck是否失效 */
    let uidRet = await mys.reqMysUid()
    if (uidRet.status !== 0) {
      logger.mark(`绑定Cookie错误1：${this.checkMsg || uidRet.msg || 'Cookie错误'}`)
      // 清除mys数据
      mys._delCache()
      if (!this.e.AutoupCookie) await this.e.reply(`绑定Cookie失败：${this.checkMsg || uidRet.msg || 'Cookie错误'}`)
      return false
    }

    logger.mark(`${this.e.logFnc} 检查Cookie正常 [ltuid:${mys.ltuid}]`)

    await mys.save()
    await user.addMysUser(mys)
    await mys.initCache()
    await user.save()

    // 所有非 Passport 临时会话的 CK 绑定，都在保存成功后交由 Genshin DeviceManager 归档/补齐设备档案。
    // Xiaoyao Passport 登录带有 deviceSessionId，必须保留临时档案，待登录流程完成后整体提升。
    if (!this.e.deviceSessionId) {
      try {
        const { default: DeviceManager } = await import('./device/DeviceManager.js')
        const roleUid = mys.uids?.gs?.[0] || mys.uids?.sr?.[0] || mys.uids?.zzz?.[0] || ltuidV2
        await DeviceManager.getForAccount(String(ltuidV2), data.ck, {
          game: 'bbs', uid: roleUid,
          server: 'cn_gf01',
          biz: 'hk4e_cn'
        })
      } catch (error) {
        logger.warn(`[DeviceManager][ltuid:${ltuidV2}] CK 已保存，但设备档案初始化失败：${error.message}`)
      }
    }

    logger.mark(`${this.e.logFnc} 保存Cookie成功 [ltuid:${mys.ltuid}]`)

    let uidMsg = ['绑定Cookie成功', mys.getUidInfo()]
    uidMsg.push('发送【#帮助】查看使用帮助')
    if (!this.e.AutoupCookie) await this.e.reply([uidMsg.join('\n'), segment.button([
      { text: '#帮助', callback: '#帮助' }
    ])])
    return true
  }

  /** 删除绑定ck */
  async delCk() {
    let game
    if (this.e.game) {
      game = this.e.game
    } else {
      game = 'gs'
    }
    // 判断是原神还是星铁
    let user = await this.user()
    // 获取当前uid
    let uidData = user.getUidData('', game = game, this.e)
    if (!uidData || uidData.type !== 'ck' || !uidData.ltuid) {
      return `删除失败：当前的UID${uidData?.uid}无CK信息`
    }
    let mys = await MysUser.create(uidData.ltuid)
    if (!mys) {
      return `删除失败：当前的UID${uidData?.uid}无CK信息`
    }
    let msg = ['绑定Cookie已删除', mys.getUidInfo()]
    await user.delMysUser(uidData.ltuid)
    return msg.join('\n')
  }

  /** 绑定uid，若有ck的话优先使用ck-uid */
  async bingUid() {
    const pet = /[1-9][0-9]{8}/g
    const hna = /[1-9][0-9]{8}/g
    const bh2 = /[1-9][0-9]{5,7}/g
    const bh3 = /[1-9][0-9]{7,9}/g
    const wd = /[1-9][0-9]{7,8}/g
    const zzz = /(1[0-9]|[1-9])[0-9]{8}|[1-9][0-9]{7}/g
    let uid = this.e.msg.match(this.e.game == 'pet' ? pet : this.e.game == 'hna' ? hna : this.e.game == 'bh2' ? bh2 : this.e.game == 'bh3' ? bh3 : this.e.game == 'wd' ? wd : this.e.game == 'zzz' ? zzz : /(18|[1-9])[0-9]{8}/g)
    if (!uid) return
    uid = uid[0]
    if (!isDomesticUid(uid, this.e.game || 'gs')) return this.e.reply('仅支持国服 UID')
    let user = await this.user()
    await user.addRegUid(uid, this.e)
    return await this.showUid()
  }

  async delUid(index) {
    let user = await this.user()
    let game = this.e
    let uidList = user.getUidList(game)
    if (index > uidList.length) {
      return await this.e.reply(['uid序号输入错误', segment.button([
        { text: '删除uid', input: '#删除uid' }
      ])])
    }
    index = Number(index) - 1
    let uidObj = uidList[index]
    if (uidObj.type === 'ck') {
      return await this.e.reply(['CK对应UID无法直接删除，请通过【#删除ck】命令来删除', segment.button([
        { text: '删除ck', callback: '#删除ck' }
      ])])
    }
    await user.delRegUid(uidObj.uid, game)
    return await this.showUid()
  }

  /** #uid */
  async showUid() {
    let user = await this.user()
    let uids = [
      { key: 'gs', name: '原神' },
      { key: 'sr', name: '星穹铁道' },
      { key: 'zzz', name: '绝区零' },
      { key: 'wd', name: '未定事件簿' },
      { key: 'bh3', name: '崩坏三' },
      { key: 'bh2', name: '崩坏学园2' },
      { key: 'pet', name: '星布谷地' },
      { key: 'hna', name: '因缘精灵' }
    ]
    lodash.forEach(uids, (ds) => {
      ds.uidList = user.getUidList(ds.key)
      ds.uid = user.getUid(ds.key)
      lodash.forEach(ds.uidList, (uidDs) => {
        if (ds.key == 'gs' || ds.key == 'sr') {
          let player = Player.create(uidDs.uid, ds.key)
          if (player) {
            uidDs.name = player.name
            uidDs.level = player.level
            if (!uidDs.name || !uidDs.level) {
              uidDs.other_face = true
              uidDs.other_banner = true
            } else {
              let imgs = player?.faceImgs || {}
              uidDs.face = imgs.face
              uidDs.banner = imgs.banner
            }
          }
        } else {
          uidDs.other_face = true
          uidDs.other_banner = true
        }
      })
    })
    return this.e.reply([await this.e.runtime.render('genshin', 'html/user/uid-list', { uids }, { retType: 'base64' }), segment.button([
      { text: '绑定UID', input: '#绑定uid' },
      { text: '切换UID', input: '#uid' },
      { text: '删除UID', input: '#删除uid' }
    ], [
      { text: '角色', callback: '#角色' },
      { text: '探索', callback: '#探索' },
      { text: '武器', callback: '#武器' },
      { text: '深渊', callback: '#深渊' }
    ], [
      { text: '统计', callback: '#练度统计' },
      { text: '面板', callback: '#面板' },
      { text: '体力', callback: '#体力' },
      { text: '原石', callback: '#原石' }
    ], [
      { text: '七圣', callback: '#七圣召唤查询牌组' },
      { text: '抽卡', callback: '#抽卡记录' },
      { text: '充值', callback: `${this.e.game === 'sr' ? '*' : this.e.game === 'zzz' ? '%' : '#'}充值记录` }
    ])])
  }

  /** 切换uid */
  async toggleUid(index) {
    let user = await this.user()
    let game = this.e.game || 'gs'
    let uidList = user.getUidList(game)
    if (index > uidList.length) {
      return await this.e.reply(['uid序号输入错误', segment.button([
        { text: '切换uid', input: '#uid' }
      ])])
    }
    index = Number(index) - 1
    user.setMainUid(index, game)
    await user.save()
    return await this.showUid()
  }

  /** 仅为还未选择原神 UID 的用户应用抽卡链接留下的关联。 */
  async restoreGachaUids() {
    const prefix = 'Yz:genshin:mys:qq-uid:'
    for (const key of await redis.keys(prefix + '*')) {
      const qq = key.slice(prefix.length)
      if (!/^\d{5,12}$/.test(qq)) continue
      const uid = await redis.get(key)
      if (!uid || !isDomesticUid(uid, 'gs')) continue
      const user = await NoteUser.create(qq)
      if (!user.getUid('gs')) {
        user.addRegUid(uid, 'gs', false)
        await user.save()
      }
      await redis.del(key)
    }
  }

  /** 我的ck */
  async myCk() {
    let user = await this.user()
    if (!user.hasCk) {
      this.e.reply(['当前尚未绑定Cookie', segment.button([
        { text: '扫码登录', input: '#扫码登录' }
      ])])
    }
    let mys = user.getMysUser(this.e)
    if (mys) {
      await this.e.reply(`当前绑定Cookie\nuid：${mys.getUid(this.e)}`)
      await this.e.reply(mys.ck)
    }
  }

  async userAdmin() {
    this.model = 'userAdmin'
    await MysInfo.initCache()
    let stat = await MysUser.getStatData()
    return {
      saveId: 'user-admin',
      ...stat,
      _plugin: 'genshin',
      ...this.screenData
    }
  }

  async bindNoteUser() {
    let user = await this.user()
    let id = user.qq
    let { e } = this
    let { msg, mainUserId, originalUserId } = e
    if (!id) {
      return true
    }
    if (/(删除绑定|取消绑定|解除绑定|解绑|删除|取消)/.test(msg)) {
      // 删除用户
      id = originalUserId || id
      if (/主/.test(msg)) {
        let mainId = await redis.get(`Yz:NoteUser:mainId:${id}`)
        if (!mainId) {
          e.reply('当前用户没有主用户，在主用户中通过【#绑定用户】可进行绑定...')
          return true
        }
        let subIds = await Data.getCacheJSON(`Yz:NoteUser:subIds:${mainId}`)
        delete subIds[id]
        await redis.del(`Yz:NoteUser:mainId:${id}`)
        await Data.setCacheJSON(`Yz:NoteUser:subIds:${mainId}`, subIds)
        e.reply('已经解除与主用户的绑定...')
      } else if (/子/.test(msg)) {
        let subIds = await Data.getCacheJSON(`Yz:NoteUser:subIds:${id}`)
        let count = 0
        for (let key in subIds) {
          await redis.del(`Yz:NoteUser:mainId:${key}`)
          count++
        }
        if (count > 0) {
          e.reply(`已删除${count}个子用户...`)
          await redis.del(`Yz:NoteUser:subIds:${id}`)
        } else {
          e.reply('当前用户没有子用户，通过【#绑定用户】可绑定子用户...')
        }
      }
      return true
    }
    msg = msg.replace(/^#\s*(接受)?绑定(主|子)?(用户|账户|账号)/, '')
    let idRet = /^\[([a-zA-Z0-9-]{5,})](?:\[([a-zA-Z0-9-]+)])?$/.exec(msg)
    if (idRet && idRet[1]) {
      let mainId = idRet[1]
      let currId = id.toString()
      if (!idRet[2]) {
        // 子用户绑定
        if (currId === mainId) {
          if (originalUserId && originalUserId !== mainId && mainUserId === mainId) {
            e.reply('当前账户已完成绑定...')
          } else {
            e.reply('请切换到需要绑定的子用户并发送绑定命令...')
          }
          return true
        }
        let verify = (Math.floor(100000000 + Math.random() * 100000000)).toString()
        await redis.set(`Yz:NoteUser:verify:${mainId}`, verify + '||' + currId, { EX: 300 })
        e.reply([`此账号将作为子用户，绑定至主用户:${mainId}`,
          '成功绑定后，此用户输入的命令，将视作主用户命令，使用主用户的CK与UID等信息',
          '如需继续绑定，请在5分钟内，使用主账户发送以下命令：', '',
        `#接受绑定子用户[${mainId}][${verify}]`
        ].join('\n'))
        return true
      } else {
        // 接受绑定
        if (currId !== mainId) {
          e.reply('请切换到主用户并发送接受绑定的命令...')
          return true
        }
        let verify = await redis.get(`Yz:NoteUser:verify:${mainId}`) || ''
        verify = verify.split('||')
        if (!verify || verify[0] !== idRet[2] || !verify[1]) {
          e.reply('校验失败，请发送【#绑定用户】重新开始绑定流程')
          await redis.del(`Yz:NoteUser:verify:${mainId}`)
          return true
        }
        let subId = verify[1]
        await redis.del(`Yz:NoteUser:verify:${mainId}`)
        await redis.set(`Yz:NoteUser:mainId:${subId}`, mainId, { EX: 3600 * 24 * 365 })
        let subIds = await Data.getCacheJSON(`Yz:NoteUser:subIds:${mainId}`)
        subIds[subId] = 'true'
        await Data.setCacheJSON(`Yz:NoteUser:subIds:${mainId}`, subIds)
        e.reply('绑定成功，绑定的子用户可使用主用户的UID/CK等信息\n请勿接受不是自己用户的绑定，如需解绑可通过【#解绑子用户】进行解绑')
        return true
      }
    } else {
      if (mainUserId && originalUserId && originalUserId !== mainUserId) {
        e.reply('当前账户已有绑定的主账户，请使用主账户发起绑定...')
        return true
      }
      e.reply(['将此账号作为【主用户】，绑定其他子用户。', '',
        '可在多个QQ或频道间打通用户信息，子用户会使用主用户的CK与UID等信息',
        '注意：请勿接受不是自己用户的绑定！',
        '请【切换至需要绑定的子用户】并发送以下命令，获得验证命令...', '',
        `#绑定主用户[${id}]`].join('\n'))
    }
  }
}
