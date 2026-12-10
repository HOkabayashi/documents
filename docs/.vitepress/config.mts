import { defineConfig, type DefaultTheme } from 'vitepress'
import footnote from 'markdown-it-footnote'
import { cpSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const docs = resolve(import.meta.dirname, '..')

// トピック：docs/ のフォルダ名と、メニューに出す名前
// 新しいトピックを足すときは、ここに 1 行追加して docs/<フォルダ>/index.md を作る
const topics = [
  { dir: 'pic', text: 'PIC' },
  { dir: 'gyrokinetic', text: 'Gyrokinetic' },
  { dir: 'differential-geometry', text: 'Differential Geometry' },
]

// ページのタイトル：frontmatter の title、なければ最初の「# 見出し」
function titleOf(file: string) {
  const src = readFileSync(file, 'utf8')
  return (
    src.match(/^title:\s*"?(.+?)"?\s*$/m)?.[1] ??
    src.match(/^#\s+(.+)$/m)?.[1] ??
    file
  )
}

// サイドバーはフォルダの中身から自動で作る（index.md が先頭、あとはファイル名順）
// 並び順を決めたいときはファイル名の先頭に 01-, 02- … を付ける
function sidebarOf(dir: string, text: string): DefaultTheme.SidebarItem[] {
  const full = join(docs, dir)
  const files = existsSync(full)
    ? readdirSync(full).filter((f) => f.endsWith('.md') && f !== 'index.md').sort()
    : []
  return [
    {
      text,
      items: [
        { text: '概要', link: `/${dir}/` },
        ...files.map((f) => ({
          text: titleOf(join(full, f)),
          link: `/${dir}/${f.replace(/(\.tex)?\.md$/, '')}`,
        })),
      ],
    },
  ]
}

// docs/<トピック>/ に置いた PDF や画像を、同じ場所のままサイトにコピーする
const ASSET = /\.(pdf|png|jpe?g|gif|svg|webp|mp4|zip|txt|py|jl|m)$/i
function copyAssets(srcDir: string, outDir: string, dir = srcDir) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || name === 'public') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) copyAssets(srcDir, outDir, p)
    else if (ASSET.test(name)) cpSync(p, join(outDir, relative(srcDir, p)))
  }
}

// 公開先は https://hokabayashi.github.io/documents/ なので base は '/documents/'
export default defineConfig({
  base: '/documents/',
  lang: 'ja',
  title: 'Documents',
  description: 'Learning materials on plasma physics and mathematics',
  cleanUrls: true,
  lastUpdated: true,
  // LaTeX から作ったページ（foo.tex.md）は /foo で開けるようにする
  rewrites: (id) => id.replace(/\.tex\.md$/, '.md'),
  // $...$ と $$...$$ の数式（LaTeX ページの式番号は scripts/tex.lua が振る）
  // 脚注（LaTeX の \footnote）は markdown-it-footnote で表示する
  markdown: { math: true, config: (md) => { md.use(footnote) } },
  buildEnd: (site) => copyAssets(site.srcDir, site.outDir),
  themeConfig: {
    nav: topics.map((t) => ({ text: t.text, link: `/${t.dir}/`, activeMatch: `/${t.dir}/` })),
    sidebar: Object.fromEntries(topics.map((t) => [`/${t.dir}/`, sidebarOf(t.dir, t.text)])),
    socialLinks: [{ icon: 'github', link: 'https://github.com/HOkabayashi/documents' }],
    search: { provider: 'local' },
    outline: { label: 'このページの内容', level: [2, 3] },
    docFooter: { prev: '前のページ', next: '次のページ' },
    lastUpdated: { text: '最終更新' },
  },
})
