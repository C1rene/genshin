import plugin from "../../../lib/plugins/plugin.js"
import fs from "node:fs"
import GachaLog from "../model/gachaLog.js"
import ExportLog from "../model/exportLog.js"
import { getAttachment } from "../model/gachaFile.js"

const _path = process.cwd() + "/plugins/genshin"

export class gcLog extends plugin {
  constructor() {
    super({
      name: "抽卡记录",
      dsc: "抽卡记录数据采集、导入与导出",
      event: "message",
      priority: 300,
      rule: [
        {
          reg: "(.*)authkey=(.*)",
          fnc: "logUrl"
        },
        {
          reg: "^#?(原神|星铁)?(强制)?导入记录(json)?$",
          fnc: "logJson"
        },
        {
          reg: "^#?(原神|星铁)?(强制)?导出记录(json)?(v2|v4(?:\\.2)?)?$",
          fnc: "exportLog"
        },
        {
          reg: "^#?(记录帮助|抽卡帮助)$",
          fnc: "help"
        },
        {
          reg: "^#?(安卓|苹果|电脑|pc|ios)帮助$",
          fnc: "helpPort"
        },
        {
          // #设置全量更新抽卡记录
          reg: "^#?设置全量(更新|获取)(抽卡|祈愿)记录\\s*(开|关|on|off)?$",
          fnc: "setFetchFullLog"
        },
      ]
    })
  }

  async init() {
    let file = ["./data/gachaJson", "./data/srJson", "./temp/html/StarRail", "./temp/uigf"]
    for (let i of file) {
      if (!fs.existsSync(i)) {
        fs.mkdirSync(i, { recursive: true })
      }
    }
  }

  /** 抽卡记录链接 */
  async logUrl() {
    const updated = await new GachaLog(this.e).logUrl()
    if (!updated) return false

    if (this.e.isGroup)
      await this.e.reply("已收到链接，请撤回", false, { at: true })
    return true
  }

  /** 导出记录 */
  exportLog() {
    const isSr = this.e.isSr || this.e.game === 'sr' || this.e.msg.includes('星铁')
    if (this.e.isGroup && !this.e.msg.includes("强制")) {
      return this.reply(`建议私聊导出，若你确认要在此导出，请发送【${isSr ? '*' : '#'}强制导出记录】`, false, { at: true })
    }
    this.e.uigfver = /v2$/i.test(this.e.msg) ? 'v2' : 'v4.2'
    return new ExportLog(this.e).exportJson()
  }

  logJson() {
    const isSr = this.e.isSr || this.e.game === 'sr' || this.e.msg.includes('星铁')
    if (this.e.isGroup && !this.e.msg.includes("强制")) {
      const prefix = isSr ? '*' : this.e.msg.includes('原神') ? '#原神' : '#'
      return this.reply(`建议私聊导入，若你确认要在此导入，请发送【${prefix}强制导入记录】`, false, { at: true })
    }

    this.setContext("logJsonFile")
    return this.reply("请发送抽卡记录 JSON 文件或下载直链（支持 UIGF v4.2）")
  }

  async logJsonFile(command) {
    // 上下文按用户保存，不能拿其他群或私聊发来的文件完成这次导入。
    if (!command) return 'continue'
    if (String(command?.group_id ?? '') !== String(this.e.group_id ?? '')) return 'continue'
    if (command?.user_id != null && String(command.user_id) !== String(this.e.user_id)) return 'continue'
    if (command?.self_id != null && String(command.self_id) !== String(this.e.self_id)) return 'continue'
    const file = getAttachment(this.e)
    if (!file && !/https?:\/\//i.test(this.e.msg)) return 'continue'

    // 文件消息在游戏前缀解析前进入上下文，只有发起指令能指定目标游戏。
    const commandMsg = String(command?.msg || '')
    const game = command?.isSr || command?.game === 'sr' || this.e?.isSr || this.e?.game === 'sr' ||
      commandMsg.includes('星铁') || /^\s*\*/.test(commandMsg)
      ? 'sr'
      : commandMsg.includes('原神') ? 'gs' : undefined
    this.finish("logJsonFile")
    await new ExportLog(this.e).logJson(game, file)

    if (this.e.isGroup)
      await this.reply("已收到文件，请撤回", false, { at: true })
  }

  help() {
    this.e.reply("先发「#扫码登录」，使用米游社或扫码器扫描二维码登录后，再发「#更新抽卡记录」或「wx更新抽卡记录」或「%更新抽卡记录」获取原神/星铁/zzz抽卡记录。\n支持发送抽卡链接导入记录，支持 UIGF v2.x、v3.0、v4.0～v4.2 JSON 文件导入与导出。")
  }

  helpPort() {
    this.help()
  }

  async setFetchFullLog() {
    let isOff = this.e.msg.includes("关") || this.e.msg.includes("off")
    await new GachaLog(this.e).setFetchFullLog(!isOff)
  }
}
