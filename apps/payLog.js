import plugin from '../../../lib/plugins/plugin.js'
import { PayData, renderImgData } from '../model/payLogData.js'
import path from 'path'
import { showPayLog, savePayLog } from '../model/payLogStore.js'

export class payLog extends plugin {
  dirPath = path.resolve('./data/payLog/')
  authKey = ''

  constructor () {
    super({
      name: '充值记录',
      dsc: '充值记录,消费记录,充值统计,消费统计',
      event: 'message',
      priority: 299,
      rule: [
        {
          reg: '^#?(充值|消费)(记录|统计)$',
          fnc: 'payLog'
        },
        {
          // 优先级高于抽卡记录，但是发送抽卡链接时不会抢指令，对比过米游社链接和抽卡链接，该字段为米游社链接字段
          reg: '(.*)(user-game-search|bill-record-user|customer-claim|player-log|user.mihoyo.com)(.*)',
          fnc: 'getAuthKey'
        },
        {
          reg: '^#?(充值|消费)(记录|统计)帮助$',
          fnc: 'payLogHelp'
        }
      ]
    })
  }

  async sendPayLog (data) {
    let image
    try {
      const img = await renderImgData(data)
      image = await this.renderImg('genshin', 'html/payLog/payLog', img, { retType: 'base64' })
    } catch (error) {
      logger.error('[原神充值记录] 图片渲染失败', error)
    }
    this.reply(image || '充值记录图片生成失败，请稍后发送【#充值记录】重试')
  }

  async payLog (e) {
    return showPayLog(this, e, 'gs')
  }

  async getAuthKey () {
    // 判断是否为群聊发送
    if (this.e.isGroup) {
      return false
    }

    // 判断字段中是否有authkey
    if (!this.e.msg.includes('authkey')) {
      this.reply('链接无效，请重新发送')
      return false
    }

    // 解析出authKey
    let match = this.e.msg.match(/&authkey=([^&\s\u4e00-\u9fa5]+)/)
    if (!match) {
      this.reply('链接无效，请重新发送')
      return false
    }
    this.authKey = decodeURIComponent(match[1])

    // xiaoyao 的 gcPaylog 转发第二条回复，进度提示后只发送图片或错误信息。
    this.reply('正在获取消费数据，可能需要30s~~')
    let data = new PayData(this.authKey)
    let imgData = await data.filtrateData()
    if (imgData?.errorMsg) {
      this.reply(imgData?.errorMsg)
      return true
    }

    const failure = savePayLog(this, imgData)
    if (failure) {
      await this.reply(failure)
      return true
    }
    await this.sendPayLog(imgData)
    await redis.setEx(`Yz:genshin:mys:qq-uid:${this.e.user_id}`, 3600 * 24 * 30, imgData.uid)
    return true
  }

  payLogHelp (e) {
    e.reply("先发「#扫码登录」，使用米游社或扫码器扫描二维码登录后，再发「#刷新充值记录」或「*刷新充值记录」获取原神/星铁充值记录。")
  }
}
