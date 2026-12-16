import assert from 'node:assert/strict'
import test from 'node:test'
import { formatRate, parseIstanbulSummary, parseJacoco, renderSummary } from './coverage.mjs'

const jacoco = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><!DOCTYPE report PUBLIC "-//JACOCO//DTD Report 1.1//EN" "report.dtd">
<report name="lootopia-backend">
<package name="org/example/hunt">
<class name="org/example/hunt/HuntService" sourcefilename="HuntService.java"><counter type="LINE" missed="1" covered="1"/></class>
<sourcefile name="HuntService.java"><line nr="10" mi="0" ci="3" mb="0" cb="0"/><counter type="INSTRUCTION" missed="5" covered="40"/><counter type="BRANCH" missed="1" covered="3"/><counter type="LINE" missed="2" covered="18"/></sourcefile>
<sourcefile name="HuntStatus.java"><counter type="LINE" missed="0" covered="4"/></sourcefile>
<counter type="LINE" missed="2" covered="22"/>
</package>
<package name="org/example/auth">
<sourcefile name="AuthService.java"><counter type="BRANCH" missed="2" covered="2"/><counter type="LINE" missed="5" covered="5"/></sourcefile>
</package>
<counter type="LINE" missed="7" covered="27"/>
</report>`

test('lit un rapport JaCoCo par fichier, sans les compteurs de classe ni de paquet', () => {
  const files = parseJacoco(jacoco, 'src/main/java')
  assert.deepEqual([...files.keys()], [
    'src/main/java/org/example/hunt/HuntService.java',
    'src/main/java/org/example/hunt/HuntStatus.java',
    'src/main/java/org/example/auth/AuthService.java',
  ])
  assert.deepEqual(files.get('src/main/java/org/example/hunt/HuntService.java'), {
    lines: { covered: 18, total: 20 },
    branches: { covered: 3, total: 4 },
  })
  assert.deepEqual(files.get('src/main/java/org/example/hunt/HuntStatus.java').branches, { covered: 0, total: 0 })
})

test('lit un json-summary Istanbul avec des chemins absolus', () => {
  const summary = JSON.stringify({
    total: { lines: { total: 10, covered: 8 }, branches: { total: 4, covered: 2 } },
    '/work/app/src/api/errors.ts': { lines: { total: 10, covered: 8 }, branches: { total: 4, covered: 2 } },
  })
  const files = parseIstanbulSummary(summary, '/work/app')
  assert.deepEqual([...files.keys()], ['src/api/errors.ts'])
  assert.deepEqual(files.get('src/api/errors.ts').lines, { covered: 8, total: 10 })
})

test('formate un taux en français, arrondi vers le bas', () => {
  assert.equal(formatRate({ covered: 18, total: 20 }), '90,0 % (18/20)')
  assert.equal(formatRate({ covered: 2, total: 3 }), '66,6 % (2/3)')
  assert.equal(formatRate({ covered: 999, total: 1000 }), '99,9 % (999/1000)')
  assert.equal(formatRate({ covered: 0, total: 0 }), 'sans objet')
})

test('résume le projet puis les seuls fichiers modifiés présents dans le rapport', () => {
  const files = parseJacoco(jacoco, 'src/main/java')
  const summary = renderSummary({
    title: 'Couverture, backend',
    files,
    changed: [
      'src/main/java/org/example/hunt/HuntService.java',
      'src/main/java/org/example/auth/AuthService.java',
      'src/test/java/org/example/hunt/HuntServiceTest.java',
      'README.md',
    ],
  })
  assert.match(summary, /^## Couverture, backend\n/)
  assert.match(summary, /\| Projet \| 79,4 % \(27\/34\) \| 62,5 % \(5\/8\) \|/)
  assert.match(summary, /\| Fichiers modifiés \| 76,6 % \(23\/30\) \| 62,5 % \(5\/8\) \|/)
  assert.match(summary, /\| `src\/main\/java\/org\/example\/auth\/AuthService.java` \| 50,0 % \(5\/10\) \|/)
  assert.doesNotMatch(summary, /HuntServiceTest|README/)
})

test('signale une pull request sans fichier mesuré et un appel hors pull request', () => {
  const files = parseJacoco(jacoco, 'src/main/java')
  assert.match(renderSummary({ title: 'T', files, changed: ['README.md'] }), /Aucun fichier mesuré/)
  const outside = renderSummary({ title: 'T', files, changed: null })
  assert.match(outside, /Hors pull request/)
  assert.doesNotMatch(outside, /Fichiers modifiés/)
})
