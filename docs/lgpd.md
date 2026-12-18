# Privacidade e LGPD

Este documento descreve os dados pessoais que o EduTrace trata, os controles que o sistema já aplica e as decisões que ainda cabem à instituição. É documentação técnica, escrita a partir do código. Não é parecer jurídico, e os pontos marcados como **decisão do controlador** precisam ser confirmados pelo encarregado e pelo jurídico da instituição.

Estado do código descrito: dezembro de 2026, versão 1.65.

## 1. Papéis

| Papel (LGPD) | Quem | Situação |
|---|---|---|
| Controlador | A instituição responsável pelo sistema. O Termo de Consentimento exibido no cadastro identifica o IFPE, Campus Belo Jardim, como instituição proponente da pesquisa. | **Decisão do controlador:** formalizar quem responde como controlador pelos dados em produção. |
| Operadores | Oracle Cloud (hospedagem da VM), Google (login com conta Google), Microsoft (Clarity), provedor de SMTP (e-mails de ativação e recuperação de senha). | **Decisão do controlador:** conferir os contratos ou termos de cada um e se há transferência internacional (a auditoria da Unidade 2 localizou a VM em Ashburn, nos EUA). |
| Encarregado (DPO) | Não consta no repositório. | **Decisão do controlador:** indicar e publicar o contato. |

## 2. Quais dados são tratados

Levantado do `back/prisma/schema.prisma`.

| Categoria | Onde | Campos | Sensível (art. 5º, II)? |
|---|---|---|---|
| Identificação do usuário | `User` | nome, CPF, e-mail, matrícula, curso, papel de acesso | Não |
| Credenciais | `User` | hash da senha, tokens de ativação e de recuperação, `google_sub` | Não |
| Responsável externo | `User` | nome, telefone e CPF do gestor externo | Não |
| Triagem, anamnese, PEI, estudo de caso, plano de AEE | `Screening`, `Anamnesis`, `PeiEntry`, `CaseStudy`, `AeePlan` | formulários sobre saúde, desenvolvimento e vida escolar do estudante, inclusive se há diagnóstico | **Sim** (saúde) |
| Histórico dos formulários | `FormRevision`, `CommentEdits` | cada versão do formulário e das anotações, com o autor | **Sim** |
| Comentários e encaminhamentos | `Comments`, `AeeReferral`, `AeeAppointment` | anotações dos profissionais, nome do estudante, quem encaminhou, atendimentos | **Sim** |
| Auditoria | `AuditLog` | quem fez o quê e quando: nome e e-mail do autor, rota, IP, campos alterados | Não, mas identifica pessoas |
| Sessão | `Session` | identificador da sessão do usuário | Não |

O sistema trata dado de saúde de estudantes, que a LGPD classifica como sensível. Isso eleva o nível de cuidado exigido em todas as seções abaixo.

## 3. Finalidade e base legal

**Finalidade (o que o código faz):** registrar e acompanhar informações de saúde e educação de estudantes com necessidades educacionais específicas, para que a equipe de apoio (NAPNE, AEE, saúde e educação) planeje e registre o atendimento.

**Base legal: decisão do controlador.** O repositório não registra a base legal em produção. O que existe é o Termo de Consentimento (TCLE) do cadastro, que trata da participação na **pesquisa** de teste do protótipo (simulação em laboratório, gravação de tela e logs), não do tratamento dos prontuários dos estudantes. O controlador precisa decidir, com apoio jurídico, a hipótese aplicável ao tratamento do dado sensível dos estudantes (art. 11 da LGPD) e documentá-la aqui.

## 4. O que o sistema faz hoje pelos direitos do titular (art. 18)

| Direito | O que existe no sistema | Lacuna |
|---|---|---|
| Acesso e correção | O usuário consulta o próprio perfil (`GET /auth/profile`) e troca o próprio e-mail e a senha (`PATCH /auth/me`). Corrigir nome, CPF e demais dados cadastrais é feito pelo administrador (`PATCH /users/:email`). O estudante só lê o próprio registro (regra de propriedade nos services). | Não há canal formal para o titular pedir uma cópia ou a correção de um prontuário. |
| Eliminação | Só o administrador exclui uma conta (`DELETE /users/:id`, que exige a senha dele). A exclusão marca o usuário por **7 dias**, sem acesso, e o administrador pode restaurá-lo; depois disso, quem **não tem nenhum registro** é apagado de vez e quem tem registro é **desativado e guardado sem prazo** (`purgeExpired`, `USER_DELETION_GRACE_DAYS`). | A retenção de quem tem registro não tem prazo nem critério de descarte (seção 5). |
| Portabilidade | Profissionais exportam relatórios do estudante; o administrador exporta a trilha de auditoria. | Não há exportação feita pelo próprio titular. |
| Informação sobre o tratamento | O Termo de Consentimento explica a pesquisa. | Não há aviso de privacidade público descrevendo o tratamento em produção. |

## 5. Retenção

| Dado | O que acontece hoje | Pendência |
|---|---|---|
| Conta sem registros | Apagada após 7 dias da exclusão. | Nenhuma. |
| Conta com registros | Desativada e mantida **sem prazo**. | **Decisão do controlador:** prazo e critério de descarte do prontuário. |
| Trilha de auditoria | **Só aceita inserção**: um gatilho do banco (migração `20261123200000`) recusa UPDATE, DELETE e TRUNCATE. Não tem chave estrangeira para `User`, então sobrevive à exclusão da conta. Guarda nome, e-mail e IP do autor. | **Decisão do controlador:** prazo de guarda do log e o que fazer com os dados pessoais do autor depois dele. Hoje apagar exige mexer no gatilho. |
| Sessão | O token da sessão expira em 1 hora. | Nenhuma. |
| Traces e métricas | Tempo: 7 dias. Prometheus: 15 dias. Nada de dado pessoal chega a eles (seção 6). | Nenhuma. |
| Logs dos containers (Loki) | Retenção padrão do Loki. | Definir o prazo. |
| Log de acesso do nginx do host | Não está no repositório. As rotas da API levam o e-mail do estudante no caminho (`/students/:email`, `/screenings/:email`, `/anamnesis/:email`), então o log de acesso do nginx registra esse e-mail. | **A verificar na VM:** rotação e retenção do log, e quem pode lê-lo. |

## 6. Controles de segurança (art. 46)

| Controle | Onde está |
|---|---|
| Acesso por perfil: seis papéis (administrador, estudante/família, educação, saúde, NAPNE, professor de AEE) com matriz por rota e regra de propriedade nos services. | `back/src/constants.ts`, wiki: Perfis e Permissões |
| Cookie de sessão `__Host-edutrace_session`, `HttpOnly`, `Secure`, sem `Domain`. Sessão única. | `back/src/common/session-cookie.ts` |
| Senha: bloqueio após tentativas, recusa de senhas comuns ou vazadas, troca obrigatória no primeiro acesso. | `back/src/auth` |
| CSP com nonce e `strict-dynamic`, HSTS, `X-Frame-Options`, `Permissions-Policy`, `nosniff`, COOP e CORP. | `front/next.config.ts`, `front/src/proxy.ts` |
| Proteção contra CSRF e limite de tentativas nas rotas de autenticação. | `back/src/common/csrf-protection.ts`, throttler |
| **Trilha de auditoria** (1.64.0): quem criou, alterou, excluiu, baixou ou consultou o log. Para as tabelas clínicas e pedagógicas, o log guarda **só quais campos mudaram**, não o conteúdo; senhas e tokens nunca entram; CPF sai mascarado. Só o administrador lê. | `back/src/audit-logs/` |
| CPF mascarado nas respostas de usuários, nos relatórios e no log de auditoria. | `back/src/common/mask-cpf.ts` |
| Telas do estudante com **só o `id` numérico na URL**, porque o Clarity registra o endereço de cada página. A página de definição de senha, que leva o token, fica fora do Clarity. Texto da página mascarado (`data-clarity-mask`). | `front/src/utils/estudanteDaUrl.ts`, `front/src/utils/clarity.ts` |
| **Telemetria sem dado pessoal:** os spans e métricas usam o padrão da rota; e-mail, CPF e token viram `[email]`, `[cpf]` e `[token]`; a query string, o IP, o User-Agent e os cabeçalhos não são exportados. Verificado com requisições reais. | `back/src/telemetry/redaction.ts`, `observability/README.md` |
| Segredos fora do repositório (`.env` não versionado), imagens sem `.env`, containers sem root e com `no-new-privileges`. | `.github/workflows/pr-checks.yml` |
| Varredura contínua: Semgrep, CodeQL, OWASP ZAP semanal com regras `FAIL`, Trivy com `exit-code: 1` antes da publicação, Dependabot, `npm audit`. | `.github/workflows/`, `.zap/rules.tsv` |
| TLS e HSTS no domínio de produção, com certificado Let's Encrypt. | nginx do host, `docs/security/reverse-proxy.md` |

## 7. Compartilhamento com terceiros

| Terceiro | O que recebe | Observação |
|---|---|---|
| Google (Identity Services) | Token de identidade no login com a conta Google. | Só em quem usa o login Google. |
| Microsoft Clarity | Gravação de interação e endereço de cada página visitada. | Carrega em todas as páginas, exceto `/definir-senha`. Se `CLARITY_PROJECT_ID` não for definido, o código usa um projeto padrão; para desligar, use o valor `off`. **Decisão do controlador:** manter ou não o Clarity num sistema com dado de saúde, e em que páginas. |
| Provedor de SMTP | Nome e e-mail do destinatário e o link de ativação ou de recuperação. | |
| Oracle Cloud | Toda a base de dados e os containers. Segundo a auditoria da Unidade 2, a VM fica em Ashburn (EUA). | Possível transferência internacional (art. 33), a confirmar pela região contratada. |

## 8. Incidente de segurança (art. 48)

Quem detectar um incidente envolvendo dado pessoal segue estes passos. O prazo e o formato de comunicação à ANPD vêm da regulamentação vigente (a Resolução CD/ANPD nº 15/2024 fixa três dias úteis; conferir se continua em vigor).

1. **Conter.** Desativar a conta ou o acesso afetado; trocar `SECRET_KEY` se houver suspeita de vazamento do segredo de sessão (isso encerra todas as sessões).
2. **Preservar a evidência.** A trilha de auditoria só aceita inserção e mostra quem acessou ou baixou o quê; exportar o intervalo afetado (`GET /audit-logs/export`).
3. **Avaliar.** Quais titulares, quais dados (há dado sensível?), se houve acesso indevido, e o risco aos titulares.
4. **Comunicar** o encarregado e o controlador, que decidem a comunicação à ANPD e aos titulares.
5. **Corrigir e registrar** a causa, com issue e PR; relatos de vulnerabilidade chegam pelo canal privado do `SECURITY.md`.

## 9. Pendências para o controlador

- [ ] Indicar o encarregado e publicar o canal do titular.
- [ ] Definir e registrar a base legal do tratamento do dado sensível dos estudantes.
- [ ] Elaborar o relatório de impacto à proteção de dados pessoais (RIPD, art. 38), recomendável por tratar dado de saúde.
- [ ] Definir o prazo de retenção do prontuário e da trilha de auditoria, e o procedimento de descarte.
- [ ] Publicar um aviso de privacidade para o uso em produção, separado do TCLE da pesquisa.
- [ ] Decidir sobre o Microsoft Clarity e sobre a transferência internacional (OCI, Google, Microsoft).
- [ ] Gravar o aceite do termo no cadastro: hoje o checkbox só libera o botão de cadastro e nada é registrado.
- [ ] Conferir na VM a rotação e a retenção do log de acesso do nginx.
