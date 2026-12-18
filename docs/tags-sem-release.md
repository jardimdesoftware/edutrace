# Tags de versão sem release

Em 18/12/2026, 8 das 225 tags de versão do repositório não têm release publicada. Este documento explica por que isso acontece, lista as tags e diz como tratá-las sem quebrar a esteira.

## Por que a tag fica sem release

O `backend-pipeline.yml` e o `frontend-pipeline.yml` reservam a versão logo no início, no job `prepare-tag`: a tag `X.Y.Z` é criada no commit do merge antes dos testes, do build e do scan do Trivy. A release só nasce no fim, no job `create-release`. Se qualquer etapa do meio falhar, a tag continua lá, sem release e sem imagem, e a próxima execução calcula a versão a partir da **maior tag** (`release-version.sh`). Por isso o número é pulado.

A reserva antecipada é de propósito: o back e o front de um mesmo merge rodam em esteiras separadas, e `version_for_commit` faz as duas saírem com a mesma versão, porque a segunda encontra a tag que a primeira reservou.

## Tags sem release

Obtidas com `.github/scripts/tags-sem-release.sh`:

| Tag | Commit |
|---|---|
| 1.36.9 | `5c5d273c684e7e8f5512f859e1f94951261a25f8` |
| 1.50.2 | `a8b4ab9c8ca6e6442e3e1ff03ac9c617b8c861f3` |
| 1.61.11 | `f9c299ccab30808cc9c99cb3bea207e0d6a4f508` |
| 1.61.12 | `b62411eadc77ff38cb5052361d239005c88e54ff` |
| 1.61.13 | `087303f899c0fe4f4b16894155d8ada472a916b6` |
| 1.64.3 | `2d42d63e7ff3f800697399839f29e244a53e5191` |
| 1.64.4 | `4f9f54dda9790bda0da7672f46b173aeb2884997` |
| 1.65.0 | `d6cd97fbd136ea24984b7a52d51385ba5f567201` |

O que está comprovado: nenhuma delas tem release no GitHub. Que nenhuma tem imagem no GHCR é o que a auditoria da Unidade 2 informa (manifest ausente); não foi reconferido aqui.

## Como listar e tratar

```sh
.github/scripts/tags-sem-release.sh              # só lê; imprime tag e SHA
```

O script não apaga nada. Para cada tag, antes de remover:

1. Confira em Actions que nenhum `backend-pipeline` ou `frontend-pipeline` está em andamento para o commit dela. Os dois pipelines de um mesmo merge dividem a tag: se uma esteira a apagasse enquanto a outra ainda vai criar a release, o `gh release create` recriaria a tag no HEAD da branch padrão, em outro commit.
2. Guarde o SHA da tabela. Ele recria a tag, se for preciso:

```sh
gh api -X DELETE repos/jardimdesoftware/edutrace/git/refs/tags/<tag>
gh api repos/jardimdesoftware/edutrace/git/refs -f ref=refs/tags/<tag> -f sha=<sha>
```

Apagar uma tag órfã não reaproveita o número: a próxima versão parte da maior tag existente, e todas as 8 estão abaixo da maior (a última release é a 1.65.2).

## Por que a esteira não apaga a tag sozinha

Foi considerado e descartado por enquanto. Um passo de limpeza no fim de cada pipeline, com `if: failure()`, teria que saber se a outra esteira do mesmo merge ainda está rodando ou já criou a release. Sem isso, ele pode apagar a tag que a outra esteira precisa. Resolver exige coordenar as duas esteiras (por exemplo, um job único de limpeza disparado quando as duas terminam) e não pode ser validado fora do GitHub Actions. A alternativa adotada é detectar e limpar com o script, a critério de quem mantém as releases.
