#!/usr/bin/env bash
set -euo pipefail

validator="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/check-conventions.sh"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
cd "$repo"

git init -q
git config user.name "Test"
git config user.email "test@example.invalid"
git -c commit.gpgsign=false commit -qm "Historique avant la convention" --allow-empty
base=$(git rev-parse HEAD)

commit() {
  git -c commit.gpgsign=false commit -qm "$1" --allow-empty
}

check_pr() {
  PR_TITLE="$1" bash "$validator" "$base" "$(git rev-parse HEAD)"
}

must_reject() {
  local title=$1 expected=$2 output
  if output=$(check_pr "$title" 2>&1); then
    printf 'Échec : le validateur a accepté « %s ».\n' "$title" >&2
    exit 1
  fi
  if [[ $output != *"$expected"* ]]; then
    printf 'Diagnostic inattendu : %s\n' "$output" >&2
    exit 1
  fi
}

commit "feat(auth)!: changer le contrat LOOT-352"
commit "perf: réduire le temps de réponse LOOT-353"
check_pr "chore: préparer la livraison LOOT-352"
must_reject "LOOT-352 Ancien format" "Titre de la PR invalide"
must_reject "feat: sans clé Jira" "Titre de la PR invalide"
must_reject "feature: type inconnu LOOT-352" "Titre de la PR invalide"
must_reject "fix: description LOOT-352 texte" "Titre de la PR invalide"
must_reject "fix: LOOT-352" "Titre de la PR invalide"
commit "Commit intermédiaire invalide"
commit "fix: corriger le formulaire LOOT-354"
must_reject "fix: corriger le formulaire LOOT-354" "Commit $(git rev-parse HEAD~1) invalide"

# Une fusion en squash ajoute « (#n) » au titre du commit, mais pas à celui de la PR.
commit "feat(auth): connecter un utilisateur LOOT-334 (#15)"
base=$(git rev-parse HEAD~1)
check_pr "feat(auth): connecter un utilisateur LOOT-334"
must_reject "feat(auth): connecter un utilisateur LOOT-334 (#15)" "Titre de la PR invalide"
commit "feat: sans clé Jira (#16)"
must_reject "feat: sans clé Jira LOOT-334" "Commit $(git rev-parse HEAD) invalide"
base=$(git rev-parse HEAD)

# Les commits de fusion écrits par GitHub ne sont pas vérifiés.
git switch -q -c branche-fusion
commit "fix: corriger la fusion LOOT-355"
git switch -q -
git -c commit.gpgsign=false merge -q --no-ff -m "Merge pull request #8 from org/branche-fusion" branche-fusion
base=$(git rev-parse HEAD~1)
check_pr "fix: corriger la fusion LOOT-355"

# Un commit à l'ancien format déjà livré sur main, puis repris dans develop par une fusion
# de main, n'est pas revérifié dans la PR de livraison.
repo2=$(mktemp -d)
trap 'rm -rf "$repo" "$repo2"' EXIT
cd "$repo2"
git init -q -b main
git config user.name "Test"
git config user.email "test@example.invalid"
commit "Historique avant la convention"
git switch -q -c develop
commit "ci: installer les conventions LOOT-352"
git switch -q main
commit "LOOT-351 Ancien format livré sur main"
base=$(git rev-parse HEAD)
git switch -q develop
git -c commit.gpgsign=false merge -q --no-ff -m "Merge branch 'main' into develop" main
check_pr "chore(release): livrer une version LOOT-352"
commit "Ancien format ajouté dans develop"
must_reject "chore(release): livrer une version LOOT-352" "Commit $(git rev-parse HEAD) invalide"

echo "Validateur des conventions : tous les cas passent."
