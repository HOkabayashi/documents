// docs/ 以下の *.tex を pandoc で Markdown（*.tex.md）に変換する。
// 生成された *.tex.md は .gitignore 済みで、URL では .tex.md → .md に書き換わる（config.mts の rewrites）。
// 先頭が _ のファイル（\input で読み込む部品など）は単独のページにしない。
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const docs = join(root, 'docs')

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || name === 'node_modules') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) yield* walk(p)
    else if (name.endsWith('.tex') && !name.startsWith('_')) yield p
  }
}

for (const tex of walk(docs)) {
  const out = tex.replace(/\.tex$/, '.tex.md')
  execFileSync('pandoc', [
    basename(tex), '-f', 'latex', '-t', 'commonmark_x-raw_html',
    '-s', '--template', join(root, 'scripts/tex.md'),
    '--lua-filter', join(root, 'scripts/tex.lua'),
    '--shift-heading-level-by=1', '--wrap=none',
    '-M', `texsource=${tex.slice(docs.length + 1)}`,
    '-o', out,
  ], { cwd: dirname(tex), stdio: 'inherit' })
  console.log(`tex2md: ${tex.slice(root.length + 1)} → ${out.slice(root.length + 1)}`)
}
