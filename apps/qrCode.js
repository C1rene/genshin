import plugin from '../../../lib/plugins/plugin.js'
import common from '../../../lib/common/common.js'
import Cfg from '../model/Cfg.js'
import User from '../model/user.js'
import MysApi from '../model/mys/mysApi.js'
import qrcode from '../model/qrCode.js'

let refreshingAllCk = false

export class qrCode extends plugin {
    constructor() {
        super({
            name: 'genshin·刷新',
            dsc: '查看 SK、米币查询与批量刷新 Cookie',
            event: 'message',
            priority: Cfg.getConfig('config').priority,
            rule: [
                {
                    reg: '^#?(刷新|更新)全部(c|C)(oo)?k(ie)?$',
                    permission: 'master',
                    fnc: 'upAllCookie'
                },
                {
                    reg: '^#?米币查询$',
                    fnc: 'bbsisSign'
                },
                {
                    reg: '^#?我的[sS][kK]$',
                    fnc: 'getStoken'
                }
            ]
        })
    }

    async bbsisSign(e) {
        const account = await new qrcode(e).getStoken(e)
        if (!account) return true
        const { sks, ltuids } = account

        let msgs = []
        for (let i of ltuids) {
            let mysApi = new MysApi(sks[i].stuid, sks[i].sk, { game: 'bbs' }, sks[i].region)

            let res = await mysApi.getData('bbsisSign')
            if (!res?.data) {
                msgs.push(`stuid：${sks[i].stuid}，请求异常：${res.message}`)
  		    } else {
                msgs.push(`米游社通行证：${sks[i].stuid}`)
                msgs.push(`当前米游币数量为：${res.data.total_points}，今日剩余可获取：${res.data.can_get_points}`)
            }
            msgs.push('*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-')
        }
        msgs = msgs.join('\n')
        return e.reply(msgs)
    }

    async getStoken(e) {
        if (e.group || e.isGroup || !e.isPrivate) return e.reply('请私聊发送指令')
        const account = await new qrcode(e).getStoken(e)
        if (!account) return true
        const { sks, ltuids } = account
        let msgs = []
        msgs.push('stoken绑定信息：')
        for (let i of ltuids) {
            msgs.push(`米游社通行证：${sks[i].stuid}`)
            msgs.push(`stoken：${sks[i].sk}`)
            msgs.push('*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-')
        }
        msgs = msgs.join('\n')
        return e.reply(msgs)
    }

    /** 复用 MysApi 的统一服别判断与 Stoken 交换逻辑。 */
    async exchangeCkBySk(sk, records = []) {
        return await MysApi.exchangeStoken(sk, records)
    }

    /** 主人指令：按 stuid 去重，汇总所有角色区服证据后批量刷新 Cookie。 */
    async upAllCookie(e) {
        if (refreshingAllCk) {
            return e.reply('刷新全部ck任务正在进行中，请稍后再试')
        }

        const skMap = await Cfg.getsks(true, '', true)
        const entries = Object.values(skMap || {})
        if (!entries.length) return e.reply('暂无已绑定的stoken数据')

        const groups = new Map()
        for (const entry of entries) {
            const stuid = String(entry.stuid || '')
            if (!stuid) continue
            if (!groups.has(stuid)) groups.set(stuid, { stuid, bindings: [], roles: [] })
            const group = groups.get(stuid)
            group.bindings.push(entry)
            const roles = Array.isArray(entry.roles) && entry.roles.length ? entry.roles : [entry]
            for (const role of roles) {
                if (!group.roles.some(item => item.uid === role.uid && item.game_biz === role.game_biz &&
                  item.region === role.region && item.region_name === role.region_name)) group.roles.push(role)
            }
        }

        const list = [...groups.values()]
        if (!list.length) return e.reply('没有找到可刷新的 Stoken 记录')

        refreshingAllCk = true
        const start = Date.now()
        let successCount = 0
        let bindingSuccessCount = 0
        const skFailList = []
        const ambiguousList = []
        const bindFailList = []

        try {
            await e.reply(`开始刷新全部ck，共 ${list.length} 个 Stuid 账号，请稍候...`)

            for (let idx = 0; idx < list.length; idx++) {
                const group = list[idx]
                const bindings = group.bindings
                const representative = bindings.find(item => item.stoken && item.mid && item.userId)
                    || bindings.find(item => item.stoken && item.mid)
                    || bindings[0]
                const stokens = [...new Set(bindings.map(item => String(item.stoken || '')).filter(Boolean))]
                const mids = [...new Set(bindings.map(item => String(item.mid || '')).filter(Boolean))]

                try {
                    if (stokens.length !== 1 || mids.length !== 1) {
                        ambiguousList.push(`stuid:${group.stuid} - 同一账号存在多份不同 Stoken 或 MID`)
                        continue
                    }
                    if (!representative?.stoken || !representative?.mid) {
                        skFailList.push(`stuid:${group.stuid} - Stoken 或 MID 不完整`)
                        continue
                    }

                    const sk = {
                        ...representative,
                        stuid: group.stuid,
                        stoken: stokens[0],
                        mid: mids[0],
                        roles: group.roles,
                        sk: `stuid=${group.stuid};stoken=${stokens[0]};mid=${mids[0]};${representative.ltoken ? `ltoken=${representative.ltoken};` : ''}`
                    }
                    const ret = await this.exchangeCkBySk(sk, group.roles)
                    if (!ret.ok) {
                        const line = `QQ:${[...new Set(bindings.map(item => String(item.userId || '')).filter(Boolean))].join('/')} (stuid:${group.stuid}) - ${ret.reason}`
                        if (ret.ambiguous) ambiguousList.push(line)
                        else skFailList.push(line)
                        logger.warn(`[刷新全部ck] stuid:${group.stuid} 交换失败：${ret.reason}`)
                        continue
                    }

                    const userIds = [...new Set(bindings.map(item => String(item.userId || '')).filter(Boolean))]
                    if (!userIds.length) {
                        bindFailList.push(`stuid:${group.stuid} - 缺少绑定 QQ，无法通过 User.bing 保存`)
                        continue
                    }

                    let accountSaved = false
                    for (const userId of userIds) {
                        const bindEvent = {
                            user_id: userId,
                            ck: ret.ck,
                            AutoupCookie: true,
                            logFnc: '[刷新全部ck]'
                        }
                        try {
                            const ok = await new User(bindEvent).bing()
                            if (ok) {
                                accountSaved = true
                                bindingSuccessCount++
                            } else {
                                bindFailList.push(`QQ:${userId} (stuid:${group.stuid}) - CK 校验或保存失败`)
                            }
                        } catch (error) {
                            bindFailList.push(`QQ:${userId} (stuid:${group.stuid}) - ${error?.message || '未知异常'}`)
                        }
                    }

                    if (accountSaved) {
                        successCount++
                        Cfg.updateSkLtoken(group.stuid, ret.ltoken)
                        MysApi.ckRefreshCache.set(group.stuid, {
                            at: Date.now(),
                            ret: { ok: true, ck: ret.ck, ltuid: group.stuid, qq: userIds[0], ltoken: ret.ltoken }
                        })
                        MysApi.skScanCache = null
                        logger.mark(`[刷新全部ck]更新成功 (${idx + 1}/${list.length}) stuid:${group.stuid} server:${ret.serverType}`)
                    }
                } catch (error) {
                    bindFailList.push(`stuid:${group.stuid} - ${error?.message || '未知异常'}`)
                    logger.error(`[刷新全部ck]处理异常 stuid:${group.stuid}`, error)
                }

                finally {
                    if (idx < list.length - 1) {
                        await common.sleep(1000 + Math.floor(Math.random() * 1000))
                    }
                }
            }

            const elapsed = Cfg.countTime(Math.max(1, Math.round((Date.now() - start) / 1000)))
            const msgs = [
                '【刷新全部ck完成】',
                `账号：${list.length} | 成功：${successCount} | 成功绑定关系：${bindingSuccessCount} | SK 失效/异常：${skFailList.length} | 区服不明确：${ambiguousList.length} | 绑定失败：${bindFailList.length}`,
                `总耗时：${elapsed}`
            ]

            const appendFailList = (title, items) => {
                if (!items.length) return
                msgs.push(`\n${title}：`)
                msgs.push(...items.slice(0, 15))
                if (items.length > 15) msgs.push(`...其余 ${items.length - 15} 条请查看控制台日志`)
            }
            appendFailList('SK 失效/异常列表', skFailList)
            appendFailList('区服冲突/无法判断列表', ambiguousList)
            appendFailList('CK 绑定失败列表', bindFailList)

            await e.reply(msgs.join('\n'))
        } finally {
            refreshingAllCk = false
        }
    }
}
