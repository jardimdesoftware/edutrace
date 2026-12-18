# Observabilidade

Métricas, logs e traces do EduTrace, com as configurações versionadas aqui. O compose é o `docker-compose-observability.yml`, na raiz.

```
back (NestJS) ──OTLP/HTTP──▶ otel-collector ──OTLP/gRPC──▶ tempo ──┐
                                   │                               │
                                   └──:8889 (métricas)──▶ prometheus ──┼──▶ grafana
                                                                   │
containers ──docker.sock──▶ promtail ──▶ loki ─────────────────────┘
```

| Serviço | Versão | Para quê | Porta no host |
|---|---|---|---|
| `otel-collector` | contrib 0.167.0 | recebe traces e métricas do back e remove dado pessoal | nenhuma |
| `tempo` | 2.10.11 | armazena os traces (7 dias) | nenhuma |
| `prometheus` | 3.15.0 | métricas de latência, erros e banco (15 dias) | `127.0.0.1:9090` |
| `loki` + `promtail` | 3.7.8 / 3.6.11 | logs dos containers do EduTrace | `127.0.0.1:3100` |
| `grafana` | 13.2.3 | dashboards, busca de traces e logs | `127.0.0.1:3000` |

Nenhum serviço fica exposto fora do host. O acesso ao Grafana e ao Prometheus é por túnel SSH.

## Como subir

```sh
# uma vez, no host
docker network create observability-net
docker network create management-net

# senha do administrador do Grafana, em um arquivo que não vai para o git
echo 'GF_SECURITY_ADMIN_PASSWORD=<senha forte>' > .env.observability
docker compose --env-file .env.observability -f docker-compose-observability.yml up -d
```

A rede da aplicação (`app_app-net`) precisa existir: ela nasce com o compose de produção, que sobe com `-p app`. Se o projeto tiver outro nome, ajuste `networks.app-net.name`.

Para ligar a telemetria no back, defina no `.env.production` e recrie só o back:

```sh
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
docker compose -p app --env-file .env.production -f docker-compose-prod.yml up -d --no-deps nest-app
```

Sem essa variável o SDK nem é criado e o back roda como antes. Para desligar de novo, esvazie a variável e recrie o container.

Fora do Docker (desenvolvimento), rode `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` com o back e use o coletor desta pasta.

## O que se vê no Grafana

O dashboard **EduTrace - API** (pasta EduTrace) já vem provisionado, com as datasources Prometheus, Loki e Tempo:

- requisições por segundo e latência p95 por rota, respostas por status e taxa de erros 5xx;
- tempo das consultas ao PostgreSQL e conexões do pool;
- traces recentes com erro (Tempo) e logs do back (Loki).

Em **Explore > Tempo**, a busca `{resource.service.name="edutrace-backend"}` lista os traces; cada span de uma requisição traz a rota, o status e, quando há banco, a consulta com placeholders (`$1`). A datasource do Tempo está configurada para abrir os logs do container do back no mesmo intervalo do trace (ainda não conferido no Grafana, veja "Não verificado").

## Privacidade

O EduTrace guarda dado de saúde e de atendimento educacional. Várias rotas levam o e-mail do estudante no caminho (`/students/:email`, `/screenings/:email`, `/anamnesis/:email`), então a telemetria nunca grava o caminho real. A proteção tem duas camadas, e a segunda só repete a primeira para o caso de uma instrumentação nova gravar algo que hoje não grava:

1. **No back** (`back/src/telemetry/redaction.ts`): todo span passa por um filtro antes de sair do processo. Os spans e as métricas usam o **padrão da rota** (`GET /students/:email`); e-mail, CPF e token JWT são trocados por `[email]`, `[cpf]` e `[token]` em qualquer texto; a query string some; IP do cliente, User-Agent, cabeçalhos (cookie de sessão, `Authorization`), corpo e parâmetros de consulta ao banco não são exportados.
2. **No coletor** (`otel-collector/config.yaml`): remove de novo esses atributos e apaga do recurso o comando do processo, o dono, o PID e os identificadores da máquina.

Chamadas de saída (Google, por exemplo) não são instrumentadas. O texto das consultas SQL é exportado com placeholders, sem os valores.

O que o filtro **não** reconhece: um dado pessoal fora do formato de e-mail, CPF ou token, como um nome dentro de uma mensagem de exceção. Por isso o acesso ao Grafana é restrito ao host e a retenção é curta.

## Verificação feita

Rodado no desenvolvimento, com os binários oficiais (sem Docker):

- `otelcol-contrib validate`, `promtool check config` e `promtail -check-syntax` passam com as configurações desta pasta; o Tempo sobe com a `tempo.yaml`.
- Back instrumentado, coletor, Tempo e Prometheus reais, com um PostgreSQL local: o coletor aceitou e entregou todos os spans, o Tempo devolveu os traces por rota e o Prometheus expôs `http_server_request_duration_seconds` por rota e status.
- Requisições com e-mail no caminho (puro e codificado), token e CPF na query, cookie de sessão, User-Agent e `X-Forwarded-For`: **nenhum desses valores existe nos traces gravados no Tempo nem nas métricas**. Sem o filtro, os mesmos valores aparecem.
- As 6 consultas PromQL do dashboard retornam dados.

**Não verificado:** a subida das imagens Docker e do `docker-compose-observability.yml` (sem daemon no ambiente de desenvolvimento), o carregamento do provisionamento e do dashboard no Grafana, o `tempo-init` com o volume e o Loki/Promtail em execução. Esses passos acontecem na primeira subida no host.

## Limites conhecidos

- O front (Next.js) não está instrumentado: os traces cobrem a API.
- Os logs do Loki não trazem o `trace_id`; a ligação do trace para os logs usa o container e o intervalo de tempo.
- Não há alertas configurados.
