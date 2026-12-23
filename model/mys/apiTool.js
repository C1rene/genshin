import { isDomesticContext, isDomesticUid } from './serverType.js'
import crypto from 'crypto'
import Cfg from '../Cfg.js'
/**
 * 整合接口用于查询数据
 * 方便后续用于解耦
 * 临时处理，后续大概率重写 主要原因（懒）
 */
export default class apiTool {
  /**
   *
   * @param {用户uid} uid
   * @param {区服} server
   * @param {是否为星穹铁道或其他游戏? type(bool or string)} isSr
   */
  constructor(uid, server, game, biz) {
    this.uid = uid
    this.game = game || 'gs'
    this.server = server
    this.biz = biz
    this.uuid = crypto.randomUUID()
    this.api = Cfg.getConfig('api')
  }

  getUrlMap = (data = {}, versions = Cfg.getMysVersions()) => {
    if (!isDomesticContext(this.server, this.biz)) return {}
    if (this.uid && !['bbs', 'all'].includes(this.game) && !isDomesticUid(this.uid, this.game)) return {}
    const productName = data?.productName || data?.deviceProfile?.deviceProduct || 'XQ-BC52_EEA'
    const deviceType = data?.deviceType || data?.deviceProfile?.deviceName || 'XQ-BC52'
    const modelName = data?.modelName || data?.deviceProfile?.deviceModel || 'XQ-BC52'
    const oaid = data?.oaid || data?.deviceProfile?.oaid || this.uuid
    const osVersion = data?.osVersion || data?.deviceProfile?.androidVersion || '13'
    const deviceInfo = data?.deviceInfo || data?.deviceProfile?.deviceFingerprint || 'Sony/XQ-BC52_EEA/XQ-BC52:13/61.2.A.0.472A/061002A0000472A0046651803:user/release-keys'
    const board = data?.board || data?.deviceProfile?.deviceBoard || 'lahaina'
    const deviceBrand = deviceInfo.split('/')[0]
    const deviceDisplay = deviceInfo.split('/')[3]
    let bbs_api = 'https://bbs-api.miyoushe.com/'
    let pass_api = 'https://passport-api.miyoushe.com/'
    const host = 'https://api-takumi.mihoyo.com/'
    const hostRecord = 'https://api-takumi-record.mihoyo.com/'
    const hostPublicData = 'https://public-data-api.mihoyo.com/'
    let urlMap = {
      all: {
        createGeetest: {
          url: `${host}event/toolcomsrv/risk/createGeetest`,
          query: `is_high=true&app_key=${data.app_key}`
        },
        verifyGeetest: {
          url: `${host}event/toolcomsrv/risk/verifyGeetest`,
          body: {
            geetest_challenge: data.challenge || data.geetest_challenge,
            geetest_validate: data.validate || data.geetest_validate,
            geetest_seccode: `${data.validate || data.geetest_validate}|jordan`,
            app_key: data.app_key
          }
        },
        createVerification: {
          url: `${hostRecord}game_record/app/card/wapi/createVerification`,
          query: 'is_high=true'
        },
        verifyVerification: {
          url: `${hostRecord}game_record/app/card/wapi/verifyVerification`,
          body: {
            geetest_challenge: data.challenge || data.geetest_challenge,
            geetest_validate: data.validate || data.geetest_validate,
            geetest_seccode: `${data.validate || data.geetest_validate}|jordan`
          }
        },
        test_nine: {
          url: `${this.api.api}`,
          query: `gt=${data.gt}&challenge=${data.challenge}`
        },
        recognize: {
          url: `${this.api.api}`,
          config: `${this.api.key}&${this.api.query}&gt=${data.gt}&challenge=${data.challenge}`
        },
        results: {
          url: `${this.api.resapi}`,
          config: `${this.api.key}&resultid=${data.resultid}`
        },
        in: {
          url: `${this.api.api}`,
          query: `${this.api.key}&${this.api.query}&gt=${data.gt}&challenge=${data.challenge}`
        },
        res: {
          url: `${this.api.resapi}`,
          query: `${this.api.key}&${this.api.resquery}&id=${data.request}`
        }
      },
      bbs: {
        bbsisSign: {
          url: `${bbs_api}apihub/sapi/getUserMissionsState`,
          types: 'bbs'
        },
        querySignInStatus: {
          url: `${bbs_api}apihub/sapi/querySignInStatus`,
          query: `gids=${data.signId}`,
          types: 'bbs'
        },
        bbsSign: {
          url: `${bbs_api}apihub/app/api/signIn`,
          body: {
            gids: data.signId
          },
          sign: true,
          types: 'bbs'
        },
        bbsGetCaptcha: {
          url: `${bbs_api}misc/api/createVerification`,
          query: 'is_high=true',
          types: 'bbs'
        },
        bbsCaptchaVerify: {
          url: `${bbs_api}misc/api/verifyVerification`,
          body: {
            "geetest_challenge": data.challenge || data.geetest_challenge,
            "geetest_validate": data.validate || data.geetest_validate,
            "geetest_seccode": `${data.validate || data.geetest_validate}|jordan`
          },
          types: 'bbs'
        },
        bbsPostList: {
          url: `${bbs_api}post/api/getForumPostList`,
          query: `forum_id=${data.forumId}&is_good=false&is_hot=false&page_size=20&sort_type=1`,
          types: 'bbs'
        },
        bbsVotePost: {
          url: `${bbs_api}apihub/sapi/upvotePost`,
          body: {
            "post_id": data.postId,
            "is_cancel": false
          },
          types: 'bbs'
        },
        deviceLogin: {
          url: `${bbs_api}apihub/api/deviceLogin`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        },
        saveDevice: {
          url: `${bbs_api}apihub/api/saveDevice`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        },
        UserGame: {
          url: `${host}binding/api/getUserGameRolesByCookie`,
          query: `game_biz=${this.biz}`
        },
        exchange: {
          url: `${pass_api}account/ma-cn-session/app/exchange`,
          body: {
            src_token: {
              token: data.token,
              token_type: 1
            },
            mid: data.mid,
            dst_token_type: data.type
          },
          types: 'exchange'
        },
        getFp: {
          url: `${hostPublicData}device-fp/api/getFp`,
          body: {
            app_name: 'bbs_cn',
            bbs_device_id: `${data.bbsDeviceId || this.uuid}`,
            device_fp: data.seedFp || this.uuid.replace(/-/g, '').slice(0, 13),
            device_id: data.fpDeviceId || this.uuid.replace(/-/g, '').slice(0, 16),
            ext_fields: `{"proxyStatus":1,"isRoot":0,"romCapacity":"${data.romCapacity || '768'}","deviceName":"${modelName}","productName":"${productName}","romRemain":"${data.romRemain || '727'}","hostname":"BuildHost","screenSize":"${data.screenSize || '1096x2434'}","isTablet":0,"aaid":"${data.aaid || this.uuid}","model":"${modelName}","brand":"${deviceBrand}","hardware":"${data.hardware || 'qcom'}","deviceType":"${deviceType}","devId":"REL","serialNumber":"${data.serialNumber || 'unknown'}","sdCapacity":${data.sdCapacity || 224845},"buildTime":"${data.buildTime || '1692775759000'}","buildUser":"${data.buildUser || 'BuildUser'}","simState":1,"ramRemain":"${data.ramRemain || '218344'}","appUpdateTimeDiff":${data.appUpdateTimeDiff || 1740498108042},"deviceInfo":"${deviceInfo}","vaid":"${data.vaid || this.uuid}","buildType":"user","sdkVersion":"${data.sdkVersion || '33'}","ui_mode":"UI_MODE_TYPE_NORMAL","isMockLocation":0,"cpuType":"arm64-v8a","isAirMode":0,"ringMode":2,"chargeStatus":1,"manufacturer":"${deviceBrand}","emulatorStatus":0,"appMemory":"768","osVersion":"${osVersion}","vendor":"unknown","accelerometer":"${data.accelerometer || '-1.588236x6.8404818x6.999604'}","sdRemain":${data.sdRemain || 218214},"buildTags":"release-keys","packageName":"${data.packageName || 'com.mihoyo.hyperion'}","networkType":"WiFi","oaid":"${oaid}","debugStatus":1,"ramCapacity":"${data.ramCapacity || '224845'}","magnetometer":"${data.magnetometer || '-47.04375x51.3375x137.96251'}","display":"${deviceDisplay}","appInstallTimeDiff":${data.appInstallTimeDiff || 1740498108042},"packageVersion":"${versions.mysSdkVersion}","gyroscope":"${data.gyroscope || '-0.22601996x-0.09453133x0.09040799'}","batteryStatus":${data.batteryStatus || 88},"hasKeyboard":0,"board":"${board}"}`,
            platform: '2',
            seed_id: `${data.seedId || this.uuid}`,
            seed_time: new Date().getTime() + ''
          }
        }
      },
      gs: {
        UserGame: {
          url: `${host}binding/api/getUserGameRolesByCookie`,
          query: `game_biz=hk4e_cn&region=${this.server}&game_uid=${this.uid}`
        },
        sign: {
          url: `${host}event/luna/hk4e/sign`,// 国服原神签到
          body: { act_id: 'e202311201442471', region: this.server, uid: this.uid, lang: 'zh-cn' },
          types: 'sign'
        },
        sign_info: {
          url: `${host}event/luna/hk4e/info`,
          query: `lang=zh-cn&act_id=e202311201442471&region=${this.server}&uid=${this.uid}`,
          types: 'sign'
        },
        sign_home: {
          url: `${host}event/luna/hk4e/home`,
          query: 'lang=zh-cn&act_id=e202311201442471',
          types: 'sign'
        },
        exchange: {
          url: `${pass_api}account/ma-cn-session/app/exchange`,
          body: {
            src_token: { token: data.token, token_type: 1 },
            mid: data.mid,
            dst_token_type: data.type
          },
          types: 'exchange'
        },
        useCdk: {
          url: 'https://hk4e-api.mihoyo.com/common/apicdkey/api/webExchangeCdkey',
          query: `cdkey=${encodeURIComponent(data.cdk || '')}&game_biz=hk4e_cn&lang=zh-cn&region=${this.server}&uid=${this.uid}`
        },
        getFp: {
          url: `${hostPublicData}device-fp/api/getFp`,
          body: {
            app_name: 'bbs_cn',
            bbs_device_id: `${data.bbsDeviceId || this.uuid}`,
            device_fp: data.seedFp || this.uuid.replace(/-/g, '').slice(0, 13),
            device_id: data.fpDeviceId || this.uuid.replace(/-/g, '').slice(0, 16),
            ext_fields: `{"proxyStatus":1,"isRoot":0,"romCapacity":"${data.romCapacity || '768'}","deviceName":"${modelName}","productName":"${productName}","romRemain":"${data.romRemain || '727'}","hostname":"BuildHost","screenSize":"${data.screenSize || '1096x2434'}","isTablet":0,"aaid":"${data.aaid || this.uuid}","model":"${modelName}","brand":"${deviceBrand}","hardware":"${data.hardware || 'qcom'}","deviceType":"${deviceType}","devId":"REL","serialNumber":"${data.serialNumber || 'unknown'}","sdCapacity":${data.sdCapacity || 224845},"buildTime":"${data.buildTime || '1692775759000'}","buildUser":"${data.buildUser || 'BuildUser'}","simState":1,"ramRemain":"${data.ramRemain || '218344'}","appUpdateTimeDiff":${data.appUpdateTimeDiff || 1740498108042},"deviceInfo":"${deviceInfo}","vaid":"${data.vaid || this.uuid}","buildType":"user","sdkVersion":"${data.sdkVersion || '33'}","ui_mode":"UI_MODE_TYPE_NORMAL","isMockLocation":0,"cpuType":"arm64-v8a","isAirMode":0,"ringMode":2,"chargeStatus":1,"manufacturer":"${deviceBrand}","emulatorStatus":0,"appMemory":"768","osVersion":"${osVersion}","vendor":"unknown","accelerometer":"${data.accelerometer || '-1.588236x6.8404818x6.999604'}","sdRemain":${data.sdRemain || 218214},"buildTags":"release-keys","packageName":"${data.packageName || 'com.mihoyo.hyperion'}","networkType":"WiFi","oaid":"${oaid}","debugStatus":1,"ramCapacity":"${data.ramCapacity || '224845'}","magnetometer":"${data.magnetometer || '-47.04375x51.3375x137.96251'}","display":"${deviceDisplay}","appInstallTimeDiff":${data.appInstallTimeDiff || 1740498108042},"packageVersion":"${versions.mysSdkVersion}","gyroscope":"${data.gyroscope || '-0.22601996x-0.09453133x0.09040799'}","batteryStatus":${data.batteryStatus || 88},"hasKeyboard":0,"board":"${board}"}`,
            platform: '2',
            seed_id: `${data.seedId || this.uuid}`,
            seed_time: new Date().getTime() + ''
          }
        },
        /** 首页宝箱 */
        index: {
          url: `${hostRecord}game_record/app/genshin/api/index`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /** 深渊 */
        spiralAbyss: {
          url: `${hostRecord}game_record/app/genshin/api/spiralAbyss`,
          query: `role_id=${this.uid}&schedule_type=${data.schedule_type || 1}&server=${this.server}`
        },
        /** 幻想真境剧诗 */
        role_combat: {
          url: `${hostRecord}game_record/app/genshin/api/role_combat`,
          query: `role_id=${this.uid}&need_detail=true&server=${this.server}`
        },
        /** 幽境危战 */
        hard_challenge: {
          url: `${hostRecord}game_record/app/genshin/api/hard_challenge`,
          query: `role_id=${this.uid}&need_detail=true&server=${this.server}`
          // 先只做获取详细信息的（需要ck）
        },
        /** 幽境危战增益角色 */
        hard_challenge_popularity: {
          url: `${hostRecord}game_record/app/genshin/api/hard_challenge/popularity`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /** 角色详情 */
        character: {
          url: `${hostRecord}game_record/app/genshin/api/character/list`,
          body: { role_id: this.uid, server: this.server }
        },
        /** 角色面板 */
        characterDetail: {
          url: `${hostRecord}game_record/app/genshin/api/character/detail`,
          body: { role_id: this.uid, server: this.server, character_ids: data.character_ids}
        },
        /** 树脂 */
        dailyNote: {
          url: `${hostRecord}game_record/app/genshin/api/dailyNote`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /** 详情 */
        detail: {
          url: `${host}event/e20200928calculate/v1/sync/avatar/detail`,
          query: `uid=${this.uid}&region=${this.server}&avatar_id=${data.avatar_id}`
        },
        /** 札记 */
        ys_ledger: {
          url: 'https://act-hk4e-api.mihoyo.com/event/ys_ledger/monthInfo',
          query: `month=${data.month}&bind_uid=${this.uid}&bind_region=${this.server}`
        },
        /** 养成计算器 */
        compute: {
          url: `${host}event/e20200928calculate/v3/batch_compute`,
          body: data.body
        },
        blueprintCompute: {
          url: `${host}event/e20200928calculate/v1/furniture/compute`,
          body: data.body
        },
        /** 养成计算器 */
        blueprint: {
          url: `${host}event/e20200928calculate/v1/furniture/blueprint`,
          query: `share_code=${data.share_code}&region=${this.server}`
        },
        /** 角色技能 */
        avatarSkill: {
          url: `${host}event/e20200928calculate/v1/avatarSkill/list`,
          query: `avatar_id=${data.avatar_id}`
        },
        /** 七圣召唤数据 */
        basicInfo: {
          url: `${hostRecord}game_record/app/genshin/api/gcg/basicInfo`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /**七圣牌组 */
        deckList: {
          url: `${hostRecord}game_record/app/genshin/api/gcg/deckList`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /** 七圣召唤角色牌数据 */
        avatar_cardList: {
          url: `${hostRecord}game_record/app/genshin/api/gcg/cardList`,
          query: `limit=999&need_action=false&need_avatar=true&need_stats=true&offset=0&role_id=${this.uid}&server=${this.server}`
        },
        /** 七圣召唤行动牌数据 */
        action_cardList: {
          url: `${hostRecord}game_record/app/genshin/api/gcg/cardList`,
          query: `limit=999&need_action=true&need_avatar=false&need_stats=true&offset=0&role_id=${this.uid}&server=${this.server}`
        },
        deviceLogin: {
          url: `${bbs_api}apihub/api/deviceLogin`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        },
        saveDevice: {
          url: `${bbs_api}apihub/api/saveDevice`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        }
      },
      sr: {
        UserGame: {
          url: `${host}binding/api/getUserGameRolesByCookie`,
          query: `game_biz=hkrpg_cn&region=${this.server}&game_uid=${this.uid}`
        },
        sign: {
          url: `${host}event/luna/hkrpg/sign`,// 国服星铁签到
          body: { act_id: 'e202304121516551', region: this.server, uid: this.uid, lang: 'zh-cn' },
          types: 'sign'
        },
        sign_info: {
          url: `${host}event/luna/hkrpg/info`,
          query: `lang=zh-cn&act_id=e202304121516551&region=${this.server}&uid=${this.uid}`,
          types: 'sign'
        },
        sign_home: {
          url: `${host}event/luna/hkrpg/home`,
          query: 'lang=zh-cn&act_id=e202304121516551',
          types: 'sign'
        },
        exchange: {
          url: `${pass_api}account/ma-cn-session/app/exchange`,
          body: {
            src_token: { token: data.token, token_type: 1 },
            mid: data.mid,
            dst_token_type: data.type
          },
          types: 'exchange'
        },
        getFp: {
          url: `${hostPublicData}device-fp/api/getFp`,
          body: {
            app_name: 'bbs_cn',
            bbs_device_id: `${data.bbsDeviceId || this.uuid}`,
            device_fp: data.seedFp || this.uuid.replace(/-/g, '').slice(0, 13),
            device_id: data.fpDeviceId || this.uuid.replace(/-/g, '').slice(0, 16),
            ext_fields: `{"proxyStatus":1,"isRoot":0,"romCapacity":"${data.romCapacity || '768'}","deviceName":"${modelName}","productName":"${productName}","romRemain":"${data.romRemain || '727'}","hostname":"BuildHost","screenSize":"${data.screenSize || '1096x2434'}","isTablet":0,"aaid":"${data.aaid || this.uuid}","model":"${modelName}","brand":"${deviceBrand}","hardware":"${data.hardware || 'qcom'}","deviceType":"${deviceType}","devId":"REL","serialNumber":"${data.serialNumber || 'unknown'}","sdCapacity":${data.sdCapacity || 224845},"buildTime":"${data.buildTime || '1692775759000'}","buildUser":"${data.buildUser || 'BuildUser'}","simState":1,"ramRemain":"${data.ramRemain || '218344'}","appUpdateTimeDiff":${data.appUpdateTimeDiff || 1740498108042},"deviceInfo":"${deviceInfo}","vaid":"${data.vaid || this.uuid}","buildType":"user","sdkVersion":"${data.sdkVersion || '33'}","ui_mode":"UI_MODE_TYPE_NORMAL","isMockLocation":0,"cpuType":"arm64-v8a","isAirMode":0,"ringMode":2,"chargeStatus":1,"manufacturer":"${deviceBrand}","emulatorStatus":0,"appMemory":"768","osVersion":"${osVersion}","vendor":"unknown","accelerometer":"${data.accelerometer || '-1.588236x6.8404818x6.999604'}","sdRemain":${data.sdRemain || 218214},"buildTags":"release-keys","packageName":"${data.packageName || 'com.mihoyo.hyperion'}","networkType":"WiFi","oaid":"${oaid}","debugStatus":1,"ramCapacity":"${data.ramCapacity || '224845'}","magnetometer":"${data.magnetometer || '-47.04375x51.3375x137.96251'}","display":"${deviceDisplay}","appInstallTimeDiff":${data.appInstallTimeDiff || 1740498108042},"packageVersion":"${versions.mysSdkVersion}","gyroscope":"${data.gyroscope || '-0.22601996x-0.09453133x0.09040799'}","batteryStatus":${data.batteryStatus || 88},"hasKeyboard":0,"board":"${board}"}`,
            platform: '2',
            seed_id: `${data.seedId || this.uuid}`,
            seed_time: new Date().getTime() + ''
          }
        },
        /** 首页宝箱 */
        index: {
          url: `${hostRecord}game_record/app/hkrpg/api/index`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        brief: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge_brief`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        basicInfo: {
          url: `${hostRecord}game_record/app/hkrpg/api/role/basicInfo`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /** 深渊 （混沌回忆） */
        spiralAbyss: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge`,
          query: `role_id=${this.uid}&schedule_type=${data.schedule_type || 1}&server=${this.server}`
        },
        /** 角色面板 */
        avatarInfo: {
          url: `${hostRecord}game_record/app/hkrpg/api/avatar/info`,
          query: `need_wiki=true&role_id=${this.uid}&server=${this.server}`
        },
        /** 开拓月历接口 */
        ys_ledger: {
          url: `${host}event/srledger/month_info`,
          query: `lang=zh-cn&region=${this.server}&uid=${this.uid}&month=${data.month}`
        },
        /** 角色详情 */
        character: {
          url: `${hostRecord}game_record/app/hkrpg/api/avatar/basic`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /** 树脂 */
        dailyNote: {
          url: `${hostRecord}game_record/app/hkrpg/api/note`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /** 养成计算器 */
        compute: {
          url: `${host}event/rpgcalc/compute?`,
          query: `game=hkrpg`,
          body: data.body
        },
        /** 详情 */
        detail: {
          url: `${host}event/rpgcalc/avatar/detail`,
          query: `game=hkrpg&lang=zh-cn&item_id=${data.avatar_id}&tab_from=${data.tab_from}&change_target_level=0&uid=${this.uid}&region=${this.server}`
        },
        srChallenge: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge`,
          query: `isPrev=&need_all=true&role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srChallengeSimple: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge`,
          query: `role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srChallengeStory: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge_story`,
          query: `isPrev=&need_all=true&role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srChallengeStorySimple: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge_story`,
          query: `role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srChallengeBoss: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge_boss`,
          query: `isPrev=&need_all=true&role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srChallengeBossSimple: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge_boss`,
          query: `role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srChallengePeak: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge_peak`,
          query: `isPrev=&need_all=true&role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srChallengePeakSimple: {
          url: `${hostRecord}game_record/app/hkrpg/api/challenge_peak`,
          query: `role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srRogue: {
          url: `${hostRecord}game_record/app/hkrpg/api/rogue`,
          query: `need_detail=true&role_id=${this.uid}&schedule_type=${data.schedule_type || '1'}&server=${this.server}`
        },
        srRogueLocust: {
          url: `${hostRecord}game_record/app/hkrpg/api/rogue_locust`,
          query: `need_detail=true&role_id=${this.uid}&server=${this.server}`
        },
        srRogueTourn: {
          url: `${hostRecord}game_record/app/hkrpg/api/rogue_tourn`,
          query: `need_detail=true&role_id=${this.uid}&server=${this.server}`
        },
        srGridFight: {
          url: `${hostRecord}game_record/app/hkrpg/api/grid_fight`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        deviceLogin: {
          url: `${bbs_api}apihub/api/deviceLogin`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        },
        saveDevice: {
          url: `${bbs_api}apihub/api/saveDevice`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        }
      },
      zzz: {
        UserGame: {
          url: `${host}binding/api/getUserGameRolesByCookie`,
          query: `game_biz=nap_cn&region=${this.server}&game_uid=${this.uid}`
        },
        sign: {
          url: `${host}event/luna/zzz/sign`,// 国服绝区零签到
          body: { act_id: 'e202406242138391', region: this.server, uid: this.uid, lang: 'zh-cn' },
          types: 'sign'
        },
        sign_info: {
          url: `${host}event/luna/zzz/info`,
          query: `lang=zh-cn&act_id=e202406242138391&region=${this.server}&uid=${this.uid}`,
          types: 'sign'
        },
        sign_home: {
          url: `${host}event/luna/zzz/home`,
          query: 'lang=zh-cn&act_id=e202406242138391',
          types: 'sign'
        },
        exchange: {
          url: `${pass_api}account/ma-cn-session/app/exchange`,
          body: {
            src_token: { token: data.token, token_type: 1 },
            mid: data.mid,
            dst_token_type: data.type
          },
          types: 'exchange'
        },
        useCdk: {
          url: 'https://public-operation-nap.mihoyo.com/common/apicdkey/api/webExchangeCdkey',
          query: `cdkey=${encodeURIComponent(data.cdk || '')}&game_biz=nap_cn&lang=zh-cn&region=${this.server}&uid=${this.uid}`
        },
        getFp: {
          url: `${hostPublicData}device-fp/api/getFp`,
          body: {
            app_name: 'bbs_cn',
            bbs_device_id: `${data.bbsDeviceId || this.uuid}`,
            device_fp: data.seedFp || this.uuid.replace(/-/g, '').slice(0, 13),
            device_id: data.fpDeviceId || this.uuid.replace(/-/g, '').slice(0, 16),
            ext_fields: `{"proxyStatus":1,"isRoot":0,"romCapacity":"${data.romCapacity || '768'}","deviceName":"${modelName}","productName":"${productName}","romRemain":"${data.romRemain || '727'}","hostname":"BuildHost","screenSize":"${data.screenSize || '1096x2434'}","isTablet":0,"aaid":"${data.aaid || this.uuid}","model":"${modelName}","brand":"${deviceBrand}","hardware":"${data.hardware || 'qcom'}","deviceType":"${deviceType}","devId":"REL","serialNumber":"${data.serialNumber || 'unknown'}","sdCapacity":${data.sdCapacity || 224845},"buildTime":"${data.buildTime || '1692775759000'}","buildUser":"${data.buildUser || 'BuildUser'}","simState":1,"ramRemain":"${data.ramRemain || '218344'}","appUpdateTimeDiff":${data.appUpdateTimeDiff || 1740498108042},"deviceInfo":"${deviceInfo}","vaid":"${data.vaid || this.uuid}","buildType":"user","sdkVersion":"${data.sdkVersion || '33'}","ui_mode":"UI_MODE_TYPE_NORMAL","isMockLocation":0,"cpuType":"arm64-v8a","isAirMode":0,"ringMode":2,"chargeStatus":1,"manufacturer":"${deviceBrand}","emulatorStatus":0,"appMemory":"768","osVersion":"${osVersion}","vendor":"unknown","accelerometer":"${data.accelerometer || '-1.588236x6.8404818x6.999604'}","sdRemain":${data.sdRemain || 218214},"buildTags":"release-keys","packageName":"${data.packageName || 'com.mihoyo.hyperion'}","networkType":"WiFi","oaid":"${oaid}","debugStatus":1,"ramCapacity":"${data.ramCapacity || '224845'}","magnetometer":"${data.magnetometer || '-47.04375x51.3375x137.96251'}","display":"${deviceDisplay}","appInstallTimeDiff":${data.appInstallTimeDiff || 1740498108042},"packageVersion":"${versions.mysSdkVersion}","gyroscope":"${data.gyroscope || '-0.22601996x-0.09453133x0.09040799'}","batteryStatus":${data.batteryStatus || 88},"hasKeyboard":0,"board":"${board}"}`,
            platform: '2',
            seed_id: `${data.seedId || this.uuid}`,
            seed_time: new Date().getTime() + ''
          }
        },
        /** 首页宝箱 */
        index: {
          url: `${hostRecord}event/game_record_zzz/api/zzz/index`,
          query: `lang=zh-cn&role_id=${this.uid}&server=${this.server}`
        },
        /** 角色详情 */
        character: {
          url: `${hostRecord}event/game_record_zzz/api/zzz/avatar/basic`,
          query: `lang=zh-cn&role_id=${this.uid}&server=${this.server}`
        },
        /** 树脂 */
        dailyNote: {
          url: `${hostRecord}event/game_record_zzz/api/zzz/note`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        /** 邦布 */
        buddy: {
          url: `${hostRecord}event/game_record_zzz/api/zzz/buddy/info`,
          query: `lang=zh-cn&role_id=${this.uid}&server=${this.server}`
        },
        /** 绳网月报（菲林） */
        ledger: {
          url: `${host}event/nap_ledger/month_info`,
          query: `uid=${this.uid}&region=${this.server}&month=${data.month}`
        },
        tickets: {
          url: `${hostRecord}event/game_record_zzz/api/zzz/cur_gacha_detail`,
          query: `uid=${this.uid}&region=${this.server}`
        },
        deviceLogin: {
          url: `${bbs_api}apihub/api/deviceLogin`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        },
        saveDevice: {
          url: `${bbs_api}apihub/api/saveDevice`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        }
      },
      wd: {
        UserGame: {
          url: `${host}binding/api/getUserGameRolesByCookie`,
          query: `game_biz=nxx_cn&region=${this.server}&game_uid=${this.uid}`
        },
        sign: {
          url: `${host}event/luna/nxx/sign`,// 国服未定签到
          body: { act_id: 'e202202251749321', region: this.server, uid: this.uid, lang: 'zh-cn' },
          types: 'sign'
        },
        sign_info: {
          url: `${host}event/luna/nxx/info`,
          query: `lang=zh-cn&act_id=e202202251749321&region=${this.server}&uid=${this.uid}`,
          types: 'sign'
        },
        sign_home: {
          url: `${host}event/luna/nxx/home`,
          query: 'lang=zh-cn&act_id=e202202251749321',
          types: 'sign'
        },
        getFp: {
          url: `${hostPublicData}device-fp/api/getFp`,
          body: {
            app_name: 'bbs_cn',
            bbs_device_id: `${data.bbsDeviceId || this.uuid}`,
            device_fp: data.seedFp || this.uuid.replace(/-/g, '').slice(0, 13),
            device_id: data.fpDeviceId || this.uuid.replace(/-/g, '').slice(0, 16),
            ext_fields: `{"proxyStatus":1,"isRoot":0,"romCapacity":"${data.romCapacity || '768'}","deviceName":"${modelName}","productName":"${productName}","romRemain":"${data.romRemain || '727'}","hostname":"BuildHost","screenSize":"${data.screenSize || '1096x2434'}","isTablet":0,"aaid":"${data.aaid || this.uuid}","model":"${modelName}","brand":"${deviceBrand}","hardware":"${data.hardware || 'qcom'}","deviceType":"${deviceType}","devId":"REL","serialNumber":"${data.serialNumber || 'unknown'}","sdCapacity":${data.sdCapacity || 224845},"buildTime":"${data.buildTime || '1692775759000'}","buildUser":"${data.buildUser || 'BuildUser'}","simState":1,"ramRemain":"${data.ramRemain || '218344'}","appUpdateTimeDiff":${data.appUpdateTimeDiff || 1740498108042},"deviceInfo":"${deviceInfo}","vaid":"${data.vaid || this.uuid}","buildType":"user","sdkVersion":"${data.sdkVersion || '33'}","ui_mode":"UI_MODE_TYPE_NORMAL","isMockLocation":0,"cpuType":"arm64-v8a","isAirMode":0,"ringMode":2,"chargeStatus":1,"manufacturer":"${deviceBrand}","emulatorStatus":0,"appMemory":"768","osVersion":"${osVersion}","vendor":"unknown","accelerometer":"${data.accelerometer || '-1.588236x6.8404818x6.999604'}","sdRemain":${data.sdRemain || 218214},"buildTags":"release-keys","packageName":"${data.packageName || 'com.mihoyo.hyperion'}","networkType":"WiFi","oaid":"${oaid}","debugStatus":1,"ramCapacity":"${data.ramCapacity || '224845'}","magnetometer":"${data.magnetometer || '-47.04375x51.3375x137.96251'}","display":"${deviceDisplay}","appInstallTimeDiff":${data.appInstallTimeDiff || 1740498108042},"packageVersion":"${versions.mysSdkVersion}","gyroscope":"${data.gyroscope || '-0.22601996x-0.09453133x0.09040799'}","batteryStatus":${data.batteryStatus || 88},"hasKeyboard":0,"board":"${board}"}`,
            platform: '2',
            seed_id: `${data.seedId || this.uuid}`,
            seed_time: new Date().getTime() + ''
          }
        },
        deviceLogin: {
          url: `${bbs_api}apihub/api/deviceLogin`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        },
        saveDevice: {
          url: `${bbs_api}apihub/api/saveDevice`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        }
      },
      // 星布谷地复用 DeviceManager 的按 ltuid 设备档案与通用 BBS getFp；这里不复制上游固定设备字段。
      pet: {
        UserGame: {
          url: `${host}binding/api/getUserGameRolesByCookie`,
          query: `game_biz=hyg_cn&region=${this.server}&game_uid=${this.uid}`
        },
        sign: {
          url: `${host}event/luna/hyg/sign`,
          body: { act_id: 'e202611241658231', region: this.server, uid: this.uid, lang: 'zh-cn' },
          types: 'sign'
        },
        sign_info: {
          url: `${host}event/luna/hyg/info`,
          query: `lang=zh-cn&act_id=e202611241658231&region=${this.server}&uid=${this.uid}`,
          types: 'sign'
        },
        sign_home: {
          url: `${host}event/luna/hyg/home`,
          query: 'lang=zh-cn&act_id=e202611241658231',
          types: 'sign'
        },
        exchange: {
          url: `${pass_api}account/ma-cn-session/app/exchange`,
          body: {
            src_token: { token: data.token, token_type: 1 },
            mid: data.mid,
            dst_token_type: data.type
          },
          types: 'exchange'
        },
        useCdk: {
          url: 'https://hyg-sdk.mihoyo.com/common/apicdkey/api/webExchangeCdkeyRisk',
          body: {
            cdkey: data.cdk,
            game_biz: 'hyg_cn',
            lang: 'zh-cn',
            region: this.server,
            uid: this.uid
          }
        }
      },
      bh3: {
        bh3_cn: {
          url: 'https://api-takumi.mihoyo.com/binding/api/getUserGameRolesByCookie',
          query: 'game_biz=bh3_cn'
        },
        UserGame: {
          url: `${host}binding/api/getUserGameRolesByCookie`,
          query: `game_biz=bh3_cn&region=${this.server}&game_uid=${this.uid}`
        },
        sign: {
          url: `${host}event/luna/bh3/sign`,// 国服崩三签到
          body: { act_id: 'e202306201626331', region: this.server, uid: this.uid, lang: 'zh-cn' },
          types: 'sign'
        },
        sign_info: {
          url: `${host}event/luna/bh3/info`,
          query: `lang=zh-cn&act_id=e202306201626331&region=${this.server}&uid=${this.uid}`,
          types: 'sign'
        },
        sign_home: {
          url: `${host}event/luna/bh3/home`,
          query: 'lang=zh-cn&act_id=e202306201626331',
          types: 'sign'
        },
        getFp: {
          url: `${hostPublicData}device-fp/api/getFp`,
          body: {
            app_name: 'bbs_cn',
            bbs_device_id: `${data.bbsDeviceId || this.uuid}`,
            device_fp: data.seedFp || this.uuid.replace(/-/g, '').slice(0, 13),
            device_id: data.fpDeviceId || this.uuid.replace(/-/g, '').slice(0, 16),
            ext_fields: `{"proxyStatus":1,"isRoot":0,"romCapacity":"${data.romCapacity || '768'}","deviceName":"${modelName}","productName":"${productName}","romRemain":"${data.romRemain || '727'}","hostname":"BuildHost","screenSize":"${data.screenSize || '1096x2434'}","isTablet":0,"aaid":"${data.aaid || this.uuid}","model":"${modelName}","brand":"${deviceBrand}","hardware":"${data.hardware || 'qcom'}","deviceType":"${deviceType}","devId":"REL","serialNumber":"${data.serialNumber || 'unknown'}","sdCapacity":${data.sdCapacity || 224845},"buildTime":"${data.buildTime || '1692775759000'}","buildUser":"${data.buildUser || 'BuildUser'}","simState":1,"ramRemain":"${data.ramRemain || '218344'}","appUpdateTimeDiff":${data.appUpdateTimeDiff || 1740498108042},"deviceInfo":"${deviceInfo}","vaid":"${data.vaid || this.uuid}","buildType":"user","sdkVersion":"${data.sdkVersion || '33'}","ui_mode":"UI_MODE_TYPE_NORMAL","isMockLocation":0,"cpuType":"arm64-v8a","isAirMode":0,"ringMode":2,"chargeStatus":1,"manufacturer":"${deviceBrand}","emulatorStatus":0,"appMemory":"768","osVersion":"${osVersion}","vendor":"unknown","accelerometer":"${data.accelerometer || '-1.588236x6.8404818x6.999604'}","sdRemain":${data.sdRemain || 218214},"buildTags":"release-keys","packageName":"${data.packageName || 'com.mihoyo.hyperion'}","networkType":"WiFi","oaid":"${oaid}","debugStatus":1,"ramCapacity":"${data.ramCapacity || '224845'}","magnetometer":"${data.magnetometer || '-47.04375x51.3375x137.96251'}","display":"${deviceDisplay}","appInstallTimeDiff":${data.appInstallTimeDiff || 1740498108042},"packageVersion":"${versions.mysSdkVersion}","gyroscope":"${data.gyroscope || '-0.22601996x-0.09453133x0.09040799'}","batteryStatus":${data.batteryStatus || 88},"hasKeyboard":0,"board":"${board}"}`,
            platform: '2',
            seed_id: `${data.seedId || this.uuid}`,
            seed_time: new Date().getTime() + ''
          }
        },
        /** 体力 */
        dailyNote: {
          url: `${hostRecord}game_record/appv2/honkai3rd/api/note`,
          query: `role_id=${this.uid}&server=${this.server}`
        },
        deviceLogin: {
          url: `${bbs_api}apihub/api/deviceLogin`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        },
        saveDevice: {
          url: `${bbs_api}apihub/api/saveDevice`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        }
      },
      bh2: {
        bh2_cn: {
          url: 'https://api-takumi.mihoyo.com/binding/api/getUserGameRolesByCookie',
          query: 'game_biz=bh2_cn'
        },
        UserGame: {
          url: `${host}binding/api/getUserGameRolesByCookie`,
          query: `game_biz=bh2_cn&region=${this.server}&game_uid=${this.uid}`
        },
        sign: {
          url: `${host}event/luna/bh2/sign`,// 国服崩二签到
          body: { act_id: 'e202203291431091', region: this.server, uid: this.uid, lang: 'zh-cn' },
          types: 'sign'
        },
        sign_info: {
          url: `${host}event/luna/bh2/info`,
          query: `lang=zh-cn&act_id=e202203291431091&region=${this.server}&uid=${this.uid}`,
          types: 'sign'
        },
        sign_home: {
          url: `${host}event/luna/bh2/home`,
          query: 'lang=zh-cn&act_id=e202203291431091',
          types: 'sign'
        },
        getFp: {
          url: `${hostPublicData}device-fp/api/getFp`,
          body: {
            app_name: 'bbs_cn',
            bbs_device_id: `${data.bbsDeviceId || this.uuid}`,
            device_fp: data.seedFp || this.uuid.replace(/-/g, '').slice(0, 13),
            device_id: data.fpDeviceId || this.uuid.replace(/-/g, '').slice(0, 16),
            ext_fields: `{"proxyStatus":1,"isRoot":0,"romCapacity":"${data.romCapacity || '768'}","deviceName":"${modelName}","productName":"${productName}","romRemain":"${data.romRemain || '727'}","hostname":"BuildHost","screenSize":"${data.screenSize || '1096x2434'}","isTablet":0,"aaid":"${data.aaid || this.uuid}","model":"${modelName}","brand":"${deviceBrand}","hardware":"${data.hardware || 'qcom'}","deviceType":"${deviceType}","devId":"REL","serialNumber":"${data.serialNumber || 'unknown'}","sdCapacity":${data.sdCapacity || 224845},"buildTime":"${data.buildTime || '1692775759000'}","buildUser":"${data.buildUser || 'BuildUser'}","simState":1,"ramRemain":"${data.ramRemain || '218344'}","appUpdateTimeDiff":${data.appUpdateTimeDiff || 1740498108042},"deviceInfo":"${deviceInfo}","vaid":"${data.vaid || this.uuid}","buildType":"user","sdkVersion":"${data.sdkVersion || '33'}","ui_mode":"UI_MODE_TYPE_NORMAL","isMockLocation":0,"cpuType":"arm64-v8a","isAirMode":0,"ringMode":2,"chargeStatus":1,"manufacturer":"${deviceBrand}","emulatorStatus":0,"appMemory":"768","osVersion":"${osVersion}","vendor":"unknown","accelerometer":"${data.accelerometer || '-1.588236x6.8404818x6.999604'}","sdRemain":${data.sdRemain || 218214},"buildTags":"release-keys","packageName":"${data.packageName || 'com.mihoyo.hyperion'}","networkType":"WiFi","oaid":"${oaid}","debugStatus":1,"ramCapacity":"${data.ramCapacity || '224845'}","magnetometer":"${data.magnetometer || '-47.04375x51.3375x137.96251'}","display":"${deviceDisplay}","appInstallTimeDiff":${data.appInstallTimeDiff || 1740498108042},"packageVersion":"${versions.mysSdkVersion}","gyroscope":"${data.gyroscope || '-0.22601996x-0.09453133x0.09040799'}","batteryStatus":${data.batteryStatus || 88},"hasKeyboard":0,"board":"${board}"}`,
            platform: '2',
            seed_id: `${data.seedId || this.uuid}`,
            seed_time: new Date().getTime() + ''
          }
        },
        deviceLogin: {
          url: `${bbs_api}apihub/api/deviceLogin`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        },
        saveDevice: {
          url: `${bbs_api}apihub/api/saveDevice`,
          body: {
            app_version: versions.mysAppVersion,
            device_id: data.deviceId,
            device_name: `${deviceBrand} ${modelName}`,
            os_version: data.sdkVersion || '33',
            platform: 'Android',
            registration_id: data.registrationId || this.generateSeed(19)
          }
        }
      }
    }

    // 仅为三款游戏的客服充值查询生成授权。
    if (data.auth_appid === 'csc' && ['gs', 'sr', 'zzz'].includes(this.game)) {
      const game = { gs: 'hk4e', sr: 'hkrpg', zzz: 'nap' }[this.game]
      urlMap[this.game].AuthKey = {
        url: host + 'binding/api/genAuthKey',
        body: {
          auth_appid: 'csc', game_biz: game + '_cn',
          game_uid: Number(this.uid), region: this.server
        },
        types: 'authkey'
      }
    }
    return urlMap[this.game]
  }

  generateSeed(length = 16) {
    const characters = '0123456789abcdef'
    let result = ''
    for (let i = 0; i < length; i++) {
      result += characters[Math.floor(Math.random() * characters.length)]
    }
    return result
  }
}
