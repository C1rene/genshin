import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import common from '../../../lib/common/common.js'
import cfg from '../../../lib/config/config.js'
import MysApi from './mys/mysApi.js'
import base from './base.js'
import moment from 'moment'
import Cfg from './Cfg.js'
import _ from 'lodash'
import User from './user.js'
import MysInfo from './mys/mysInfo.js'
import MysUser from './mys/MysUser.js'
import VerificationStats from './VerificationStats.js'
import SignQueue from './SignQueue.js'
import GameSignCache from './GameSignCache.js'
import { sendSignTaskNotice } from './SignTaskNotice.js'

let signing = false
let finishTime
let Nosign = 0
export default class MysSign extends base {
    constructor(e) {
        super(e)
        this.model = 'MysSign'
    }

    static async sign(e) {
        let mysSign = new MysSign(e)

        let { cks, uids } = await Cfg.getcks(false, e.user_id)

        if (_.every(cks, _.isEmpty)) return e.reply(['无法签到，请发送【#ck帮助】查看配置教程\n或尝试【#刷新ck】', segment.button([
            { text: '#ck帮助', callback: '#ck帮助' },
            { text: '#sk帮助', callback: '#sk帮助' }
        ],[
            { text: '#扫码登录', callback: '#扫码登录' },
            { text: '#刷新ck', callback: '#刷新ck' }
        ])], false, { at: true })

        if (GameSignCache.isAllSigned(e.user_id, uids, mysSign.set.game))
            return e.reply('已完成全部签到')

        e.reply(`签到中...`, false, { at: true, recallMsg: mysSign.set.recall })

        return await mysSign.signWithImage(cks, uids)
    }

    async signWithImage(cks, uids) {
        let gameList = []
        let totalSignCount = 0

        for (let g of this.set.game) {
            let name = g == 'gs' ? '原神' : g == 'sr' ? '崩坏：星穹铁道' : g == 'zzz' ? '绝区零' : g == 'pet' ? '星布谷地' : g == 'bh3' ? '崩坏三' : g == 'bh2' ? '崩坏学园2' : '未定事件簿'
            let gameData = {
                name,
                results: []
            }

            for (let i = 0; i < uids[g].length; i++) {
                this.ckNum = Number(i) + 1
                if (i >= 1) await common.sleep(5000)
                let uid = uids[g][i]; let ck = cks[g][uid]; let retry = 0

                logger.mark(`[${name}签到]QQ: ${this.e.user_id} ${name}UID: ${uid}`)
                let verificationUser = VerificationStats.context(this.e, this.e?.user_id, {
                    qq: ck?.qq, cookie: ck?.ck, ltuid: ck?.ltuid
                })
                let res = await this.doSign(ck, uid, g, name, verificationUser)
                if (res.retcode === -1000)
                    while (res.retcode === -1000 && retry < this.set.retry) {
                        res = await this.doSign(ck, uid, g, name, verificationUser)
                        retry++
                    }

                GameSignCache.setStatus(ck?.qq || this.e.user_id, g, uid, res?.retcode === 0)

                if (res) {
                    let status = 'failed'
                    let statusText = '签到失败'
                    if (res.retcode === 0) {
                        if (res.is_sign) {
                            status = 'already'
                            statusText = '今日已签'
                        } else {
                            status = 'success'
                            statusText = '签到成功'
                        }
                    }

                    let icon = ''; let reward = ''; let totalDays = ''
                    let msgParts = res.msg.split('\n')
                    for (let part of msgParts) {
                        if (part.includes('天奖励：')) {
                            let rewardMatch = part.match(/第(\d+)天奖励：(.+)/)
                            if (rewardMatch) {
                                totalDays = rewardMatch[1]
                                reward = rewardMatch[2]
                                icon = res.icon
                            }
                        }
                    }

                    gameData.results.push({
                        index: i + 1,
                        uid,
                        status,
                        statusText,
                        icon,
                        reward,
                        totalDays
                    })

                    if (res.retcode === 0) {
                        totalSignCount++
                    }
                }
            }

            if (gameData.results.length > 0) {
                gameList.push(gameData)
            }
        }

        // 渲染图片
        let screenData = this.screenData
        screenData.tplFile = `${this._path}/plugins/genshin/resources/MysSign/html/sign/sign.html`
        screenData.pluResPath = `${this._path}/plugins/genshin/resources/MysSign/`
        let data = {
            ...screenData,
            saveId: this.e.user_id,
            quality: 100,
            totalSignCount,
            gameList
        }

        let img = await puppeteer.screenshot('MysSign/sign', data)
        if (img) {
            return this.e.reply(img, false, { at: true })
        } else {
            let textMsg = []
            for (let game of gameList) {
                textMsg.push(`\n${game.name}：`)
                for (let result of game.results) {
                    textMsg.push(`uid:${result.uid}，${result.statusText}\n第${result.totalDays}天奖励：${result.reward}`)
                }
            }
            return this.e.reply(textMsg.join('\n'), false, { at: true })
        }
    }

    async doSign(ck, uid, game, name, verificationUser = {}) {
        this.key = `${game}:Sign:${uid}`
        this.log = `[${name}uid:${uid}][qq:${_.padEnd(ck?.qq || '', 10, ' ')}]`

        // 定时任务中若数据库里出现不完整 CK，不能让单个账号中断整轮签到任务。
        if (!ck?.ck) {
            logger.error(`[${name}签到失败]${this.log} 未获取到可用cookie`)
            return {
                retcode: -100,
                msg: `\n签到失败，未获取到可用cookie\n可【#刷新ck】`,
                is_invalid: true
            }
        }

        this.mysApi = new MysApi(uid, ck.ck, { device: ck.device_id }, ck.region, ck.game_biz, game)

        let isSigned = await redis.get(this.key)
        if (isSigned) {
            let reward = await this.getReward(isSigned, game)
            return {
                retcode: 0,
                msg: `\n${name}uid:${uid}，今日已签\n第${isSigned}天奖励：${reward.reward}`,
                icon: reward.icon,
                is_sign: true
            }
        }

        await common.sleep(2000)
        let signInfo = await this.mysApi.getData('sign_info')

        if (!signInfo) {
            logger.error(`[${name}签到失败]${this.log} 签到状态接口无返回`)
            return {
                retcode: -1,
                msg: `\n签到失败：签到状态接口无返回`
            }
        }

        if (signInfo.retcode !== 0 && signInfo.message?.includes('登录')) {
            if (this.mysApi?._ckRefreshResult?.ok) this.EmptyStoken = false
            else await this.upCookie(ck.qq, ck.skid, game, uid)
            if (!this.EmptyStoken) {
                const cookieInfo = await MysInfo.checkUidBing(uid, game)

                // 有 stoken 不代表刷新 CK 一定成功。刷新失败时 checkUidBing 会返回 false；
                // 原代码继续读取 cookieInfo.ck，最终把 undefined 传给 MysApi，导致 getData 中 .match 崩溃。
                if (cookieInfo?.ck) {
                    this.mysApi = new MysApi(uid, cookieInfo.ck, { device: ck.device_id }, ck.region, ck.game_biz, game)
                    const refreshedSignInfo = await this.mysApi.getData('sign_info')
                    if (refreshedSignInfo) signInfo = refreshedSignInfo
                } else {
                    logger.error(`[${name}签到失败]${this.log} 自动刷新cookie后未获取到可用绑定cookie`)
                }
            }

            if (signInfo?.retcode !== 0 && signInfo?.message?.includes('登录')) {
                logger.error(`[${name}签到失败]${this.log} 绑定cookie已失效`)
                if (this.set.Autodelck)
                    await Cfg.delck(ck.ltuid, ck.qq)
                return {
                    retcode: -100,
                    msg: `\n签到失败，绑定cookie已失效\n可【#刷新ck】`,
                    is_invalid: true
                }
            }
        }

        if (signInfo.retcode !== 0) {
            logger.error(`[${name}签到失败]${this.log} ${signInfo.message || '未知错误'}`)
            return {
                retcode: signInfo.retcode,
                msg: `\n签到失败：${signInfo.message || '未知错误'}`
            }
        }

        this.signInfo = signInfo.data

        if (this.signInfo.first_bind || this.signInfo.send_first) {
            logger.error(`[${name}签到失败]${this.log} 首次请先手动签到`)
            return {
                retcode: 100,
                msg: '\n签到失败：首次请先手动签到'
            }
        }

        if (this.signInfo.is_sign) {
            logger.mark(`[${name}今日已签]${this.log} 第${this.ckNum}个`)
            let reward = await this.getReward(this.signInfo.total_sign_day, game)
            this.setCache(this.signInfo.total_sign_day)
            return {
                retcode: 0,
                msg: `\n${name}uid:${uid}，今日已签\n第${this.signInfo.total_sign_day}天奖励：${reward.reward}`,
                icon: reward.icon,
                is_sign: true
            }
        }

        /** 签到 */

        let res = await this.bbsSign(name, verificationUser)

        if (res) {
            let totalSignDay = this.signInfo.total_sign_day
            if (!this.signInfo.is_sign)
                totalSignDay++

            let tips = '签到成功'

            if (this.signed)
                tips = '今日已签'

            let reward = await this.getReward(totalSignDay, game)

            this.setCache(totalSignDay)

            return {
                retcode: 0,
                msg: `\n${name}uid:${uid}，${tips}\n第${totalSignDay}天奖励：${reward.reward}`,
                icon: reward.icon
            }
        }

        return {
            retcode: -1000,
            msg: `\n${name}uid:${uid}，签到失败：${this.signMsg}`,
        }
    }

    async getReward(signDay) {
        let key = `${this.mysApi.game}:rewards`

        let icon; let reward = await redis.get(key)

        if (reward) {
            reward = JSON.parse(reward)
        } else {
            await common.sleep(1000)
            let res = await this.mysApi.getData('sign_home')
            if (!res || Number(res.retcode) !== 0) return false

            let data = res.data
            if (data && data.awards && data.awards.length > 0) {
                reward = data.awards

                let monthEnd = Number(moment().endOf('month').format('X')) - Number(moment().format('X'))
                redis.setEx(key, monthEnd, JSON.stringify(reward))
            }
        }
        if (reward && reward.length > 0) {
            reward = reward[signDay - 1] || ''
            if (reward.icon && reward.name && reward.cnt) {
                icon = reward.icon
                reward = `${reward.name}*${reward.cnt}`
            }
        } else {
            icon = ''
            reward = ''
        }

        return { icon, reward }
    }

    async setCache(day) {
        let end = Number(moment().endOf('day').format('X')) - Number(moment().format('X'))
        redis.setEx(this.key, end, String(day))
    }

    async bbsSign(name, verificationUser = {}) {
        this.signApi = true
        let api = Cfg.getConfig('api')
        await common.sleep(3000)
        let sign = await this.mysApi.getData('sign')
        this.signMsg = sign?.message ?? 'Too Many Requests'

        if (!sign || this.signMsg == 'Too Many Requests') {
            logger.mark(`[${name}签到失败]${this.log}：${sign.message || this.signMsg}`)
            return false
        }

        if (sign.retcode === -5003) {
            this.signed = true
            logger.mark(`[${name}已经签到]${this.log} 第${this.ckNum}个`)
            return true
        }

        if (sign.data?.gt) {
            await VerificationStats.addTriggered(verificationUser)
            this.signMsg = '验证码失败'
            sign.message = '验证码失败'

            let vall = new MysApi(this.mysApi.uid, this.mysApi.cookie, {}, '', '', 'all')
            let res; let retry = 0; let test_nine = sign
            if (api.type == 0) {
                res = await vall.getData('test_nine', sign?.data)
                if (res?.data?.validate) res = {
                    data: {
                        challenge: test_nine?.data?.challenge,
                        validate: res?.data?.validate
                    }
                }
            } else if (api.type == 1) {
                res = await vall.getData('recognize', sign.data)
                if (res?.resultid) {
                    let results = res
                    await common.sleep(5000)
                    res = await vall.getData('results', results)
                    while ((res?.status == 2) && retry < 10) {
                        await common.sleep(5000)
                        res = await vall.getData('results', results)
                        retry++
                    }
                }
            } else if (api.type == 2) {
                res = await vall.getData('in', sign.data)
                if (res?.request) {
                    let request = res
                    await common.sleep(5000)
                    res = await vall.getData('res', request)
                    while ((res?.request == 'CAPCHA_NOT_READY') && retry < 10) {
                        await common.sleep(5000)
                        res = await vall.getData('res', request)
                        retry++
                    }
                }
            }

            try {
                if (res?.data?.validate || res?.request?.geetest_validate) {
                    sign = await this.mysApi.getData('sign', res?.data || res?.request, false)

                    if (sign.data?.gt) {
                        logger.mark(`[${name}签到失败]${this.log}：${sign.message} 第${this.ckNum}个`)
                        return false
                    } else {
                        await VerificationStats.addPassed(verificationUser)
                        this.signMsg = '验证码成功'
                        logger.mark(`[${name}签到成功]${this.log}:验证码成功 第${this.ckNum}个`)
                        return true
                    }
                } else {
                    logger.mark(`[${name}签到失败]${this.log}：${res.msg} 第${this.ckNum}个`)
                    return false
                }
            } catch (error) {
                logger.error('签到异常：' + error)
                return false
            }
        }

        if (sign.retcode === 0 && (sign?.data?.success === 0 || sign?.message === 'OK')) {
            logger.mark(`[${name}签到成功]${this.log} 第${this.ckNum}个`)
            return true
        }

        logger.mark(`[${name}签到失败]${this.log}：${sign.message} 第${this.ckNum}个`)
        return false
    }

    async signTask(manual, targetQQs = null) {
        if (!this.set.AutoSign && !manual) return

        if (signing) {
            if (manual) await this.e.reply('签到任务进行中，完成前请勿重复执行')
            return
        }

        let { cks, uids } = await Cfg.signCk(targetQQs)

        // 自动/主人批量游戏签到按 QQ 使用游戏签到锁，仅与同 QQ 的其他游戏签到互斥。
        let taskLocks = new Set()
        let busyQQs = new Set()
        for (let game of this.set.game) {
            for (let uid of uids[game]) {
                let qq = String(cks[game]?.[uid]?.qq ?? '')
                if (!qq || taskLocks.has(qq) || busyQQs.has(qq)) continue
                if (SignQueue.tryAcquire(qq, 'game')) taskLocks.add(qq)
                else busyQQs.add(qq)
            }
        }

        if (busyQQs.size > 0) {
            for (let game of this.set.game) {
                uids[game] = uids[game].filter(uid => !busyQQs.has(String(cks[game]?.[uid]?.qq ?? '')))
                cks[game] = Object.fromEntries(Object.entries(cks[game]).filter(([, ck]) => !busyQQs.has(String(ck?.qq ?? ''))))
            }
            logger.mark(`[签到队列]跳过正在执行前置签到的QQ：${[...busyQQs].join(',')}`)
        }

        // 主人命令范围最初来自群成员名单，人数不等于实际拥有可签到 CK 的 QQ 数。
        // 以本轮真正进入签到队列的账号归属 QQ 去重统计，避免把整群成员数当作用户数。
        const targetQQCount = new Set(this.set.game.flatMap(game =>
            Object.values(cks[game] || {}).map(ck => String(ck?.qq ?? '')).filter(Boolean)
        )).size

        let length = 0
        for (let game of this.set.game)
            length += uids[game].length

        let { noSignNum } = await this.getsignNum(uids, length, cks)

        if (noSignNum <= 0 || length <= 0) {
            SignQueue.releaseMany(taskLocks, 'game')
            if (manual) await this.e.reply(busyQQs.size > 0 ? '前置签到正在执行中' : '暂无ck需要签到')
            return
        }

        Nosign = noSignNum
        signing = true

        try {
        const START = moment().unix()
        let tips = ['【开始签到任务】']

        let time = 0
        for (let i = 0; i < noSignNum; i++)
            time += (Math.floor(Math.random() * 6000)) / 1000 + 3

        if (Array.isArray(targetQQs))
            tips.push(`\n按当前主人命令范围签到，共${targetQQCount}个QQ`)
        else
            tips.push('\n按当前自动签到权限范围执行')

        finishTime = moment().add(time, 's').format('MM-DD HH:mm:ss')

        let smsg = '\n'
        for (let game of this.set.game)
            smsg += `${game == 'gs' ? '原神' : game == 'sr' ? '星铁' : game == 'zzz' ? '绝区零' : game == 'pet' ? '星布谷地' : game == 'bh3' ? '崩三' : game == 'bh2' ? '崩二' : '未定'}：${uids[game].length}|`
        tips.push(smsg)

        tips.push(`\n未签：${noSignNum}个`)
        tips.push(`\n预计需要：${Cfg.countTime(time)}`)
        if (time > 120) tips.push(`\n完成时间：${finishTime}`)

        logger.mark(`签到ck:${length}个，预计需要${Cfg.countTime(time)} ${finishTime} 完成`)
        await this.send(manual, tips)

        let sucNum = _.fromPairs(this.set.game.map((game) => [game, 0]))
        let finshNum = _.fromPairs(this.set.game.map((game) => [game, 0]))
        let failNum = _.fromPairs(this.set.game.map((game) => [game, 0]))
        let invalidNum = _.fromPairs(this.set.game.map((game) => [game, 0]))
        let invalidqq = []

        for (let g of this.set.game) {
            let name = g == 'gs' ? '原神' : g == 'sr' ? '星铁' : g == 'zzz' ? '绝区零' : g == 'pet' ? '星布谷地' : g == 'bh3' ? '崩三' : g == 'bh2' ? '崩二' : '未定'
            for (let i = 0; i < uids[g].length; i++) {
                this.ckNum = Number(i) + 1
                let uid = uids[g][i]
                let ck = cks[g][uid]
                Nosign = Nosign - 1

                if (await redis.get(`${g}:Sign:${uid}`)) {
                    finshNum[g]++
                    continue
                }

                logger.mark(`自动签到[${name}]用户·QQ:${ck.qq} UID:${ck.uid}`)

                let retry = 0
                let verificationUser = manual
                    ? VerificationStats.context(this.e, this.e?.user_id, { qq: ck?.qq, cookie: ck?.ck, ltuid: ck?.ltuid })
                    : VerificationStats.context(null, ck.qq, { qq: ck?.qq, cookie: ck?.ck, ltuid: ck?.ltuid })

                let ret = await this.doSign(ck, ck.uid, g, name, verificationUser)
                if (ret.retcode === -1000)
                    while (ret.retcode === -1000 && retry < this.set.retry) {
                        ret = await this.doSign(ck, ck.uid, g, name, verificationUser)
                        retry++
                    }

                GameSignCache.setStatus(ck?.qq, g, uid, ret?.retcode === 0)

                if (ret.retcode === 0) {
                    if (ret.is_sign) finshNum[g]++
                    else sucNum[g]++
                } else if (ret.is_invalid) {
                    invalidNum[g]++
                    if (!invalidqq?.includes(ck.qq))
                        invalidqq.push(ck.qq)
                } else {
                    failNum[g]++
                }

                if (this.signApi)
                    this.signApi = false
            }
        }

        const END = moment().unix()
        let msg = `【签到任务完成】\n总耗时：${Cfg.countTime(END - START)}`
        for (let game of this.set.game)
            msg += `\n${game == 'gs' ? '原神' : game == 'sr' ? '崩坏：星穹铁道' : game == 'zzz' ? '绝区零' : game == 'pet' ? '星布谷地' : game == 'bh3' ? '崩坏三' : game == 'bh2' ? '崩坏学园2' : '未定事件簿'}：\n成功：${sucNum[game]} | 已签：${finshNum[game]} | 失败：${failNum[game]}`

        msg += '\n失效ck：\n'
        for (let game of this.set.game)
            if (invalidNum[game] > 0)
                msg += `${game == 'gs' ? '原神' : game == 'sr' ? '星铁' : game == 'zzz' ? '绝区零' : game == 'pet' ? '星布谷地' : game == 'bh3' ? '崩三' : game == 'bh2' ? '崩二' : '未定'}：${invalidNum[game]}|`

        msg += '\n'
        let qq = invalidqq.slice()
        let qqnum = this.set.invalid || 2
        msg += qq.map((e, i) => {
            let line = `${i + 1}. ${e}`
            if ((i + 1) % qqnum === 0) line += '\n'
            else line += '，'
            return line
        })

        await this.send(manual, msg.trimEnd())
        } finally {
            signing = false
            Nosign = 0
            SignQueue.releaseMany(taskLocks, 'game')
        }
    }

    async send(manual, msg) {
        return sendSignTaskNotice(msg, {
            manual,
            event: this.e,
            groups: this.white.signPush,
            masterQQ: manual ? undefined : cfg.masterQQ,
            master: manual ? undefined : cfg.master,
            notifyMaster: manual || this.white.notifyMaster !== false,
            firstMasterOnly: true,
            label: '游戏签到推送',
            waitForGroup: () => common.sleep(1000)
        })
    }

    async getsignNum(uids, length, cks = null) {
        let signNum = 0
        for (let g of this.set.game)
            for (let i of uids[g])
                if (await redis.get(`${g}:Sign:${i}`)) {
                    signNum++
                    let qq = cks?.[g]?.[i]?.qq
                    if (qq) GameSignCache.setStatus(qq, g, i, true)
                }

        let noSignNum = length - signNum

        noSignNum = noSignNum > 0 ? noSignNum : 0

        return { noSignNum, signNum }
    }

    async upCookie(qq, skid, gameHint = '', uidHint = '') {
        let { sks, ltuids } = await this.getStoken(qq)
        if (!sks || !ltuids?.length) return false

        let refreshed = false
        for (let id of ltuids) {
            let sk = sks[id]
            if (skid && skid !== `${sk.stuid}_${qq}`) continue
            if (!sk.mid) {
                logger.error(`[刷新CK][QQ:${qq}][ltuid:${sk.stuid}]SK记录缺少MID，无法生成完整v2 CK`)
                continue
            }

            let game = ['gs', 'sr', 'zzz', 'pet'].includes(gameHint) ? gameHint : ''
            if (!game && /^hyg_(?:cn|global)$/.test(String(sk.game_biz || ''))) game = 'pet'
            if (!game && sk.type == 'hoyolab') {
                if (/os_/.test(sk.region)) game = 'gs'
                else if (/official/.test(sk.region)) game = 'sr'
                else if (/_us|_eu|_jp|_sg/.test(sk.region)) game = 'zzz'
            } else if (!game) {
                if (/cn_/.test(sk.region)) game = 'gs'
                else if (/_cn/.test(sk.region)) game = String(sk.uid || '').length < 10 ? 'zzz' : 'sr'
            }
            let targetUid = uidHint || sk.uid
            if (!['gs', 'sr', 'zzz', 'pet'].includes(game) || !targetUid) {
                logger.error(`[刷新CK][QQ:${qq}][ltuid:${sk.stuid}]缺少有效游戏区服或 UID`)
                continue
            }

            let mysUser = await MysUser.create(sk.stuid)
            let mysApi = new MysApi(targetUid, sk.sk, { game, device: mysUser?.device })
            let isGlobal = !/cn_|_cn/.test(mysApi.getServer())
            let ltoken = ''
            let cookieToken = ''

            if (isGlobal) {
                let res = await mysApi.getData('getBySToken')
                let tokens = res?.data?.tokens || []
                ltoken = (tokens.find(item => Number(item.token_type) === 2) || tokens[0])?.token || ''
                cookieToken = (tokens.find(item => Number(item.token_type) === 4) || tokens[1])?.token || ''
            } else {
                let ltokenRes = await mysApi.getData('exchange', { token: sk.stoken, type: 2, mid: sk.mid })
                let cookieRes = await mysApi.getData('exchange', { token: sk.stoken, type: 4, mid: sk.mid })
                ltoken = ltokenRes?.data?.token?.token || ''
                cookieToken = cookieRes?.data?.token?.token || ''
            }

            if (!ltoken || !cookieToken) {
                logger.error(`[刷新CK][QQ:${qq}][ltuid:${sk.stuid}]Stoken 交换失败`)
                continue
            }

            // 用继承原事件方法的独立对象承载当前账号，避免改写 this.e.user_id/ck。
            const refreshEvent = Object.create(this.e || null)
            refreshEvent.user_id = qq
            refreshEvent.ck = MysApi.buildV2Ck({ ltuid: sk.stuid, ltoken, cookieToken, mid: sk.mid })
            refreshEvent.AutoupCookie = true
            if (await new User(refreshEvent).bing()) {
                MysApi.ckRefreshCache.set(String(sk.stuid), { at: Date.now(), ret: { ok: true, ck: refreshEvent.ck, ltuid: String(sk.stuid), qq } })
                MysApi.skScanCache = null
                refreshed = true
                logger.mark(`[刷新CK][QQ:${qq}][ltuid:${sk.stuid}]成功`)
            }
        }
        return refreshed
    }

    async getStoken(qq) {
        let sks = await Cfg.getsks(false, qq, false, true)
        if (_.isEmpty(sks)) {
            this.EmptyStoken = true
            return false
        } else {
            this.EmptyStoken = false
        }

        let ltuids = _.map(sks, 'id')

        return { sks, ltuids }
    }
}
