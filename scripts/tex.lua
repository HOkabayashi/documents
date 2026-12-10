-- Pandoc filter: LaTeX → VitePress Markdown
-- * \label の付いた式に (1), (2), … と番号を振り、\eqref / \ref をその番号に置き換える
--   （LaTeX と違い、番号が付くのは \label の付いた式だけ）
-- * 文の途中にある別行立ての数式を独立した段落にする（VitePress で数式として表示されるように）

local eqno = {}   -- label → 番号
local count = 0

-- 数式中の \label{x} を \tag{n} にする。aligned は行ごとに番号を付けられる align にする
local function number(text)
  if not text:find('\\label') then return text end
  text = text:gsub('\\label%s*{([^}]*)}', function(lab)
    count = count + 1
    eqno[lab] = count
    return '\\tag{' .. count .. '}'
  end)
  text = text:gsub('\\begin{aligned}', '\\begin{align}'):gsub('\\end{aligned}', '\\end{align}')
  return text
end

local function ref(l)
  local t, r = l.attributes['reference-type'], l.attributes['reference']
  if not r then return nil end
  local n = eqno[r]
  if n then
    return pandoc.Str(t == 'eqref' and ('(' .. n .. ')') or tostring(n))
  end
  return pandoc.Str('[' .. r .. ']')  -- 式以外（節・図など）への参照は label 名を表示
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

function Pandoc(doc)
  doc = doc:walk({ Math = function(m)
    if m.mathtype == 'DisplayMath' then m.text = number(m.text) end
    return m
  end })
  doc = doc:walk({ Link = ref })
  return doc:walk({ Para = split })
end
