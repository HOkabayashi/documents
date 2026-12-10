-- Pandoc filter: LaTeX → VitePress Markdown
--
-- * 式番号：\label の付いた式（tex2md.mjs が番号付きの式すべてに \label を補う）に
--   (節.小節.番号) を振る。LaTeX の \numberwithin{equation}{subsection} と同じ形
-- * 定義・補題など（\newtheorem の環境）：Def. 節.小節.番号 を振り、VitePress の囲み（::: info など）にする
-- * 見出しに 2, 2.1, 2.1.1 と番号を付ける
-- * \eqref / \ref をその番号に置き換える
-- * 文の途中にある別行立ての数式を独立した段落にする（VitePress で数式として表示されるように）

local label = {}     -- label → 番号の文字列
local seclevel       -- \section の見出しレベル
local sec, sub, subsub = 0, 0, 0
local eq, thm = 0, 0

-- 環境のクラス → VitePress の囲みの種類
local box = { lemma = 'tip', theorem = 'tip', proposition = 'tip', corollary = 'tip',
              remark = 'warning' }

local function from(list, i)
  local out = pandoc.List({})
  for k = i, #list do out:insert(list[k]) end
  return out
end

local function prefix() return sec .. '.' .. sub .. '.' end

local function number(text)
  text = text:gsub('\\nonumber', ''):gsub('\\notag', '')
  if not text:find('\\label') then return text end
  text = text:gsub('\\label%s*{([^}]*)}', function(lab)
    eq = eq + 1
    local n = prefix() .. eq
    label[lab] = n
    return '\\tag{' .. n .. '}'
  end)
  -- split の中には \tag を置けないので、式全体の後ろに出す
  if text:find('\\begin{split}') then
    local tags = {}
    text = text:gsub('%s*\\tag{[^}]*}', function(t) table.insert(tags, (t:gsub('^%s*', ''))); return '' end)
    if #tags > 0 then text = text .. ' ' .. tags[1] end
  end
  text = text:gsub('\\begin{aligned}', '\\begin{align}'):gsub('\\end{aligned}', '\\end{align}')
  text = text:gsub('\\begin{gathered}', '\\begin{gather}'):gsub('\\end{gathered}', '\\end{gather}')
  return text
end

-- 定義などの Div：先頭の **Def. 1** を取り出し、番号を付け直して囲みのタイトルにする
local function theorem(div)
  local first = div.content[1]
  if not (first and first.t == 'Para' and first.content[1] and first.content[1].t == 'Strong') then
    return nil
  end
  local strong = first.content[1]
  local words = pandoc.utils.stringify(strong):gsub('%s*%d+$', '')
  thm = thm + 1
  local n = prefix() .. thm
  if div.identifier ~= '' then label[div.identifier] = n end
  -- 本文から **Def. 1** と直後の「.」を取り除く
  local rest = from(first.content, 2)
  if rest[1] and rest[1].t == 'Str' and rest[1].text:match('^%.') then
    rest[1].text = rest[1].text:sub(2)
    if rest[1].text == '' then table.remove(rest, 1) end
  end
  while rest[1] and (rest[1].t == 'Space' or rest[1].t == 'SoftBreak') do table.remove(rest, 1) end
  local body = pandoc.List({})
  if #rest > 0 then body:insert(pandoc.Para(rest)) end
  body:extend(from(div.content, 2))
  local kind = box[div.classes[1] and div.classes[1]:gsub('%.$', '')] or 'info'
  local out = pandoc.List({ pandoc.RawBlock('markdown', '::: ' .. kind .. ' ' .. words .. ' ' .. n) })
  out:extend(body)
  out:insert(pandoc.RawBlock('markdown', ':::'))
  return out
end

local function ref(l)
  local t, r = l.attributes['reference-type'], l.attributes['reference']
  if not r then return nil end
  local n = label[r]
  if n then return pandoc.Str(t == 'eqref' and ('(' .. n .. ')') or n) end
  return pandoc.Str('[' .. r .. ']')  -- 番号の分からない参照は label 名を表示
end

-- \textcolor などの色付き文字：HTML の <span style="..."> にする
local function span(sp)
  local style = sp.attributes['style']
  if not style then return sp.content end
  local out = pandoc.List({ pandoc.RawInline('markdown', '<span style="' .. style .. '">') })
  out:extend(sp.content)
  out:insert(pandoc.RawInline('markdown', '</span>'))
  return out
end

local function split(para)
  local out, cur = {}, {}
  for _, x in ipairs(para.content) do
    if x.t == 'Math' and x.mathtype == 'DisplayMath' then
      if #cur > 0 then table.insert(out, pandoc.Para(cur)) end
      table.insert(out, pandoc.Para({ x }))
      cur = {}
    elseif not (#cur == 0 and (x.t == 'Space' or x.t == 'SoftBreak')) then
      table.insert(cur, x)
    end
  end
  if #cur > 0 then table.insert(out, pandoc.Para(cur)) end
  return out
end

local numbering = {
  traverse = 'topdown',
  Math = function(m)
    if m.mathtype == 'DisplayMath' then m.text = number(m.text) end
    return m
  end,
  Div = function(d)
    local r = theorem(d)
    if r then return pandoc.walk_block(pandoc.Div(r), { Math = function(m)
      if m.mathtype == 'DisplayMath' then m.text = number(m.text) end
      return m
    end }).content, false end
  end,
}

function Pandoc(doc)
  for _, b in ipairs(doc.blocks) do
    if b.t == 'Header' and not b.classes:includes('unnumbered') then
      seclevel = math.min(seclevel or b.level, b.level)
    end
  end
  local blocks = pandoc.List({})
  for _, b in ipairs(doc.blocks) do
    if b.t == 'Header' then
      if not b.classes:includes('unnumbered') then
        local num
        if b.level == seclevel then sec, sub, subsub, eq, thm = sec + 1, 0, 0, 0, 0; num = tostring(sec)
        elseif b.level == seclevel + 1 then sub, subsub, eq, thm = sub + 1, 0, 0, 0; num = sec .. '.' .. sub
        elseif b.level == seclevel + 2 then subsub = subsub + 1; num = sec .. '.' .. sub .. '.' .. subsub end
        -- 見出しに PDF と同じ番号を付ける（例：2.1 時間発展方程式）
        if num then
          b.content:insert(1, pandoc.Space())
          b.content:insert(1, pandoc.Str(num))
          if b.identifier ~= '' then label[b.identifier] = num end
        end
      end
      blocks:insert(b)
    else
      blocks:extend(pandoc.Div({ b }):walk(numbering).content)
    end
  end
  doc.blocks = blocks
  doc = doc:walk({ Link = ref, Span = span })
  -- 残った Div（証明など）は囲まずに中身だけを出す。証明の最後には PDF と同じく □ を付ける
  doc = doc:walk({ Div = function(d)
    if d.classes:includes('proof') then
      local last = d.content[#d.content]
      if last and last.t == 'Para' then
        last.content:insert(pandoc.Space())
        last.content:insert(pandoc.Str('□'))
      else
        d.content:insert(pandoc.Para({ pandoc.Str('□') }))
      end
    end
    return d.content
  end })
  return doc:walk({ Para = split })
end
