# Análise do gargalo de capacidade — k6, 10 e 11/11/2026

Os relatórios [de 10/11](RELATORIO-K6-2026-11-10.md) e [de 11/11](RELATORIO-K6-CAPACIDADE-2026-11-11.md) mostram que a latência passa de 750 ms entre 100 e 150 usuários virtuais, sem nenhuma falha. Este documento diz onde o tempo está sendo gasto, o que ainda é hipótese e o que fazer a respeito.

## O que os números dizem

Dados brutos em `k6-capacity-levels-42951768161/` e `k6-capacity-run-42950152812/`.

| Medida | Patamares (50 a 200 VUs) | Rampa (10 a 200 VUs) |
|---|---:|---:|
| Requisições | 10.726 | 11.498 |
| Vazão | 110,6 req/s | 87,8 req/s |
| Latência média (`http_req_duration`) | 474,4 ms | 395,6 ms |
| Espera pelo servidor (`http_req_waiting`) | 472,9 ms | 385,6 ms |
| Conexão TCP (`http_req_connecting`) | 0,09 ms | 0,28 ms |
| Handshake TLS | 2,1 ms | 0,37 ms |
| Recebimento da resposta (`http_req_receiving`) | 1,5 ms | 9,9 ms |
| Falhas | 0% | 0% |

Com 10 usuários virtuais (10/11) a latência p95 era de **24 ms**. Por patamar, o p95 foi 320 ms (50), 495 ms (100), 965 ms (150) e 1.100 ms (200).

Três leituras seguem direto desses números:

1. **O tempo está na espera pelo servidor.** `http_req_waiting` é 99,7% da latência média. Conexão, TLS e recebimento somam poucos milissegundos, então o gargalo não é a rede, o TLS nem a banda: cada resposta tem cerca de 15,9 KB (170 MB em 10.726 requisições), o que a 110 req/s dá menos de 2 MB/s.
2. **É fila, não erro.** A latência cresce com a concorrência enquanto a vazão para de subir e nada falha. É o comportamento de um recurso saturado, com as requisições esperando a vez.
3. **O back e o banco ficam de fora.** O cenário só chama `/` e `/login`. Sem cookie de sessão, o middleware do front responde direto (`renderPage`) e não consulta a API.

## O que mudou nas páginas testadas

Até 03/10/2026, `/` e `/login` eram pré-renderizadas e saíam com `Cache-Control: s-maxage=31536000` (veja `docs/security/evidence/2026-09-30/zap/edutrace-zap.json`). Com o CSP de nonce por resposta, o middleware gera um nonce novo a cada requisição e o layout o lê dos cabeçalhos, então **toda rota do front passou a ser renderizada no servidor a cada requisição** (`ƒ Dynamic` no `next build`; `Cache-Control: private, no-cache, no-store`). Os testes de 10 e 11/11 mediram essa versão.

## Medição independente

Para dar um número a essa hipótese, o build de produção do front (`output: standalone`, um único processo Node, como no Docker) foi medido com o `autocannon`, em uma máquina de desenvolvimento de 4 vCPU. É uma ordem de grandeza, não a capacidade da VM de produção.

| Alvo | Conexões | Vazão | Latência média |
|---|---:|---:|---:|
| `/login` | 10 | 325 req/s | 30 ms |
| `/login` | 50 | 412 req/s | 120 ms |
| `/login` | 100 | 478 req/s | 207 ms |
| `/icon.png` (arquivo estático) | 100 | 7.534 req/s | 13 ms |

Dois pontos: a resposta de `/login` tem 15 KB, a mesma ordem do que o k6 recebeu; e a vazão **estabiliza** enquanto a latência cresce com a concorrência. Servir a página custa cerca de 15 vezes mais que servir um arquivo estático (≈2,1 ms contra ≈0,13 ms por requisição), e é esse trabalho de renderização que ocupa o processo.

## Hipótese principal

**O processo Node do front fica saturado de CPU ao renderizar as páginas públicas.** A vazão média nos patamares foi de 110 req/s. Como essa média inclui os patamares menos carregados, o teto real é igual ou maior, e o custo é de **no máximo uns 9 ms de CPU por requisição**, contra ≈2 ms na máquina de desenvolvimento. É coerente com uma VM de CPU bem mais lenta por núcleo, mas isso é inferência: o k6 só registra a vazão do teste inteiro, não a de cada patamar.

**Não foi medido:** o tamanho da VM (vCPU e memória), o uso de CPU do container `next-frontend` durante o teste e a configuração do nginx. Nada disso está documentado ou foi coletado nas execuções.

O que derrubaria a hipótese: se, durante 150 usuários virtuais, o `next-frontend` ficar bem abaixo de 100% de um núcleo, o limite está em outro lugar (por exemplo, no nginx ou em limite de conexões) e as ações abaixo mudam.

## O que fazer, em ordem

1. **Confirmar (menos de uma hora).** Repetir o k6 de capacidade com `docker stats next-frontend` e `nproc` na VM, e registrar `$upstream_response_time` no nginx. Se o front for o gargalo, o CPU do container encosta em 100% por núcleo exatamente na faixa de 100 a 150 usuários.
2. **Medir a renderização por rota.** A stack de `observability/` cobre a API; o front ainda não está instrumentado. Adicionar o `instrumentation.ts` do Next com OpenTelemetry mostra o tempo de renderização de cada página e dispensa suposição.
3. **Escalar o front na horizontal.** Duas ou mais réplicas de `next-app` atrás do nginx dobram o teto se a VM tiver núcleos livres: é mudança de configuração (tirar o `container_name` do serviço, declarar o upstream no nginx), sem alterar código. Depende do item 1 para saber se há CPU sobrando.
4. **Perfilar a renderização.** `node --cpu-prof` no `/login` aponta o que consome os ≈2 ms por requisição (componentes do gov.br, scripts de terceiros, fontes). Reduzir isso aumenta o teto sem custo de infraestrutura.
5. **Cache das páginas públicas só com decisão de segurança.** O nonce por resposta impede cachear `/` e `/login`. Voltar ao cache exigiria uma CSP baseada em hash para essas rotas, o que enfraquece a política. Não recomendado antes dos itens 1 a 4.
6. **Proteger do pico.** `limit_req` no nginx nas rotas públicas evita que um pico derrube o serviço. Não aumenta a capacidade.

## Isso precisa ser corrigido?

Depende de um número que o projeto ainda não declarou. O requisito não funcional de desempenho (2.3.4, nos [requisitos](https://github.com/jardimdesoftware/edutrace/wiki/Documento-de-Requisitos-(User-Stories))) pede "estabilidade com múltiplos acessos simultâneos durante horários de pico escolar", sem quantificar. O que o k6 mostra é que, até 100 usuários virtuais batendo continuamente nas páginas públicas, o p95 fica abaixo de 500 ms, e que acima de 150 o sistema degrada sem cair. Usuários virtuais sem tempo de espera são muito mais agressivos que pessoas reais; por isso a decisão de investir nos itens 3 a 5 deve partir de uma meta como "N usuários simultâneos com p95 abaixo de 750 ms", definida a partir do uso previsto do campus.
