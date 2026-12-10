// docs/ 以下の *.tex を pandoc で Markdown に変換し、\section ごとに 1 ページにする。
//   docs/pic/pic_ja.tex → docs/pic/pic_ja.tex.d/index.md（表紙と目次）, 1.md, 2.md, …, references.md
//                         docs/pic/pic_ja.tex.d/_sidebar.json（サイドバー。config.mts が読む）
// URL では pic_ja.tex.d → pic_ja に書き換わる（config.mts の rewrites）：/pic/pic_ja/2
// 生成物は .gitignore 済み。先頭が _ の .tex ファイル（\input で読み込む部品など）はページにしない。
// 番号付きの節が後に続く \section*{…}（例：「数学ノート」）は、それ以降の節をまとめるサイドバーの見出しになる。
// 式・定義の番号は文書全体で振るので、別のページの式を参照しても PDF と同じ番号になる。
//
// pandoc に渡す前に、LaTeX のソースを少しだけ整える（元の .tex ファイルは変更しない）：
//   * \if0 … \fi で外してある部分を除く
//   * \title がなければ titlepage の一番大きい文字（\Huge など）をタイトルにする
//   * 番号付きの数式（equation, align, gather, multline）の各行に \label を補い、PDF と同じ番号を振れるようにする
//   * \cite{...} を [1] のような番号にし、thebibliography を「参考文献」の節にする
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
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

// % から行末までのコメントを除く（\% は残す）
const stripComments = (s) => s.replace(/(^|[^\\])%.*$/gm, '$1')

// 中括弧で囲まれた引数を読む：s[i] が '{' のとき、対応する '}' までの中身と次の位置を返す
function group(s, i) {
  let d = 0
  for (let j = i; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue }
    if (s[j] === '{') d++
    else if (s[j] === '}' && --d === 0) return [s.slice(i + 1, j), j + 1]
  }
  return [s.slice(i + 1), s.length]
}

function titleFromTitlepage(src) {
  const tp = src.match(/\\begin\{titlepage\}([\s\S]*?)\\end\{titlepage\}/)
  if (!tp) return null
  for (const size of ['Huge', 'huge', 'LARGE', 'Large']) {
    const m = tp[1].match(new RegExp(`\\{\\\\${size}\\s+([^{}]*?)\\s*(\\\\par)?\\s*\\}`))
    if (m) return m[1].trim()
  }
  return null
}

// 数式の本体を、一番外側の \\ で行に分ける
function rows(body) {
  const out = []
  let depth = 0, start = 0
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (c === '\\') {
      if (body.startsWith('\\begin{', i)) depth++
      else if (body.startsWith('\\end{', i)) depth--
      else if (body[i + 1] === '\\' && depth === 0) {
        out.push(body.slice(start, i)); start = i + 2; i++; continue
      }
      i++
    } else if (c === '{') depth++
    else if (c === '}') depth--
  }
  out.push(body.slice(start))
  return out
}

let auto = 0
function labelEquations(src) {
  return src.replace(
    /\\begin\{(equation|align|gather|multline|flalign)\}([\s\S]*?)\\end\{\1\}/g,
    (all, env, body) => {
      const need = (r) => r.trim() !== '' && !/\\(label|nonumber|notag|tag)\b/.test(r)
      if (env === 'equation' || env === 'multline') {
        return need(body) ? `\\begin{${env}}${body} \\label{auto:${++auto}}\\end{${env}}` : all
      }
      const rs = rows(body).map((r, k, a) =>
        need(r) && !(k === a.length - 1 && r.trim() === '') ? `${r} \\label{auto:${++auto}}` : r,
      )
      return `\\begin{${env}}${rs.join('\\\\')}\\end{${env}}`
    },
  )
}

function citations(src) {
  const keys = []
  const bib = src.match(/\\begin\{thebibliography\}(?:\{[^}]*\})?([\s\S]*?)\\end\{thebibliography\}/)
  let list = ''
  if (bib) {
    const items = bib[1].split(/\\bibitem(?:\[[^\]]*\])?/).slice(1)
    list = items.map((it) => {
      const [key, end] = group(it, it.indexOf('{'))
      keys.push(key.trim())
      return `[${keys.length}] ${it.slice(end).replace(/\\thispagestyle\{[^}]*\}/g, '').trim()}`
    }).join('\n\n')
    src = src.replace(bib[0], `\\section*{参考文献}\n\n${list}\n`)
  }
  return src.replace(/\\cite(?:\[[^\]]*\])?\{([^}]*)\}/g, (_, ks) =>
    '[' + ks.split(',').map((k) => {
      const n = keys.indexOf(k.trim()) + 1
      return n > 0 ? String(n) : k.trim()
    }).join(', ') + ']',
  )
}

// \if0 … \fi と \iffalse … \fi（PDF に出さない部分）を除く。中の \if… \fi の入れ子も数える
function dropIfFalse(src) {
  const start = /\\if(?:0|false)\b/g
  let m
  while ((m = start.exec(src))) {
    const re = /\\(if[a-zA-Z@]*|fi)\b/g
    re.lastIndex = m.index + m[0].length
    let depth = 1, t
    while (depth > 0 && (t = re.exec(src))) depth += t[1] === 'fi' ? -1 : 1
    const end = t ? t.index + t[0].length : src.length
    src = src.slice(0, m.index) + src.slice(end)
    start.lastIndex = m.index
  }
  return src
}

function prepare(src) {
  src = stripComments(src)
  src = dropIfFalse(src)
  let title = null
  if (!/\\title\s*\{/.test(src)) title = titleFromTitlepage(src)
  src = src.replace(/\\begin\{titlepage\}[\s\S]*?\\end\{titlepage\}/, '')
  src = labelEquations(src)
  src = citations(src)
  return { src, title }
}

// pandoc の AST（JSON）の inline の並びを文字列にする
function text(x) {
  if (Array.isArray(x)) return x.map(text).join('')
  if (!x || typeof x !== 'object') return ''
  switch (x.t) {
    case 'Str': return x.c
    case 'Space': case 'SoftBreak': case 'LineBreak': return ' '
    case 'Math': return `$${x.c[1]}$`
    case 'Code': return x.c[1]
    case 'Note': return ''
    default: return text(x.c)
  }
}

const pandoc = (args, input, cwd) =>
  execFileSync('pandoc', args, { cwd, input, maxBuffer: 64 << 20 }).toString()

const frontmatter = (title) => `---\ntitle: ${JSON.stringify(title)}\n---\n\n`

for (const tex of walk(docs)) {
  const rel = tex.slice(docs.length + 1)                // 例：pic/pic_ja.tex
  const url = '/' + rel.replace(/\.tex$/, '')           // 例：/pic/pic_ja
  const out = tex.replace(/\.tex$/, '.tex.d')
  const note = `<!-- このページは docs/${rel} から自動生成されます。編集は .tex ファイルの方へ -->\n\n`
  const { src, title: fallback } = prepare(readFileSync(tex, 'utf8'))

  // 1. LaTeX → AST。式番号などは文書全体で振る
  const ast = JSON.parse(pandoc(
    ['-f', 'latex', '-t', 'json', '--lua-filter', join(root, 'scripts/tex.lua')], src, dirname(tex)))
  const title = (ast.meta.title && text(ast.meta.title)) || fallback || basename(tex, '.tex')

  // 2. 一番上の見出し（\section）で分ける
  const headers = ast.blocks.filter((b) => b.t === 'Header').map((b) => b.c[0])
  const top = headers.length ? Math.min(...headers) : 1
  const intro = []
  const sections = []
  for (const b of ast.blocks) {
    if (b.t === 'Header' && b.c[0] === top) sections.push({ header: b, blocks: [] })
    else (sections.at(-1)?.blocks ?? intro).push(b)
  }

  // 3. 1 節ずつ Markdown のページにする（節の見出しが # になる）
  const md = (blocks) => pandoc(
    ['-f', 'json', '-t', 'commonmark_x-raw_html', '--wrap=none', `--shift-heading-level-by=${1 - top}`],
    JSON.stringify({ ...ast, meta: {}, blocks }))
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out)
  const sidebar = []
  let group = sidebar
  let extra = 0
  const isUnnumbered = (s) => s?.header.c[1][1].includes('unnumbered')
  sections.forEach((s, k) => {
    const heading = text(s.header.c[2])
    const unnumbered = isUnnumbered(s)
    const slug = !unnumbered ? heading.split(' ')[0] : heading === '参考文献' ? 'references' : `part-${++extra}`
    const link = `${url}/${slug}`
    if (s.blocks.length || !unnumbered) {
      writeFileSync(join(out, `${slug}.md`), frontmatter(heading) + note + md([s.header, ...s.blocks]))
    }
    if (unnumbered && sections[k + 1] && !isUnnumbered(sections[k + 1])) {
      // 例：\section*{数学ノート} の後に番号付きの節が続く → それらをまとめるサイドバーの見出し
      const g = { text: heading, collapsed: false, items: [] }
      if (s.blocks.length) g.link = link
      sidebar.push(g)
      group = g.items
      return
    }
    if (unnumbered) group = sidebar               // 参考文献などはグループの外に置く
    group.push({ text: heading, link })
  })

  // 4. 表紙：タイトル、最初の \section より前の文章、目次
  const toc = (items, indent = '') => items.map((i) => i.items
    ? `${indent}- ${i.link ? `[**${i.text}**](${i.link})` : `**${i.text}**`}\n${toc(i.items, indent + '  ')}`
    : `${indent}- [${i.text}](${i.link})`).join('\n')
  writeFileSync(join(out, 'index.md'),
    frontmatter(title) + note + `# ${title}\n\n` + (intro.length ? md(intro) + '\n' : '') +
    `## 目次\n\n${toc(sidebar)}\n`)
  writeFileSync(join(out, '_sidebar.json'),
    JSON.stringify({ text: title, link: `${url}/`, collapsed: false, items: sidebar }, null, 2) + '\n')
  console.log(`tex2md: docs/${rel} → docs/${rel}.d/ (${sections.length} 節)`)
}
