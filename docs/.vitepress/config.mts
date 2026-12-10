import { defineConfig } from 'vitepress'
import { cpSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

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
  markdown: { math: true },
  buildEnd: (site) => copyAssets(site.srcDir, site.outDir),
  themeConfig: {
    // 上のメニュー：トピック間の移動
    nav: [
      { text: 'PIC', link: '/pic/', activeMatch: '/pic/' },
      { text: 'Gyrokinetic', link: '/gyrokinetic/', activeMatch: '/gyrokinetic/' },
      { text: 'Differential Geometry', link: '/differential-geometry/', activeMatch: '/differential-geometry/' },
    ],
    // 左のサイドバー：開いているフォルダごとに切り替わる
    // 新しいページを足したら、ここに { text: 'タイトル', link: '/pic/ファイル名' } を追加する
    sidebar: {
      '/pic/': [
        {
          text: 'PIC',
          items: [{ text: '概要', link: '/pic/' }],
        },
      ],
      '/gyrokinetic/': [
        {
          text: 'Gyrokinetic',
          items: [{ text: '概要', link: '/gyrokinetic/' }],
        },
      ],
      '/differential-geometry/': [
        {
          text: 'Differential Geometry',
          items: [{ text: '概要', link: '/differential-geometry/' }],
        },
      ],
    },
    socialLinks: [{ icon: 'github', link: 'https://github.com/HOkabayashi/documents' }],
    editLink: {
      pattern: 'https://github.com/HOkabayashi/documents/edit/main/docs/:path',
      text: 'このページを GitHub で編集',
    },
    search: { provider: 'local' },
    outline: { label: 'このページの内容', level: [2, 3] },
    docFooter: { prev: '前のページ', next: '次のページ' },
    lastUpdated: { text: '最終更新' },
  },
})
