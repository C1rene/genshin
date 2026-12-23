import Cfg from './model/Cfg.js'
import _ from 'lodash'

const mysVersionLabels = {
  mysAppVersion: '米游社 App 版本',
  mysSdkVersion: '米游社 SDK 版本'
}

const dsSaltLabels = {
  dsSaltBbs: '社区操作鉴权',
  dsSaltGameSign: '游戏每日签到',
  dsSaltQuery: '游戏数据查询',
  dsSaltBbsSign: '社区板块签到'
}

const requiredLabels = { ...mysVersionLabels, ...dsSaltLabels }

// 支持锅巴
export function supportGuoba() {
  let groupList = Array.from(Bot.gl.values())
  groupList = groupList.map(item => item = { label: `${item.bot_id || Bot.uin}-${item.group_name}-${item.group_id}`, value: `${item.bot_id || Bot.uin}:${item.group_id}` })
  return {
    // 插件信息，将会显示在前端页面
    // 如果你的插件没有在插件库里，那么需要填上补充信息
    // 如果存在的话，那么填不填就无所谓了，填了就以你的信息为准
    pluginInfo: {
      name: 'genshin',
      title: 'genshin',
      author: '@C1rene',
      authorLink: 'https://github.com/C1rene',
      link: 'https://github.com/C1rene/genshin',
      isV3: true,
      isV2: false,
      description: '提供genshin插件体力、签到等部分功能的配置',
      // 显示图标，此为个性化配置
      // 图标可在 https://icon-sets.iconify.design 这里进行搜索
      icon: 'bx:atom',
      // 图标颜色，例：#FF0000 或 rgb(255, 0, 0)
      iconColor: 'rgb(241,212,152)',
      // 如果想要显示成图片，也可以填写图标路径（绝对路径）
      // iconPath: path.join(_paths.pluginRoot, 'resources/images/icon.png'),
    },
    // 配置项信息
    configInfo: {
      // 配置项 schemas
      schemas: [
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '插件设置'
        },
        ...Object.entries(mysVersionLabels).map(([field, label]) => ({
          field: 'config.' + field,
          label,
          component: 'Input',
          required: true,
          bottomHelpMessage: field === 'mysAppVersion'
            ? '用于请求头、WebView UA 和设备注册。'
            : '用于获取设备 FP 时的 packageVersion。',
          componentProps: { placeholder: '请输入版本号，如 1.2.3', allowClear: false }
        })),
        {
          field: 'config.priority',
          label: '插件优先级',
          component: 'InputNumber',
          required: true,
          componentProps: {
            placeholder: '请输入数字',
          },
        },
        {
          field: 'config.retrytime',
          label: '本体过码重试',
          bottomHelpMessage: '本体过码重试次数',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 0,
            placeholder: '请输入数字',
          },
        },
        {
          field: 'config.invalid',
          label: '失效QQ每行显示',
          bottomHelpMessage: '(签到福利|社区)自动签到失效QQ每行显示个数',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 1,
            placeholder: '请输入数字',
          },
        },
        {
          field: 'config.challenge',
          label: '星铁深渊',
          bottomHelpMessage: '是否开启星铁深渊、模拟宇宙、差分宇宙和货币战争查询',
          component: 'Switch',
        },
        {
          component: 'SOFT_GROUP_BEGIN',
          label: 'api设置'
        },
        {
          field: 'api.handleQueryVerification',
          label: '处理查询验证',
          bottomHelpMessage: '仅控制查询错误处理器。关闭时不由该处理器发起验证。',
          component: 'Switch',
        },
        {
          field: 'api.type',
          label: '使用的平台',
          bottomHelpMessage: '0：test_nine；1：ttocr.com；2：2captcha.com',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 0,
            max: 2,
            placeholder: '请输入类型',
          },
        },
        {
          field: 'api.api',
          label: '使用的api',
          bottomHelpMessage: 'test_nine、ttocr、2captcha必填',
          component: 'Input',
          componentProps: {
            placeholder: '例：https://api.example.com/recognize',
          },
        },
        {
          field: 'api.resapi',
          label: '使用的resapi',
          bottomHelpMessage: 'ttocr、2captcha必填',
          component: 'Input',
          componentProps: {
            placeholder: '例：https://api.example.com/results',
          },
        },
        {
          field: 'api.key',
          label: 'api、resapi需要的key',
          bottomHelpMessage: 'ttocr、2captcha必填',
          component: 'Input',
          componentProps: {
            placeholder: '例：appkey=***',
          },
        },
        {
          field: 'api.query',
          label: 'api需要的其他参数',
          bottomHelpMessage: '除“key、gt、challenge”以外的，ttocr、2captcha必填',
          component: 'Input',
          componentProps: {
            placeholder: '例: referer=***',
          },
        },
        {
          field: 'api.resquery',
          label: 'resapi需要的其他参数',
          bottomHelpMessage: '除“key”以外的，2captcha必填',
          component: 'Input',
          componentProps: {
            placeholder: '例: action=***',
          },
        },
        {
          component: 'SOFT_GROUP_BEGIN',
          label: 'DS Salt设置'
        },
        ...Object.entries(dsSaltLabels).map(([field, label]) => ({
          field: 'config.' + field,
          label,
          component: 'Input',
          required: true,
          bottomHelpMessage: '保存时会去除全部空白。去除后须为 32 个字符，区分大小写。',
          componentProps: { placeholder: '请输入 DS Salt', allowClear: false }
        })),
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '游戏签到设置'
        },
        {
          field: 'config.AutoSign',
          label: '自动签到',
          bottomHelpMessage: '是否开启米游社签到福利每日自动签到',
          component: 'Switch',
        },
        {
          field: 'config.signTime',
          label: '自动签到cron',
          bottomHelpMessage: '自动签到定时表达式，不会写可以百度"cron定时表达式"',
          component: 'Input',
          required: true,
          componentProps: {
            placeholder: '请输入定时表达式',
          },
        },
        {
          field: 'config.game',
          label: '签到游戏',
          bottomHelpMessage: '可签到游戏设置，原神: gs；星铁: sr；绝区零: zzz；崩三: bh3；崩二: bh2；未定: wd；星布谷地: pet',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          },
        },
        {
          field: 'config.retry',
          label: '签到重试次数',
          bottomHelpMessage: '签到失败后重试次数',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 0,
            placeholder: '请输入次数',
          },
        },
        {
          field: 'config.recall',
          label: '签到消息撤回',
          bottomHelpMessage: '签到消息撤回时间，单位秒',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 0,
            placeholder: '请输入时间',
          },
        },
        {
          field: 'config.Autodelck',
          label: '自动删除ck',
          bottomHelpMessage: '是否开启自动删除ck',
          component: 'Switch',
        },
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '米币签到设置'
        },
        {
          field: 'config.AutobbsSign',
          label: '米币自动签到',
          bottomHelpMessage: '是否开启每日米币自动签到',
          component: 'Switch',
        },
        {
          field: 'config.bbsSignTime',
          label: '米币签到cron',
          bottomHelpMessage: '米币自动签到定时表达式，不会写可以百度"cron定时表达式"',
          component: 'Input',
          required: true,
          componentProps: {
            placeholder: '请输入定时表达式',
          },
        },
        {
          field: 'config.bbsRetry',
          label: '米币签到重试',
          bottomHelpMessage: '米币签到失败后重试次数',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 0,
            placeholder: '请输入次数',
          },
        },
        {
          field: 'config.Autodelsk',
          label: '自动删除sk',
          bottomHelpMessage: '是否开启自动删除sk',
          component: 'Switch',
        },
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '体力查询·推送设置'
        },
        {
          field: 'config.Note',
          label: '体力查询',
          bottomHelpMessage: '是否开启体力查询',
          component: 'Switch',
        },
        {
          field: 'config.NoteTask',
          label: '体力推送',
          bottomHelpMessage: '是否开启体力推送',
          component: 'Switch',
        },
        {
          field: 'config.TaskTime',
          label: '体力推送cron',
          bottomHelpMessage: '体力推送定时表达式，不会写可以百度"cron定时表达式"',
          component: 'Input',
          required: true,
          componentProps: {
            placeholder: '请输入定时表达式',
          },
        },
        {
          field: 'config.sendCD',
          label: '体力推送CD',
          bottomHelpMessage: 'uid推送过一次后多久才能再次推送，单位小时',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 0,
            placeholder: '请输入CD',
          },
        },
        {
          field: 'config.TaskMsg',
          label: '体力推送文案',
          component: 'Input',
          componentProps: {
            placeholder: '请输入定时表达式',
          },
        },
        {
          field: 'config.gs_Resin',
          label: '原神默认阈值',
          bottomHelpMessage: '原神体力推送初始默认阈值，开启推送后变为每人单独配置',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 100,
            placeholder: '请输入阈值，最低100',
          },
        },
        {
          field: 'config.sr_Resin',
          label: '星铁默认阈值',
          bottomHelpMessage: '星铁开拓力推送初始默认阈值，开启推送后变为每人单独配置',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 150,
            placeholder: '请输入阈值，最低150',
          },
        },
        {
          field: 'config.zzz_Resin',
          label: '绝区零默认阈值',
          bottomHelpMessage: '绝区零电量推送初始默认阈值，开启推送后变为每人单独配置',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 120,
            placeholder: '请输入阈值，最低120',
          },
        },
        {
          field: 'config.forward',
          label: '体力合并转发',
          bottomHelpMessage: '体力查询时，单次发送的文字消息+图片大于几条时合并转发',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 2,
            placeholder: '请输入数字',
          },
        },
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '禁用/解禁UID设置'
        },
        {
          field: 'banuid.gs',
          label: '禁用/解禁原神UID',
          bottomHelpMessage: '禁用/解禁原神UID，依次添加或删除',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          },
        },
        {
          field: 'banuid.sr',
          label: '禁用/解禁星铁UID',
          bottomHelpMessage: '禁用/解禁星铁UID，依次添加或删除',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          },
        },
        {
          field: 'banuid.zzz',
          label: '禁用/解禁绝区零UID',
          bottomHelpMessage: '禁用/解禁绝区零UID，依次添加或删除',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          },
        },
        {
          field: 'banuid.bh3',
          label: '禁用/解禁崩三UID',
          bottomHelpMessage: '禁用/解禁崩三UID，依次添加或删除',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          },
        },
        {
          field: 'banuid.bh2',
          label: '禁用/解禁崩二UID',
          bottomHelpMessage: '禁用/解禁崩二UID，依次添加或删除',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          },
        },
        {
          field: 'banuid.wd',
          label: '禁用/解禁未定UID',
          bottomHelpMessage: '禁用/解禁未定UID，依次添加或删除',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          },
        },
        {
          field: 'banuid.pet',
          label: '禁用/解禁星布谷地UID',
          bottomHelpMessage: '禁用/解禁星布谷地UID，依次添加或删除',
          component: 'GTags',
          componentProps: { allowAdd: true, allowDel: true },
        },
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '签到权限设置'
        },
        {
          field: 'white.notifyMaster',
          label: '通知主人',
          bottomHelpMessage: '开启后，游戏和米币自动签到都会私聊通知主人。关闭不影响群推送和手动签到回复。',
          component: 'Switch',
        },
        {
          field: 'config.whiteGroup',
          label: '自动签到群和QQ白名单',
          bottomHelpMessage: '关闭时按对应的 QQ 白名单筛选，名单为空时不限制 QQ。游戏群黑名单和米币 QQ 黑名单仍生效。',
          component: 'Switch',
        },
        {
          field: 'white.bbsQQ',
          label: '米币签到白名单',
          bottomHelpMessage: '名单中的QQ同时拥有游戏签到和米币签到权限，不受游戏群黑名单及米币群白名单限制；米币签到黑名单优先级更高',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          }
        },
        {
          field: 'white.bbsQQBlack',
          label: '米币签到黑名单',
          bottomHelpMessage: '名单中的QQ失去米币签到权限，即使在米币签到白名单群或米币签到白名单中也不允许；不影响游戏签到权限',
          component: 'GTags',
          componentProps: {
            allowAdd: true,
            allowDel: true,
          }
        },
        {
          field: 'white.gameGroup',
          label: '游戏签到黑名单群',
          bottomHelpMessage: '这些群的成员默认失去游戏签到权限；如果同时属于任意一个非黑名单群，仍保留游戏签到权限',
          component: 'Select',
          componentProps: {
            allowAdd: true,
            allowDel: true,
            mode: 'multiple',
            options: groupList
          }
        },
        {
          field: 'white.bbsGroup',
          label: '米币签到白名单群',
          bottomHelpMessage: '这些群的成员拥有米币签到权限，并自动拥有游戏签到权限（仍遵守游戏签到黑名单）',
          component: 'Select',
          componentProps: {
            allowAdd: true,
            allowDel: true,
            mode: 'multiple',
            options: groupList
          }
        },
        {
          field: 'white.signPush',
          label: '游戏自动签到推送',
          bottomHelpMessage: '游戏福利自动签到消息推送至群',
          component: 'Select',
          componentProps: {
            allowAdd: true,
            allowDel: true,
            mode: 'multiple',
            options: groupList
          }
        },
        {
          field: 'white.bbsPush',
          label: '米币自动签到推送',
          bottomHelpMessage: '米币自动签到消息推送至群',
          component: 'Select',
          componentProps: {
            allowAdd: true,
            allowDel: true,
            mode: 'multiple',
            options: groupList
          }
        }
      ],
      // 获取配置数据方法（用于前端填充显示数据）
      getConfigData() {
        return {
          api: Cfg.getConfig('api'),
          white: Cfg.getConfig('white'),
          config: Cfg.getConfig('config'),
          banuid: Cfg.getConfig('banuid')
        }
      },
      // 设置配置的方法（前端点确定后调用的方法）
      setConfigData(data, { Result }) {
        const files = new Map()
        const dirty = new Set()
        try {
          const apiFields = Cfg.getdef('api')
          for (const [key, value] of Object.entries(data)) {
            const [file, field] = key.split('.')
            if (!field || !['config', 'api', 'white', 'banuid'].includes(file)) continue
            if (file === 'api' && !Object.hasOwn(apiFields, field)) continue
            if (!files.has(file)) files.set(file, Cfg.getConfig(file))
            const config = files.get(file)
            if (_.isEqual(config[field], value)) continue
            config[field] = value
            dirty.add(file)
          }
          // 面板可以只提交变动项。校验合并结果后再写入文件。
          const config = files.get('config') ?? Cfg.getConfig('config')
          for (const [field, label] of Object.entries(requiredLabels)) {
            const value = String(config[field] ?? '').replace(/\s+/gu, '')
            if (!value) return Result.error(label + '为必填项，不能为空')
            if (Object.hasOwn(dsSaltLabels, field) && [...value].length !== 32) {
              return Result.error(label + '的 DS Salt 去除空白后须为 32 个字符，当前为 ' + [...value].length + ' 个')
            }
            if (value !== config[field]) {
              config[field] = value
              files.set('config', config)
              dirty.add('config')
            }
          }
          for (const file of dirty) Cfg.setConfig(file, files.get(file))
        } catch {
          return Result.error('保存失败，请检查配置文件格式和读写权限')
        }
        return Result.ok({}, '保存成功~')
      },
    },
  }
}
