![License](https://img.shields.io/github/license/jardimdesoftware/edutrace)
![Last Commit](https://img.shields.io/github/last-commit/jardimdesoftware/edutrace)
![Top Languages](https://img.shields.io/github/languages/top/jardimdesoftware/edutrace)
![Repo Size](https://img.shields.io/github/repo-size/jardimdesoftware/edutrace)
![Contributors](https://img.shields.io/github/contributors/jardimdesoftware/edutrace)
![Open Issues](https://img.shields.io/github/issues/jardimdesoftware/edutrace)
![Open PRs](https://img.shields.io/github/issues-pr/jardimdesoftware/edutrace)
![Forks](https://img.shields.io/github/forks/jardimdesoftware/edutrace)
![Stars](https://img.shields.io/github/stars/jardimdesoftware/edutrace)
![Coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/jardimdesoftware/edutrace/status/coverage.json)
![Branch Coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/jardimdesoftware/edutrace/status/branches.json)
![Front Coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/jardimdesoftware/edutrace/status/front-coverage.json)
![Front Branch Coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/jardimdesoftware/edutrace/status/front-branches.json)
[![PR Checks](https://github.com/jardimdesoftware/edutrace/actions/workflows/pr-checks.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/pr-checks.yml)
[![Backend Pipeline](https://github.com/jardimdesoftware/edutrace/actions/workflows/backend-pipeline.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/backend-pipeline.yml)
[![Frontend Pipeline](https://github.com/jardimdesoftware/edutrace/actions/workflows/frontend-pipeline.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/frontend-pipeline.yml)
[![Deploy OCI](https://github.com/jardimdesoftware/edutrace/actions/workflows/deploy-oci.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/deploy-oci.yml)
[![Publish Docker](https://github.com/jardimdesoftware/edutrace/actions/workflows/publish-docker.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/publish-docker.yml)
[![Semgrep](https://github.com/jardimdesoftware/edutrace/actions/workflows/semgrep.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/semgrep.yml)
[![OWASP ZAP](https://github.com/jardimdesoftware/edutrace/actions/workflows/owasp-zap.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/owasp-zap.yml)
[![k6 Production](https://github.com/jardimdesoftware/edutrace/actions/workflows/k6-production.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/k6-production.yml)
[![k6 Capacity Production](https://github.com/jardimdesoftware/edutrace/actions/workflows/k6-capacity-production.yml/badge.svg)](https://github.com/jardimdesoftware/edutrace/actions/workflows/k6-capacity-production.yml)

# Edutrace - Prontuário Eletrônico para Estudantes NEE

Sistema web para gerenciar prontuários eletrônicos de estudantes com necessidades educacionais específicas, permitindo o registro de informações acadêmicas, de saúde, crises e desempenho, com segurança, acessibilidade e suporte personalizado.

Acesse agora pelo [Link](https://edutrace.ruancarvalho.me/)

## Tecnologias Utilizadas
- **Front-end:** Next.js e estilizado com Tailwind CSS
- **Back-end:** NestJS, utilizando Prisma ORM para interação com o banco de dados
- **Banco de Dados:** PostgreSQL

![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)  ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwind-css&logoColor=white) ![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white) ![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white) ![PostgreSql](https://img.shields.io/badge/postgresql-4169e1?style=for-the-badge&logo=postgresql&logoColor=white)


## Equipe

| Nome | Função |
| --- | --- |
| Guilherme Lyare | Dev Front-end e DevSecOps |
| João Bosco | PO (Product Owner), UX/UI e Dev Front-end |
| Luiz Carlos | Dev Back-end e DevSecOps |
| Ruan da Silva Carvalho | Dev Full-stack e QA |
| Valéria Cristina Galindo de Lima | QA e DevSecOps |

As responsabilidades de cada papel estão na [Wiki](https://github.com/jardimdesoftware/edutrace/wiki).

## Documentação e Wiki
Páginas da [Wiki do projeto](https://github.com/jardimdesoftware/edutrace/wiki):

- [Guia de execução](https://github.com/jardimdesoftware/edutrace/wiki/Guia-de-Execução-e-Configuração-com-Docker-e-Docker-Compose)
- [Variáveis de Ambiente](https://github.com/jardimdesoftware/edutrace/wiki/Variáveis-de-Ambiente)
- [Arquitetura](https://github.com/jardimdesoftware/edutrace/wiki/Documento-de-Arquitetura-de-Desenvolvimento)
- [Perfis e Permissões](https://github.com/jardimdesoftware/edutrace/wiki/Perfis-e-Permissões)
- [CI/CD e Deploy](https://github.com/jardimdesoftware/edutrace/wiki/CI-CD-e-Deploy)
- [Documento de Visão](https://github.com/jardimdesoftware/edutrace/wiki/Documento-de-Visão) e [Documento de Requisitos](https://github.com/jardimdesoftware/edutrace/wiki/Documento-de-Requisitos-(User-Stories))
- [CHANGELOG](https://github.com/jardimdesoftware/edutrace/blob/status/CHANGELOG.md), [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md) e [CODEOWNERS](.github/CODEOWNERS)


## Como rodar

Caminho com Docker Compose (desenvolvimento), na raiz do repositório:

```bash
cp .env.development.example .env.development
# edite: POSTGRES_PASSWORD (e a mesma senha em DATABASE_URL), SECRET_KEY (32+ caracteres),
# ADMIN_EMAIL, ADMIN_CPF (CPF válido) e ADMIN_PASSWORD
docker compose --env-file .env.development -f docker-compose-dev.yml up --build -d
docker logs nest-backend | grep "successfully started"   # migrations e seed levam alguns minutos
```

O front fica em `http://localhost:${PORT_MACHINE_FRONTEND}` (qualquer porta livre do host) e a API em `http://localhost:${PORT_MACHINE_BACKEND}`. Todas as variáveis e o passo a passo estão no [Guia de execução](https://github.com/jardimdesoftware/edutrace/wiki/Guia-de-Execução-e-Configuração-com-Docker-e-Docker-Compose).

## Segurança

- O OWASP ZAP executa um baseline DAST semanalmente ou por acionamento manual.
- Os cabeçalhos de segurança do frontend (CSP, HSTS, COOP, CORP e outros) e as decisões aceitas do ZAP estão em `front/next.config.ts` (cabeçalhos), `front/src/proxy.ts` (CSP com nonce) e `.zap/rules.tsv` (decisões do ZAP). O que depende do nginx do host está em [`docs/security/reverse-proxy.md`](docs/security/reverse-proxy.md).
- As imagens publicadas no GHCR são construídas com SBOM e proveniência mínima (`provenance: mode=min`).
- O workflow `publish-docker.yml`, acionado manualmente, gera SBOMs CycloneDX do backend e do frontend como artefatos por 90 dias.

## Qualidade

- **Meta de cobertura: 90%.** O PR só passa se o backend (Jest, `coverageThreshold` em `back/package.json`) tiver pelo menos 90% de linhas, statements, funções e branches, e se o frontend (`npm test`, em `front/package.json`) tiver pelo menos 90% de linhas, funções e branches. Abaixo disso o `pr-checks` reprova.
- **Valores medidos hoje** (09/12/2026): backend 96,6% de linhas e 91,4% de branches; frontend 99,5% de linhas e 98,8% de branches. Os badges acima são atualizados a cada release na branch `status`.
- **Escopo da medição do front.** O runner de testes do Node só mede os arquivos que os testes importam. A cobertura do front cobre `utils`, `services`, `lib` e a lógica do middleware, e não os componentes de tela, que não têm teste automatizado.
- Para ler o resultado localmente: `cd back && npm test -- --coverage` mostra a tabela por arquivo e `coverage/lcov-report/index.html` traz o detalhe por linha; `cd front && npm test` imprime a tabela ao final.

## Weekly
Acesse nossa weekly no [Canva](https://canva.link/ig3m8fzockzm8yh).
