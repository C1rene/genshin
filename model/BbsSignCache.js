import fs from 'fs'
import path from 'path'
import moment from 'moment'

const cacheDir = path.resolve('./data/sign')
const cacheFile = path.join(cacheDir, 'bbs-sign-status.json')

function today() {
    return moment().format('YYYY-MM-DD')
}

function normalize(value) {
    return String(value ?? '').trim()
}

function normalizeLikes(value) {
    let num = Number(value)
    if (!Number.isFinite(num) || num < 0) return 0
    return Math.min(15, Math.floor(num))
}

function normalizeForums(forums) {
    const result = {}
    if (!forums || typeof forums !== 'object' || Array.isArray(forums)) return result
    for (const [key, value] of Object.entries(forums)) {
        const forumKey = normalize(key)
        if (!forumKey || !value || typeof value !== 'object' || Array.isArray(value)) continue
        const info = { likes: normalizeLikes(value.likes) }
        if (typeof value.signed === 'boolean') info.signed = value.signed
        result[forumKey] = info
    }
    return result
}

function readAll() {
    try {
        if (!fs.existsSync(cacheFile)) return {}
        let data = JSON.parse(fs.readFileSync(cacheFile, 'utf8'))
        return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
    } catch (error) {
        logger.error(`[米币签到缓存]读取失败：${error}`)
        return {}
    }
}

function writeAll(data) {
    try {
        fs.mkdirSync(cacheDir, { recursive: true })
        fs.writeFileSync(cacheFile, JSON.stringify(data, null, 2), 'utf8')
        return true
    } catch (error) {
        logger.error(`[米币签到缓存]写入失败：${error}`)
        return false
    }
}

function getRecord(qq, mysUid) {
    qq = normalize(qq)
    mysUid = normalize(mysUid)
    if (!qq || !mysUid) return null

    let data = readAll()
    let record = data?.[qq]?.[mysUid]
    if (!record || record.date !== today()) return null

    return {
        date: record.date,
        ...(typeof record.coinSigned === 'boolean' ? { coinSigned: record.coinSigned } : {}),
        forums: normalizeForums(record.forums)
    }
}

function updateRecord(qq, mysUid, patch = {}) {
    qq = normalize(qq)
    mysUid = normalize(mysUid)
    if (!qq || !mysUid) return null

    let data = readAll()
    let old = data?.[qq]?.[mysUid]
    if (!old || old.date !== today()) old = { date: today(), forums: {} }

    let next = {
        date: today(),
        ...(typeof old.coinSigned === 'boolean' ? { coinSigned: old.coinSigned } : {}),
        forums: normalizeForums(old.forums)
    }

    if (typeof patch.coinSigned === 'boolean')
        next.coinSigned = patch.coinSigned

    if (patch.forums && typeof patch.forums === 'object' && !Array.isArray(patch.forums)) {
        for (const [key, forumPatch] of Object.entries(patch.forums)) {
            const forumKey = normalize(key)
            if (!forumKey || !forumPatch || typeof forumPatch !== 'object' || Array.isArray(forumPatch)) continue
            const merged = { likes: 0, ...next.forums[forumKey] }
            if (typeof forumPatch.signed === 'boolean') merged.signed = forumPatch.signed
            if (forumPatch.likes !== undefined) merged.likes = normalizeLikes(forumPatch.likes)
            next.forums[forumKey] = merged
        }
    }

    if (!data[qq] || typeof data[qq] !== 'object' || Array.isArray(data[qq]))
        data[qq] = {}

    // 每次只覆写当前QQ下当前米游社UID的当日记录，不累计历史日期。
    data[qq][mysUid] = next
    writeAll(data)
    return next
}

function getCoinStatus(qq, mysUid) {
    let record = getRecord(qq, mysUid)
    if (!record) return null
    if (record.coinSigned === true) return true
    if (record.coinSigned === false) return false

    if (Object.values(record.forums).some(item => item.signed === true))
        return true

    return null
}

function setCoinStatus(qq, mysUid, status) {
    return updateRecord(qq, mysUid, { coinSigned: !!status })
}

function getForumInfo(qq, mysUid, forumId) {
    let record = getRecord(qq, mysUid)
    if (!record) return null
    const key = normalize(forumId)
    return Object.hasOwn(record.forums, key) ? record.forums[key] : null
}

function getForumStatus(qq, mysUid, forumId) {
    let info = getForumInfo(qq, mysUid, forumId)
    return typeof info?.signed === 'boolean' ? info.signed : null
}

function setForumStatus(qq, mysUid, forumId, status) {
    let forumKey = normalize(forumId)
    if (!forumKey) return null

    let patch = {
        forums: {
            [forumKey]: { signed: !!status }
        }
    }

    // 任意社区确认已签到，即可确认当天米币签到已经完成。
    if (status === true) patch.coinSigned = true
    return updateRecord(qq, mysUid, patch)
}

function getForumLikes(qq, mysUid, forumId) {
    let info = getForumInfo(qq, mysUid, forumId)
    return normalizeLikes(info?.likes)
}

function setForumLikes(qq, mysUid, forumId, likes) {
    let forumKey = normalize(forumId)
    if (!forumKey) return null
    return updateRecord(qq, mysUid, {
        forums: {
            [forumKey]: { likes: normalizeLikes(likes) }
        }
    })
}

function addForumLike(qq, mysUid, forumId, count = 1) {
    let current = getForumLikes(qq, mysUid, forumId)
    let next = normalizeLikes(current + Number(count || 0))
    setForumLikes(qq, mysUid, forumId, next)
    return next
}

function isForumComplete(qq, mysUid, forumId) {
    return getForumStatus(qq, mysUid, forumId) === true &&
        getForumLikes(qq, mysUid, forumId) >= 15
}

function isAllForumsComplete(qq, mysUid, forumData = []) {
    if (!Array.isArray(forumData) || forumData.length === 0) return false
    return forumData.every(forum => {
        let forumId = forum?.signId ?? forum?.id
        return isForumComplete(qq, mysUid, forumId)
    })
}

export default {
    file: cacheFile,
    getRecord,
    updateRecord,
    getCoinStatus,
    setCoinStatus,
    getForumInfo,
    getForumStatus,
    setForumStatus,
    getForumLikes,
    setForumLikes,
    addForumLike,
    isForumComplete,
    isAllForumsComplete
}
