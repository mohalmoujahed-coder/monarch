// Quick static check for the React sources: reports JSX components / helpers used but neither imported nor defined.
// Usage: node tools/jsxcheck.mjs $(find web/src -name "*.jsx")
import fs from 'fs'
for (const f of process.argv.slice(2)) {
  const s = fs.readFileSync(f, 'utf8')
  const imported = new Set([...s.matchAll(/import\s*\{([^}]+)\}/g)].flatMap(m => m[1].split(',').map(x => x.trim().split(/\s+as\s+/).pop())).concat([...s.matchAll(/import\s+(\w+)/g)].map(m => m[1])))
  const defined = new Set([...s.matchAll(/(?:function|const|let|class)\s+(\w+)/g)].map(m => m[1]))
  const used = new Set([...s.matchAll(/<([A-Z]\w*)/g)].map(m => m[1]))
  for (const m of s.matchAll(/\b(fmtDate|ago|money|nf|compact|download|api|errText|typeName|imgUrl|confirm|uploadFile)\(/g)) used.add(m[1])
  const missing = [...used].filter(u => !imported.has(u) && !defined.has(u) && !['confirm'].includes(u))
  console.log(f, missing.length ? 'MISSING: ' + missing.join(',') : 'ok')
}
