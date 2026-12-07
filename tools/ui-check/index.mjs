import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const webSrc = path.join(root, 'apps/web/src')

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

const files = walk(webSrc)
const violations = []

for (const file of files) {
  const rel = path.relative(root, file)
  const text = readFileSync(file, 'utf8')

  // 1. Plain CSS :hover outside @media (hover: hover)
  if (file.endsWith('.css')) {
    const withoutMediaHover = text.replace(/@media\s*\(hover:\s*hover\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/gs, '')
    const lines = withoutMediaHover.split('\n')
    lines.forEach((line, idx) => {
      if (/:hover\b/.test(line) && !line.includes('::-webkit-slider-thumb') && !line.includes('::-moz-range-thumb')) {
        violations.push(`${rel}:${idx + 1} bare :hover rule outside @media (hover: hover)`)
      }
    })
  }

  // 2. Hardcoded hex colors in icon primitives (must use currentColor)
  if (/apps\/web\/src\/ui\/.*(drawIcon|icon|Icons).*\.ts$/.test(rel) && !rel.endsWith('coverArt.ts')) {
    const hexMatch = text.match(/(fill|stroke)\s*[:=]\s*["']#[0-9a-fA-F]{3,8}["']/)
    if (hexMatch) {
      violations.push(`${rel}: hardcoded icon color (${hexMatch[0]}); icons must use currentColor`)
    }
  }

  // 3. Tinted image outlines (better-ui: pure black/white oklch or outline-black/10 / outline-white/10 only)
  if (file.endsWith('.ts') && !file.endsWith('.test.ts')) {
    const badOutline = text.match(/\boutline-(slate|zinc|neutral|stone|gray)-\d+/)
    if (badOutline) {
      violations.push(`${rel}: tinted outline class "${badOutline[0]}"; use outline-black/10 / outline-white/10 or --image-outline`)
    }
  }

  // 4. Scrollable view/screen/overlay containers must contain scroll (overscroll-contain)
  if (
    file.endsWith('.ts') &&
    !file.endsWith('.test.ts') &&
    /^apps\/web\/src\/(view|components|reader|review|narrate-again)\//.test(rel)
  ) {
    if (/\boverflow-y-auto\b|\boverflow-auto\b/.test(text) && !/\boverscroll-contain\b|\boverscroll-y-contain\b/.test(text)) {
      violations.push(`${rel}: scrollable container uses overflow-auto/overflow-y-auto without overscroll-contain`)
    }
  }
}

if (violations.length > 0) {
  console.error(`ui-check — ${violations.length} violation(s):`)
  for (const v of violations) console.error(`  ✗ ${v}`)
  process.exit(1)
}

console.log(`ui-check — ${files.length} files, 4 rules, 0 violations`)
