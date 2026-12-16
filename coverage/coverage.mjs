// Résumé de couverture des tests pour le résumé du job GitHub Actions.
// Lit un rapport JaCoCo XML (backend) ou un json-summary Istanbul produit par Vitest (frontend),
// et sort la couverture globale puis celle des fichiers modifiés par la pull request.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** Couverture par fichier, chemins relatifs à la racine du dépôt. */
export function parseJacoco(xml, sourceRoot) {
  const files = new Map()
  for (const pkg of xml.matchAll(/<package name="([^"]*)">([\s\S]*?)<\/package>/g)) {
    for (const source of pkg[2].matchAll(/<sourcefile name="([^"]+)">([\s\S]*?)<\/sourcefile>/g)) {
      const counters = { lines: empty(), branches: empty() }
      for (const counter of source[2].matchAll(/<counter type="(LINE|BRANCH)" missed="(\d+)" covered="(\d+)"\/>/g)) {
        const missed = Number(counter[2])
        const covered = Number(counter[3])
        counters[counter[1] === 'LINE' ? 'lines' : 'branches'] = { covered, total: missed + covered }
      }
      files.set(path.posix.join(sourceRoot, pkg[1], source[1]), counters)
    }
  }
  return files
}

export function parseIstanbulSummary(json, workspace) {
  const files = new Map()
  for (const [file, metrics] of Object.entries(JSON.parse(json))) {
    if (file === 'total') continue
    const relative = path.isAbsolute(file) ? path.relative(workspace, file) : file
    files.set(relative.split(path.sep).join('/'), {
      lines: { covered: metrics.lines.covered, total: metrics.lines.total },
      branches: { covered: metrics.branches.covered, total: metrics.branches.total },
    })
  }
  return files
}

function empty() {
  return { covered: 0, total: 0 }
}

export function total(entries) {
  const sum = { lines: empty(), branches: empty() }
  for (const entry of entries) {
    for (const kind of ['lines', 'branches']) {
      sum[kind].covered += entry[kind].covered
      sum[kind].total += entry[kind].total
    }
  }
  return sum
}

export function formatRate({ covered, total }) {
  if (total === 0) return 'sans objet'
  const pct = (Math.floor((covered * 1000) / total) / 10).toFixed(1).replace('.', ',')
  return `${pct} % (${covered}/${total})`
}

export function renderSummary({ title, files, changed }) {
  const lines = [`## ${title}`, '']
  const global = total(files.values())
  lines.push('| Périmètre | Lignes | Branches |', '| --- | --- | --- |')
  lines.push(`| Projet | ${formatRate(global.lines)} | ${formatRate(global.branches)} |`)

  if (changed === null) {
    lines.push('', 'Hors pull request : pas de fichiers modifiés à comparer.')
    return lines.join('\n') + '\n'
  }

  // Seuls les fichiers présents dans le rapport comptent : les fichiers exclus de la mesure
  // (configuration, code généré, jeu de démonstration) et les tests n'y figurent pas.
  const measured = changed.filter((file) => files.has(file)).sort()
  if (measured.length === 0) {
    lines.push('', "Aucun fichier mesuré n'est modifié par cette pull request.")
    return lines.join('\n') + '\n'
  }
  const sum = total(measured.map((file) => files.get(file)))
  lines.push(`| Fichiers modifiés | ${formatRate(sum.lines)} | ${formatRate(sum.branches)} |`)
  lines.push('', '### Fichiers modifiés', '', '| Fichier | Lignes | Branches |', '| --- | --- | --- |')
  for (const file of measured) {
    const entry = files.get(file)
    lines.push(`| \`${file}\` | ${formatRate(entry.lines)} | ${formatRate(entry.branches)} |`)
  }
  return lines.join('\n') + '\n'
}

function changedFiles(baseSha, headSha) {
  if (!baseSha || !headSha) return null
  const output = execFileSync('git', ['diff', '--name-only', '--diff-filter=AMR', `${baseSha}...${headSha}`], {
    encoding: 'utf8',
  })
  return output.split('\n').filter(Boolean)
}

function main() {
  const { COVERAGE_FORMAT, COVERAGE_REPORT, COVERAGE_TITLE, SOURCE_ROOT, BASE_SHA, HEAD_SHA } = process.env
  const content = readFileSync(COVERAGE_REPORT, 'utf8')
  let files
  if (COVERAGE_FORMAT === 'jacoco') files = parseJacoco(content, SOURCE_ROOT || 'src/main/java')
  else if (COVERAGE_FORMAT === 'istanbul') files = parseIstanbulSummary(content, process.cwd())
  else throw new Error(`Format de rapport inconnu : ${COVERAGE_FORMAT} (jacoco ou istanbul attendu).`)

  const summary = renderSummary({ title: COVERAGE_TITLE, files, changed: changedFiles(BASE_SHA, HEAD_SHA) })
  process.stdout.write(summary)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary)
}

if (import.meta.url === `file://${process.argv[1]}`) main()
