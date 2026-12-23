// 只接受当前游戏支持的国服 UID。
export function isDomesticUid(uid, game = 'gs') {
  const id = clean(uid)
  if (!/^\d+$/.test(id)) return false
  if (game === 'wd') return !/^(?:10|20)\d{7}$/.test(id)
  if (game === 'zzz') return !/^(?:10|13|15|17)\d{8}$/.test(id)
  if (['gs', 'sr', 'pet'].includes(game)) return !/^(?:[6-9]|18)\d{8}$/.test(id)
  return true
}

export function cnServer(uid, game) {
  if (game === 'bbs' || game === 'all') return 'cn_gf01'
  if (uid && !isDomesticUid(uid, game)) return ''
  if (game === 'wd') {
    return ({ 11: 'cn_prod_bb01', 21: 'cn_prod_mix01' })[String(uid).slice(0, -7)] || 'cn_prod_gf01'
  }
  if (/^5\d{8}$/.test(String(uid)) && (game === 'gs' || game === 'sr')) {
    return game === 'sr' ? 'prod_qd_cn' : 'cn_qd01'
  }
  return ['zzz', 'sr', 'pet'].includes(game) ? 'prod_gf_cn' : 'cn_gf01'
}

export function isDomesticContext(server, biz) {
  const region = clean(server).toLowerCase()
  const key = clean(biz).toLowerCase()
  if (key && !/(?:^|_)cn$/.test(key)) return false
  if (!region || /^cn_|_cn$/.test(region)) return true
  return (!key || /^(?:bh2|bh3)_cn$/.test(key)) && /^(?:android|ios|pc|bilibili)\d+$/.test(region)
}

function clean(value) {
  return String(value ?? '').trim()
}

const games = new Map([
  ['hk4e_cn', 'gs'], ['hkrpg_cn', 'sr'], ['nap_cn', 'zzz'], ['nxx_cn', 'wd'],
  ['hyg_cn', 'pet'], ['bh3_cn', 'bh3'], ['bh2_cn', 'bh2']
])

export function getGameFromBiz(value) {
  return games.get(clean(value).toLowerCase()) || ''
}

// 以角色的业务和区服代码为准，拒绝服别冲突。
export function resolveServerType(records = []) {
  const sources = new Set()
  const unsupported = { type: '', status: 'conflict', source: '', reason: '仅支持国服，已跳过区服不符的记录' }
  for (const role of (Array.isArray(records) ? records : [records]).filter(Boolean)) {
    const biz = clean(role.game_biz)
    const region = clean(role.region)
    if (role.type != null && role.type !== 'mys') return unsupported
    const game = getGameFromBiz(biz)
    if (!isDomesticContext(region, biz) || (game && role.uid && !isDomesticUid(role.uid, game))) return unsupported
    if (biz) sources.add('game_biz')
    if (region) sources.add('region')
  }
  if (sources.size) return { type: 'mys', status: 'resolved', source: [...sources].join('+'), reason: '' }
  return { type: '', status: 'unknown', source: '', reason: '缺少可识别的国服信息' }
}

// 小遥同步的角色记录和待查角色的账号记录都使用相同的顶层字段。
export function skAccountId(record, qq) {
  if (record?.type !== 'mys' || !record.stoken || !record.stuid || !record.userId) return ''
  if (String(record.userId) !== String(qq) || !/^\d+$/.test(String(record.stuid))) return ''
  return resolveServerType(record).type === 'mys' ? String(record.stuid) : ''
}
