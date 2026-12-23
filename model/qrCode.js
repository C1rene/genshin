import Cfg from './Cfg.js'
import _ from 'lodash'
import base from './base.js'

export default class qrCode extends base {
    constructor(e) {
        super(e)
        this.model = 'qrCode'
    }

    async getStoken(e) {
        const sks = await Cfg.getsks(false, e.user_id)
        if (_.isEmpty(sks)) {
            await e.reply(['未找到可用的 Stoken，请先发送【#扫码登录】绑定账号。', segment.button([
                { text: '#扫码登录', callback: '#扫码登录' }
            ])], false, { at: true })
            return false
        }

        let ltuids = _.map(sks, 'id')

        return { sks, ltuids }
    }
}
