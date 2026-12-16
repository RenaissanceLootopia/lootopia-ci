# lootopia-ci

Contrôles de CI communs aux dépôts [lootopia-backend](https://github.com/RenaissanceLootopia/lootopia-backend) et [lootopia-frontend](https://github.com/RenaissanceLootopia/lootopia-frontend). Une correction faite ici s'applique aux deux dépôts dès qu'ils passent à la nouvelle version. La décision est décrite dans l'ADR-012 du backend.

Le dépôt contient trois actions composites. Chaque dépôt garde son propre workflow et son propre job, et appelle l'action comme une étape. Les noms des contrôles obligatoires des rulesets (« Validation des commits et du titre », « Publier la version ») ne changent donc pas.

## conventions

Vérifie que le titre de la pull request et chacun de ses commits suivent Conventional Commits et se terminent par une clé Jira, par exemple `feat(auth): ajouter la connexion LOOT-352`. Les commits déjà présents dans la branche cible et les commits de fusion écrits par GitHub ne sont pas vérifiés. Un commit fusionné en squash peut finir par `(#n)`, pas le titre de la PR.

```yaml
jobs:
  conventions:
    name: Validation des commits et du titre
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: RenaissanceLootopia/lootopia-ci/conventions@v1.0.0
        with:
          pr-title: ${{ github.event.pull_request.title }}
          base-sha: ${{ github.event.pull_request.base.sha }}
          head-sha: ${{ github.event.pull_request.head.sha }}
```

Le workflow appelant doit écouter l'événement `edited` pour revérifier un titre corrigé.

## release

Publie une version sur `main`, selon les règles de l'ADR-006 du backend : semantic-release calcule la version à partir des commits (`policy.mjs`), le script met à jour `CHANGELOG.md` et le fichier de version du dépôt, pousse le commit et le tag sur `main`, puis crée la release GitHub avec les notes du journal.

Ce qui est propre à chaque dépôt reste chez lui, dans `.release/version.mjs`. Ce module exporte `versionFiles` (fichiers à committer), `readVersion(read)` et `writeVersion(version)`. Le backend y lit et écrit le `pom.xml`, le frontend le `package.json` et son verrou.

```yaml
  release:
    name: Publier la version
    if: github.ref == 'refs/heads/main' && github.event_name != 'pull_request'
    needs: verify
    runs-on: ubuntu-latest
    permissions:
      contents: write
    concurrency:
      group: publication-main
      cancel-in-progress: false
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          ssh-key: ${{ secrets.RELEASE_DEPLOY_KEY }}
      - uses: RenaissanceLootopia/lootopia-ci/release@v1.0.0
        with:
          github-token: ${{ github.token }}
          first-production: ${{ inputs.first-production }}
          assets: chemin/vers/un/fichier.json
```

| Entrée | Rôle | Défaut |
| --- | --- | --- |
| `github-token` | Jeton de la CLI `gh` pour créer la release | obligatoire |
| `first-production` | Publier la première version de production, 1.0.0 | `false` |
| `version-module` | Module de version du dépôt | `.release/version.mjs` |
| `assets` | Fichiers joints à la release, un par ligne, ignorés s'ils n'existent pas | aucun |

Le checkout se fait avec la clé de déploiement du dépôt (secret `RELEASE_DEPLOY_KEY`) : le ruleset de `main` ne laisse pousser directement qu'elle (ADR-011 du backend).

## coverage

Écrit dans le résumé du job la couverture des tests du projet (lignes et branches), puis, sur une pull request, celle des fichiers modifiés, au total et fichier par fichier. Seuls les fichiers présents dans le rapport comptent : les tests et les fichiers exclus de la mesure n'apparaissent pas. L'action ne fait jamais échouer le job, aucun seuil n'est fixé pour l'instant. Le rapport HTML reste à publier en artefact par le dépôt appelant.

Deux formats de rapport sont lus, sans dépendance : le XML de JaCoCo (backend) et le `json-summary` de Vitest (frontend, reporter `json-summary` de `@vitest/coverage-v8`).

```yaml
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      # ... tests avec couverture ...
      - uses: RenaissanceLootopia/lootopia-ci/coverage@v1.1.0
        if: ${{ !cancelled() }}
        with:
          format: jacoco
          report: target/site/jacoco/jacoco.xml
          title: Couverture des tests, backend
          base-sha: ${{ github.event.pull_request.base.sha }}
          head-sha: ${{ github.event.pull_request.head.sha }}
```

| Entrée | Rôle | Défaut |
| --- | --- | --- |
| `format` | `jacoco` ou `istanbul` | obligatoire |
| `report` | Chemin du rapport | obligatoire |
| `title` | Titre de la section du résumé | `Couverture des tests` |
| `source-root` | Dossier des sources Java, pour un rapport JaCoCo | `src/main/java` |
| `base-sha`, `head-sha` | Révisions comparées pour les fichiers modifiés ; vides hors pull request | vides |

## Versions

Les dépôts appellent une version figée par tag (`@v1.0.0`), jamais `@main`. Pour livrer une correction :

1. pull request vers `main` ici, au même format de titre que dans les autres dépôts ;
2. une fois fusionnée, créer le tag suivant (`git tag v1.0.1 && git push origin v1.0.1`) ;
3. dans chaque dépôt, une pull request qui remplace l'ancien tag par le nouveau.

Un tag publié ne se déplace pas.

## Tests

```bash
bash conventions/test-conventions.sh
npm ci --prefix release --ignore-scripts
node --test release/policy.check.mjs
node --test coverage/coverage.check.mjs
```

La CI du dépôt lance ces tests sur chaque pull request et vérifie ses propres titres et commits avec l'action `conventions` de la pull request.
