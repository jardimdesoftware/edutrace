#!/usr/bin/env bash
# Lista as tags de versão X.Y.Z que não têm release publicada. É só leitura: não
# apaga nada, só imprime o que achou e os comandos para tratar cada tag.
#
# A esteira reserva a tag no início (job prepare-tag) e cria a release no fim
# (job create-release). Se os testes, o build ou o scan do Trivy falharem no
# meio, a tag fica sem release e o número é pulado; a próxima versão parte da
# maior tag. Veja docs/tags-sem-release.md.
#
# Uso: .github/scripts/tags-sem-release.sh [dono/repositório]
# Precisa do gh autenticado, com leitura do repositório.
set -euo pipefail

repo=${1:-${GITHUB_REPOSITORY:-jardimdesoftware/edutrace}}

tags=$(gh api "repos/$repo/git/matching-refs/tags" --paginate \
  --jq '.[] | select(.ref | test("^refs/tags/[0-9]+[.][0-9]+[.][0-9]+$")) | "\(.ref | sub("refs/tags/"; "")) \(.object.sha)"')
releases=$(gh api "repos/$repo/releases" --paginate --jq '.[].tag_name')

total=0
orfas=0

while read -r tag sha; do
  [ -n "$tag" ] || continue
  total=$((total + 1))
  if ! grep -qxF -- "$tag" <<< "$releases"; then
    orfas=$((orfas + 1))
    printf '%s %s\n' "$tag" "$sha"
  fi
done < <(sort -V <<< "$tags")

echo "---" >&2
echo "$orfas de $total tags de versão estão sem release em $repo." >&2

if [ "$orfas" -gt 0 ]; then
  cat >&2 <<'EOF'

Antes de apagar uma tag:
  1. Confira em Actions que nenhum backend-pipeline ou frontend-pipeline está em
     andamento para o commit dela. Os dois pipelines de um mesmo merge dividem a
     tag, e apagá-la no meio deixaria o create-release criá-la de novo, no HEAD
     da branch padrão.
  2. Guarde o SHA impresso acima: ele permite recriar a tag.

Apagar:   gh api -X DELETE repos/<repo>/git/refs/tags/<tag>
Recriar:  gh api repos/<repo>/git/refs -f ref=refs/tags/<tag> -f sha=<sha>
EOF
fi
