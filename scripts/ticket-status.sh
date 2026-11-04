#!/usr/bin/env bash
# Muda o estado de um ticket no Project «Patudos» (GitHub Projects #5).
# Uso: scripts/ticket-status.sh <nr-do-issue> "Backlog|Pronto|Em curso|Em revisão|Feito"
set -euo pipefail

PROJECT_NUMBER=5
PROJECT_ID=PVT_kwHOBN7vb84BqGT6
STATUS_FIELD=PVTSSF_lAHOBN7vb84BqGT6zhoe64A

nr="${1:?nr do issue}"
estado="${2:?estado}"

case "$estado" in
  "Backlog") option=05221bbb ;;
  "Pronto") option=36caaa4e ;;
  "Em curso") option=2c3e255c ;;
  "Em revisão") option=05dd350b ;;
  "Feito") option=90efa881 ;;
  *) echo "Estado desconhecido: $estado" >&2; exit 1 ;;
esac

item=$(gh api graphql \
  -f query="{repository(owner:\"RafaelFerraz2002\",name:\"patudos\"){issue(number:$nr){projectItems(first:10){nodes{id project{number}}}}}}" \
  --jq ".data.repository.issue.projectItems.nodes[] | select(.project.number==$PROJECT_NUMBER) | .id")

if [ -z "$item" ]; then
  item=$(gh project item-add "$PROJECT_NUMBER" --owner RafaelFerraz2002 \
    --url "https://github.com/RafaelFerraz2002/patudos/issues/$nr" --format json --jq .id)
fi

gh project item-edit --project-id "$PROJECT_ID" --id "$item" \
  --field-id "$STATUS_FIELD" --single-select-option-id "$option" >/dev/null
echo "#$nr → $estado"
