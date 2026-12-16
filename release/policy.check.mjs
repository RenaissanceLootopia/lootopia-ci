import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeCommits } from './policy.mjs'

function analyze(version, messages, production = false) {
  return analyzeCommits(
    { production },
    {
      cwd: process.cwd(),
      lastRelease: { version },
      commits: messages.map((message) => ({ message })),
      logger: { log() {} },
    },
  )
}

test('fix et perf donnent un correctif', async () => {
  for (const type of ['fix', 'perf']) {
    assert.equal(await analyze('0.3.0', [`${type}: corriger le chargement LOOT-352`]), 'patch')
  }
})

test('feat donne une version mineure et prime sur fix', async () => {
  assert.equal(
    await analyze('0.3.0', ['fix: corriger LOOT-352', 'feat(auth): ajouter la connexion LOOT-352']),
    'minor',
  )
})

test('une rupture est mineure avant la production et majeure ensuite', async () => {
  for (const message of [
    'feat!: modifier le contrat LOOT-352',
    'fix(api): modifier le contrat LOOT-352\n\nBREAKING CHANGE: la route a changé',
    'docs(api)!: retirer un contrat LOOT-352',
  ]) {
    assert.equal(await analyze('0.3.0', [message]), 'minor')
    assert.equal(await analyze('1.3.0', [message]), 'major')
  }
})

test('les commits techniques seuls ne déclenchent aucune version', async () => {
  const messages = ['refactor', 'docs', 'test', 'style', 'build', 'ci', 'chore'].map(
    (type) => `${type}: changer les outils LOOT-352`,
  )
  assert.equal(await analyze('0.3.0', messages), null)
})

test('la première production publie une version majeure une seule fois', async () => {
  assert.equal(await analyze('0.3.0', [], true), 'major')
  await assert.rejects(analyze('1.0.0', [], true), /existe déjà/)
})
