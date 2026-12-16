import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import semanticRelease from 'semantic-release'
import { preset } from './policy.mjs'

// Seule la lecture et l'écriture de la version sont propres à chaque dépôt (pom.xml, package.json).
const versionModule = resolve(process.env.VERSION_MODULE || '.release/version.mjs')
if (!existsSync(versionModule)) throw new Error(`Module de version introuvable : ${versionModule}`)
const { readVersion, writeVersion, versionFiles } = await import(pathToFileURL(versionModule).href)

const require = createRequire(import.meta.url)
const changelog = 'CHANGELOG.md'
const baseline = 'v0.1.0'
const production = process.env.FIRST_PRODUCTION === 'true'
// Fichiers joints à la release, un chemin par ligne (le backend y passe sa description OpenAPI).
const assets = (process.env.RELEASE_ASSETS || '')
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean)

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim()
}

function latestTag(commit) {
  return git('tag', '--merged', commit, '--sort=-version:refname')
    .split('\n')
    .find((tag) => /^v\d+\.\d+\.\d+$/.test(tag))
}

// Les fichiers joints ne décrivent que la révision vérifiée : on les joint à sa release, ou à celle
// de son commit de version, jamais à une release plus ancienne reprise après un échec.
function assetsFor(tag, verified) {
  const present = assets.filter((asset) => existsSync(asset))
  if (present.length === 0) return []
  const tagged = git('rev-parse', `${tag}^{commit}`)
  const describesVerified = tagged === verified || git('rev-parse', `${tagged}^`) === verified
  return describesVerified ? present : []
}

function publish(tag, files = []) {
  try {
    execFileSync('gh', ['release', 'view', tag], { stdio: 'ignore' })
    return
  } catch (error) {
    if (error.status !== 1) throw error
  }

  const version = tag.slice(1)
  const log = git('show', `${tag}:${changelog}`)
  const section = log.split(/^## /m).find((part) => part.startsWith(`${version}\n`))
  if (!section) throw new Error(`Notes absentes du journal pour ${tag}.`)
  const notes = section.slice(version.length).trim()
  execFileSync(
    'gh',
    ['release', 'create', tag, ...files, '--verify-tag', '--title', tag, '--notes-file', '-'],
    { input: notes, stdio: ['pipe', 'inherit', 'inherit'] },
  )
}

async function release() {
  git('fetch', 'origin', '+refs/heads/main:refs/remotes/origin/main', '--tags')
  const remoteMain = git('rev-parse', 'origin/main')
  const tag = latestTag(remoteMain)
  const head = git('rev-parse', 'HEAD')
  if (tag) publish(tag, assetsFor(tag, head))

  if (head !== remoteMain) {
    if (production && (tag !== 'v1.0.0' || git('rev-parse', 'v1.0.0^') !== head)) {
      throw new Error('main a changé. Relancer depuis sa dernière révision.')
    }
    console.log('La révision vérifiée a déjà été remplacée sur main.')
    return
  }

  if (!tag) {
    const anchor = git('log', '--first-parent', '--diff-filter=A', '-1', '--format=%H', '--', changelog)
    if (!anchor || readVersion((file) => git('show', `${anchor}:${file}`)) !== '0.1.0') {
      throw new Error('Impossible de trouver le commit de départ à la version 0.1.0.')
    }
    git('tag', baseline, anchor)
    git('push', 'origin', `refs/tags/${baseline}`)
    publish(baseline)
  }

  const result = await semanticRelease({
    branches: ['main'],
    tagFormat: 'v${version}',
    dryRun: true,
    ci: false,
    plugins: [
      [fileURLToPath(new URL('./policy.mjs', import.meta.url)), { production }],
      [
        require.resolve('@semantic-release/release-notes-generator'),
        {
          preset,
          presetConfig: {
            types: [
              { type: 'feat', section: 'Fonctionnalités' },
              { type: 'fix', section: 'Corrections' },
              { type: 'perf', section: 'Performances' },
            ],
          },
        },
      ],
    ],
  })
  if (!result) return

  const { version, notes } = result.nextRelease
  const previousLog = readFileSync(changelog, 'utf8')
  const firstNewline = previousLog.indexOf('\n')
  const heading = previousLog.slice(0, firstNewline)
  const history = previousLog.slice(firstNewline).trimStart()
  const details = notes.replace(/^#{1,2} [^\n]*\n/, '').trim()
  const section = details || (production ? 'Première livraison de production.' : 'Livraison.')
  writeVersion(version)
  writeFileSync(changelog, `${heading}\n\n## ${version}\n\n${section}\n\n${history}`)

  git('config', 'user.name', 'github-actions[bot]')
  git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
  git('add', '--', changelog, ...versionFiles)
  git('commit', '-m', `chore(release): publier ${version} LOOT-352`)
  const newTag = `v${version}`
  git('tag', newTag)
  git('push', '--atomic', 'origin', 'HEAD:refs/heads/main', `refs/tags/${newTag}`)
  publish(newTag, assetsFor(newTag, head))
}

await release()
