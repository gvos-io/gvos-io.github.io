// gvos 文档配图渲染管线
// 用法：node render.mjs [图名 ...]   不带参数 = 全量渲染
// 产物：SVG 提交进各仓库；PNG 仅本地目检用（out/png/，已 gitignore）
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(here, '..')            // gvos-io.github.io
const CORE = resolve(ROOT, '..', 'gvos-core')
const CONSOLE = resolve(ROOT, '..', 'gvos-console')

// mmdc 的 .cmd shim 在本环境 execFileSync 会 EINVAL，直接跑其 JS 入口
const mmdcJs = join(here, 'node_modules', '@mermaid-js', 'mermaid-cli', 'src', 'cli.js')
const mmdc = ['node', mmdcJs]

const outSvg = join(here, 'out', 'svg')
const outPng = join(here, 'out', 'png')
mkdirSync(outSvg, { recursive: true })
mkdirSync(outPng, { recursive: true })

// 分发表：源图 → 各引用仓库的目标路径（去掉语言段后的图名）
const DIST = {
  'architecture-overview': [
    join(ROOT, 'docs', 'public', 'images'),
    join(CORE, 'docs', 'images'),
  ],
  'state-replication': [join(ROOT, 'docs', 'public', 'images')],
  'call-setup-tier-a': [
    join(ROOT, 'docs', 'public', 'images'),
    join(CORE, 'docs', 'images'),
  ],
  'event-bus-topology': [
    join(ROOT, 'docs', 'public', 'images'),
    join(CORE, 'docs', 'images'),
  ],
  'product-family': [join(ROOT, 'docs', 'public', 'images')],
  'deployment-forms': [join(ROOT, 'docs', 'public', 'images')],
  'benchmarks-hotpath': [join(ROOT, 'docs', 'public', 'images')],
  'console-boundary': [
    join(ROOT, 'docs', 'public', 'images'),
    join(CONSOLE, 'docs', 'images'),
  ],
  'console-tech-arch': [join(CONSOLE, 'docs', 'images')],
  'console-seq-login': [join(CONSOLE, 'docs', 'images')],
  'console-seq-bff-read': [join(CONSOLE, 'docs', 'images')],
  'console-seq-topup': [join(CONSOLE, 'docs', 'images')],
  'console-seq-account-create': [join(CONSOLE, 'docs', 'images')],
  'console-seq-cdr': [join(CONSOLE, 'docs', 'images')],
  'console-seq-recording': [join(CONSOLE, 'docs', 'images')],
  'console-seq-ipallow': [join(CONSOLE, 'docs', 'images')],
  'console-seq-gateway': [join(CONSOLE, 'docs', 'images')],
  'console-seq-portal': [join(CONSOLE, 'docs', 'images')],
  'console-seq-export': [join(CONSOLE, 'docs', 'images')],
  'console-seq-apikey': [join(CONSOLE, 'docs', 'images')],
  'console-seq-deploy': [join(CONSOLE, 'docs', 'images')],
}

// 文档站引用规则：zh 页引 <name>.svg，en 页引 <name>-en.svg；
// 其余仓库（core/console）只嵌中文图，统一命名 <name>.svg
function distName(diagram, lang, dir) {
  const site = dir.startsWith(ROOT)
  if (site && lang === 'en') return `${diagram}-en.svg`
  return `${diagram}.svg`
}

const langs = readdirSync(join(here, 'src')).filter(d => d === 'zh' || d === 'en')
const only = process.argv.slice(2)
let ok = 0, fail = 0

for (const lang of langs) {
  const files = readdirSync(join(here, 'src', lang)).filter(f => f.endsWith('.mmd'))
  for (const f of files) {
    const diagram = f.replace(/\.mmd$/, '')
    if (only.length && !only.includes(diagram)) continue
    const src = join(here, 'src', lang, f)
    process.stdout.write(`  ${lang}/${diagram} ... `)
    try {
      execFileSync(mmdc[0], [
        ...mmdc.slice(1),
        '-i', src,
        '-o', join(outSvg, `${diagram}${lang === 'en' ? '-en' : ''}.svg`),
        '-t', 'neutral',
        '-c', join(here, 'theme.json'),
        '-p', join(here, 'puppeteer-config.json'),
        '-b', 'white',
        '--scale', '2',
      ], { stdio: 'pipe' })
      // PNG 快照（目检用）
      execFileSync(mmdc[0], [
        ...mmdc.slice(1),
        '-i', src,
        '-o', join(outPng, `${diagram}${lang === 'en' ? '-en' : ''}.png`),
        '-t', 'neutral',
        '-c', join(here, 'theme.json'),
        '-p', join(here, 'puppeteer-config.json'),
        '-b', 'white',
      ], { stdio: 'pipe' })
      // 分发
      for (const dir of DIST[diagram] || []) {
        if (!existsSync(dirname(dir))) continue // 目标仓库不在此机器上则跳过
        mkdirSync(dir, { recursive: true })
        const dest = join(dir, distName(diagram, lang, dir))
        copyFileSync(join(outSvg, `${diagram}${lang === 'en' ? '-en' : ''}.svg`), dest)
        // 目标仓库不需要 -en 副本：clean 掉站点外的旧英文文件
        if (!dir.startsWith(ROOT) && lang === 'en') {
          const stale = join(dir, `${diagram}.svg`)
          if (stale !== dest && existsSync(stale)) {
            // 无操作：core/console 只引中文 <name>.svg，由下面 zh 循环写入
          }
        }
      }
      ok++
      process.stdout.write('ok\n')
    } catch (e) {
      fail++
      process.stdout.write('FAILED\n')
      console.error(String(e.stderr || e.message).slice(0, 2000))
    }
  }
}

console.log(`\n${ok} rendered, ${fail} failed`)
process.exit(fail ? 1 : 0)
