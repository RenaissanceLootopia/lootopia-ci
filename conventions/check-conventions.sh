#!/usr/bin/env bash
set -euo pipefail

pattern='^(feat|fix|perf|refactor|docs|test|style|build|ci|chore)(\([[:alnum:]_./-]+\))?!?: [^[:space:]](.*[^[:space:]])? LOOT-[1-9][0-9]*$'
# Une fusion en squash ajoute « (#n) » au titre du commit : accepté pour les commits seulement.
commit_pattern="${pattern%\$}( \\(#[1-9][0-9]*\\))?\$"

invalid=0
check_subject() {
  local label=$1 subject=$2 expected=${3:-$pattern}
  if [[ ! $subject =~ $expected ]]; then
    printf '%s invalide : %s\n' "$label" "$subject" >&2
    invalid=1
  fi
}

check_subject 'Titre de la PR' "${PR_TITLE:?Titre de la PR requis}"
base=${1:?SHA de la base requis}
head=${2:?SHA de la tête requis}

# Les commits déjà présents dans la base ne sont jamais revérifiés. Les commits de fusion
# (« Merge pull request #… ») sont écrits par GitHub : seuls ceux des développeurs sont vérifiés.
commits=$(git rev-list --no-merges "$head" "^$base")
while IFS= read -r commit; do
  [[ -n $commit ]] || continue
  check_subject "Commit $commit" "$(git show -s --format=%s "$commit")" "$commit_pattern"
done <<< "$commits"

if (( invalid )); then
  printf "Format attendu : feat(auth): ajouter la connexion LOOT-352\n" >&2
  exit 1
fi
