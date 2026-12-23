import fs from 'node:fs'
import Cfg from './model/Cfg.js'
import { fileURLToPath } from 'url'
import { dirname, join } from 'node:path'

logger.info('*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*')
logger.info('genshin 加载中')
logger.info('仓库地址 https://github.com/kissnavel/genshin')

if (!fs.existsSync(Cfg.file))
  fs.mkdirSync(Cfg.file)

if (!fs.existsSync(Cfg.dir))
  fs.mkdirSync(Cfg.dir)

let file = fs.readdirSync(`${Cfg.defile}`).filter(file => file.endsWith('.yaml'))
for (let item of [...file])
  if (!fs.existsSync(`${Cfg.file}/${item}`))
    fs.copyFileSync(`${Cfg.defile}/${item}`, `${Cfg.file}/${item}`)

fs.cpSync(`${Cfg.defile}/mys.json`, `${Cfg.file}/mys.json`, { overwrite: true })
try {
  // 仅同步内置模板，已有的用户配置原样保留。
  for (const type of ['equip', 'command', 'lable']) {
    const data = Cfg.getConfig(type)
    const defaults = Cfg.getdef(type)
    if (Object.keys(defaults).some(key => !(key in data) || data[key] !== defaults[key])) {
      Cfg.setConfig(type, defaults)
    }
  }
  logger.info('[genshin]配置文件更新完成')
} catch (error) {
  logger.error(error)
}

/** genshin-plugin目录 */
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const genshinPluginDir = join(__dirname, '..', 'genshin-plugin')

if (!fs.existsSync(genshinPluginDir)) {
  fs.mkdirSync(genshinPluginDir, { recursive: true })
  logger.info(`genshin-plugin目录创建成功: ${genshinPluginDir}`)
  const guobaSupportContent = "export { supportGuoba } from '../genshin/guoba.support.js'"
  fs.writeFileSync(join(genshinPluginDir, 'guoba.support.js'), guobaSupportContent)
  logger.info('guoba.support.js 文件已创建')
  const indexJsContent = 'export { }'
  fs.writeFileSync(join(genshinPluginDir, 'index.js'), indexJsContent)
  logger.info('index.js 文件已创建')
}

logger.info('*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*')

const files = fs.readdirSync('./plugins/genshin/apps').filter(file => file.endsWith('.js'))

let ret = []

files.forEach((file) => {
  ret.push(import(`./apps/${file}`))
})

ret = await Promise.allSettled(ret)

let apps = {}
for (let i in files) {
  let name = files[i].replace('.js', '')

  if (ret[i].status != 'fulfilled') {
    logger.error(`载入插件错误：${logger.red(name)}`)
    logger.error(ret[i].reason)
    continue
  }
  apps[name] = ret[i].value[Object.keys(ret[i].value)[0]]
}

export { apps }
