// docs/ 以下の *.tex を pandoc で Markdown（*.tex.md）に変換する。
// 生成された *.tex.md は .gitignore 済みで、URL では .tex.md → .md に書き換わる（config.mts の rewrites）。
// 先頭が _ のファイル（\input で読み込む部品など）は単独のページにしない。
//
// pandoc に渡す前に、LaTeX のソースを少しだけ整える（元の .tex ファイルは変更しない）：
//   * \if0 … \fi で外してある部分を除く
//   * \title がなければ titlepage の一番大きい文字（\Huge など）をタイトルにする
//   * 番号付きの数式（equation, align, gather, multline）の各行に \label を補い、PDF と同じ番号を振れるようにする
//   * \cite{...} を [1] のような番号にし、thebibliography を「参考文献」の節にする
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync, readFileSync } from 'node:fs'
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

for (const tex of walk(docs)) {
  const out = tex.replace(/\.tex$/, '.tex.md')
  const { src, title } = prepare(readFileSync(tex, 'utf8'))
  const args = [
    '-f', 'latex', '-t', 'commonmark_x-raw_html',
    '-s', '--template', join(root, 'scripts/tex.md'),
    '--lua-filter', join(root, 'scripts/tex.lua'),
    '--shift-heading-level-by=1', '--wrap=none',
    '-M', `texsource=${tex.slice(docs.length + 1)}`,
    '-o', out,
  ]
  args.push('-M', `fallbacktitle=${title ?? basename(tex, '.tex')}`)
  execFileSync('pandoc', args, { cwd: dirname(tex), input: src, stdio: ['pipe', 'inherit', 'inherit'] })
  console.log(`tex2md: ${tex.slice(root.length + 1)} → ${out.slice(root.length + 1)}`)
}
