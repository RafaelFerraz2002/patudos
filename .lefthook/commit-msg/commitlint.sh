#!/bin/sh
# O Git passa o ficheiro da mensagem em $1 (COMMIT_EDITMSG num commit, MERGE_MSG num merge).
# Um script recebe-o intacto; o {1} do lefthook partia caminhos com espaços ou & (cópias de
# trabalho em «Rich baby/Lost&Found»).
exec pnpm exec commitlint --edit "$1"
