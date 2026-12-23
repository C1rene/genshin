import common from '../../../lib/common/common.js'
import getDeviceFp from './getDeviceFp.js'
import MysApi from './mys/mysApi.js'
import Cfg from './Cfg.js'
import VerificationStats from './VerificationStats.js'

export default class Handler {
  get apiCfg() {
    return Cfg.getConfig('api')
  }
  async getvali (e, mysApi, type, data = {}) {
    if (!this.apiCfg.handleQueryVerification) return { data: null, message: '需要验证', retcode: 1034 }
    let res
    try {
      res = await mysApi.getData(type, data)
      if (res?.retcode == 0 || (type == 'detail' && res?.retcode == -1002)) return res

      res = await this.geetest(e, mysApi, res?.retcode)
      if (!res?.data?.challenge) {
        return { data: null, message: '验证码失败', retcode: res?.retcode }
      }

      if (data?.headers) {
        data.headers = {
          ...data.headers,
          'x-rpc-challenge': res?.data?.challenge,
        }
      } else {
        if (!data) data = {}
        data.headers = {
          'x-rpc-challenge': res?.data?.challenge,
        }
      }
      res = await mysApi.getData(type, data)

      if (!(res?.retcode === 0 || (type == 'detail' && res?.retcode === -1002))) {
        return { data: null, message: '验证码失败', retcode: res?.retcode }
      }
    } catch (error) {
      logger.error(error)
      return { data: null, message: '出错了', retcode: res?.retcode }
    }
    return res
  }

  async geetest (e, data, retcode = 1034) {
    if (!this.apiCfg.handleQueryVerification) return { data: null, message: '需要验证', retcode }
    let res
    let { uid, cookie, game } = data
    if (e?.game) game = e?.game
    let vali = new MysApi(uid, cookie, data.option || {}, '', '', 'all')

    try {
      let challenge_game = game == 'zzz' ? '8' : game == 'sr' ? '6' : '2'
      let { deviceFp } = await getDeviceFp.Fp(uid, cookie, game)
      let headers = { 'x-rpc-device_fp': deviceFp, 'x-rpc-challenge_game': challenge_game }
      let app_key = game == 'zzz' ? 'game_record_zzz' : game == 'sr' ? 'hkrpg_game_record' : ''

      const verificationUser = VerificationStats.context(e, e?.user_id, { cookie, ltuid: MysApi.getLtuid(cookie) })
      await VerificationStats.addTriggered(verificationUser)
      res = await vali.getData(retcode === 10035 ? 'createGeetest' : 'createVerification', { headers, app_key })
      if (!res || res?.retcode !== 0) {
        return { data: null, message: '未知错误，可能为cookie失效', retcode: 10103 }
      }

      let test_nine = res
      let retry = 0
      if (this.apiCfg.type == 0) {
        res = await vali.getData('test_nine', res?.data)
        if (res?.data?.validate) res = {
          data: {
            challenge: test_nine?.data?.challenge,
            validate: res?.data?.validate
          }
        }
      } else if (this.apiCfg.type == 1) {
        res = await vali.getData('recognize', res?.data)
        if (res?.resultid) {
          let results = res
          await common.sleep(5000)
          res = await vali.getData('results', results)
          while ((res?.status == 2) && retry < 10) {
            await common.sleep(5000)
            res = await vali.getData('results', results)
            retry++
          }
        }
      } else if (this.apiCfg.type == 2) {
        res = await vali.getData('in', res?.data)
        if (res?.request) {
          let request = res
          await common.sleep(5000)
          res = await vali.getData('res', request)
          while ((res?.request == 'CAPCHA_NOT_READY') && retry < 10) {
            await common.sleep(5000)
            res = await vali.getData('res', request)
            retry++
          }
        }
      }
      if (res?.data?.validate || res?.request?.geetest_validate) {
        res = await vali.getData(retcode === 10035 ? 'verifyGeetest' : 'verifyVerification', {
          ...res?.data ? res.data : res.request,
          headers,
          app_key
        })
      } else {
        return { data: null, message: '验证码失败', retcode }
      }

      if (res?.data?.challenge) {
        await VerificationStats.addPassed(verificationUser)
        return res
      }
    } catch (error) {
      logger.error(error)
    }
    return { data: null, message: '验证码失败', retcode: retcode }
  }
}
