import plugin from '../../../lib/plugins/plugin.js'
import { SrPayData, renderImgData } from '../model/srPayLogData.js'
import path from 'path'
import { showPayLog, savePayLog } from '../model/payLogStore.js'
import { inspectRecordLink } from '../model/recordLinkType.js'

export class srPayLog extends plugin {
  dirPath = path.resolve('./data/srPayLog/')
  authKey = ''

  constructor () {
    super({
      name: '星铁充值记录',
      dsc: '古老梦华与星琼充值记录,充值统计,消费统计',
      event: 'message',
      priority: 299,
      rule: [
        {
          reg: '^#?(?:(?:星铁|星穹铁道)(?:充值|消费)(?:记录|统计)|(?:星铁|星穹铁道)?古老梦华(?:记录|统计)?)$',
          fnc: 'payLog'
        },
        {
          reg: '(.*)(self-help-query|hkrpg_self_help_inquiry|user-game-search|bill-record-user|customer-claim|player-log|auth_appid=csc|user\\.mihoyo\\.com)(.*)',
          fnc: 'getAuthKey'
        },
        {
          reg: '^#?(?:(?:星铁|星穹铁道)(?:充值|消费)(?:记录|统计)|(?:星铁|星穹铁道)?古老梦华(?:记录|统计)?)帮助$',
          fnc: 'payLogHelp'
        }
      ]
    })
  }

  async sendPayLog (data) {
    let image
    try {
      const img = await renderImgData(data)
      image = await this.renderImg('genshin', 'html/srPayLog/srPayLog', img, { retType: 'base64' })
    } catch (error) {
      logger.error('[星铁充值记录] 图片渲染失败', error)
    }
    this.reply(image || '星铁充值记录图片生成失败，请稍后发送【*充值记录】重试')
  }

  async payLog (e) {
    return showPayLog(this, e, 'sr')
  }

  async getAuthKey () {
    const link = inspectRecordLink(this.e.msg)

    // 明确的抽卡链接必须放行给 gcLog，绝不能拿 webview_gacha authkey 请求充值接口。
    if (link.isGacha) {
      return false
    }

    // `hkrpg` 只代表星铁，不代表充值。只有“星铁 + 充值业务特征”同时满足才处理。
    if (!link.isSrPay) {
      return false
    }

    if (this.e.isGroup) {
      return false
    }

    if (!link.authkey) {
      this.reply('链接无效，请重新发送')
      return false
    }

    this.authKey = link.authkey

    // 手动粘贴链接时，优先沿用链接自身 region，避免依赖外部事件是否预先填充。
    const region = this.e.region || link.region || ''

    // xiaoyao 的 srPaylog 转发第二条回复，进度提示后只发送图片或错误信息。
    this.reply('正在获取星铁消费数据，可能需要30s~~')

    let data = new SrPayData(this.authKey, this.e.uid, region)
    let imgData = await data.filtrateData()

    if (imgData?.errorMsg) {
      this.reply(imgData.errorMsg)
      return true
    }

    const failure = savePayLog(this, imgData)
    if (failure) {
      await this.reply(failure)
      return true
    }
    await this.sendPayLog(imgData)
    await redis.setEx(`Yz:starrail:mys:qq-uid:${this.e.user_id}`, 3600 * 24 * 30, imgData.uid)
    return true
  }

  payLogHelp (e) {
    e.reply("先发「#扫码登录」，使用米游社或扫码器扫描二维码登录后，再发「#刷新充值记录」或「*刷新充值记录」获取原神/星铁充值记录。")
  }
}
