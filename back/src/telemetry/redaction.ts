import type { Attributes, AttributeValue } from '@opentelemetry/api';
import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace';

// O EduTrace guarda dado de saúde e de atendimento educacional especializado, e
// várias rotas levam o e-mail do estudante no caminho (/students/:email,
// /screenings/:email, /anamnesis/:email...). Um span com o caminho cru mandaria
// esse e-mail para o Tempo e para o Grafana. Por isso todo span passa por este
// filtro antes de sair do processo: o que identifica uma pessoa não é exportado,
// seja qual for a instrumentação que o produziu.

const EMAIL = /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi;
const CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g;

const REMOVIDO = '[removido]';

// Atributos que apontam para o usuário ou para a máquina dele: endereço de IP
// (dado pessoal pela LGPD), user agent e identificação do usuário final.
const ATRIBUTOS_REMOVIDOS = new Set([
  'client.address',
  'client.port',
  'network.peer.address',
  'network.peer.port',
  'network.local.address',
  'network.local.port',
  'net.peer.ip',
  'net.peer.port',
  'net.host.ip',
  'net.sock.peer.addr',
  'net.sock.peer.port',
  'http.client_ip',
  'http.user_agent',
  'user_agent.original',
]);

// Cabeçalhos (cookie de sessão, Authorization), corpos e parâmetros de consulta
// ao banco podem carregar o dado que o filtro de texto não reconhece.
const PREFIXOS_REMOVIDOS = [
  'enduser.',
  'http.request.header.',
  'http.response.header.',
  'http.request.body',
  'http.response.body',
  'db.query.parameter.',
  'db.operation.parameter.',
];

// Atributos com o endereço da requisição: a query string some inteira, porque
// carrega tokens e filtros que não são reconhecíveis por padrão de texto.
const ATRIBUTOS_DE_URL = new Set([
  'url.full',
  'url.path',
  'http.url',
  'http.target',
]);

export function redactText(valor: string): string {
  return valor
    .replace(EMAIL, '[email]')
    .replace(JWT, '[token]')
    .replace(CPF, '[cpf]');
}

function redactUrl(valor: string): string {
  return redactText(valor.split(/[?#]/, 1)[0]);
}

function removido(chave: string): boolean {
  return (
    ATRIBUTOS_REMOVIDOS.has(chave) ||
    PREFIXOS_REMOVIDOS.some((prefixo) => chave.startsWith(prefixo))
  );
}

function redactValue(chave: string, valor: AttributeValue): AttributeValue {
  if (chave === 'url.query') {
    return REMOVIDO;
  }

  if (typeof valor === 'string') {
    return ATRIBUTOS_DE_URL.has(chave) ? redactUrl(valor) : redactText(valor);
  }

  if (Array.isArray(valor)) {
    const itens = valor as Array<string | number | boolean | null | undefined>;
    return itens.map((item) =>
      typeof item === 'string' ? redactText(item) : item,
    );
  }

  return valor;
}

export function redactAttributes(
  atributos: Attributes | undefined,
): Attributes {
  const resultado: Attributes = {};

  for (const [chave, valor] of Object.entries(atributos ?? {})) {
    if (removido(chave) || valor === undefined) {
      continue;
    }
    resultado[chave] = redactValue(chave, valor);
  }

  return resultado;
}

// O span original fica intacto: a visão devolve os campos filtrados e repassa o
// resto (contexto, tempos, recurso) sem copiar, para o exportador OTLP ler como
// lê qualquer ReadableSpan.
export function redactSpan(span: ReadableSpan): ReadableSpan {
  const eventos = span.events.map((evento) => ({
    ...evento,
    name: redactText(evento.name),
    attributes: redactAttributes(evento.attributes),
  }));
  const links = span.links.map((link) => ({
    ...link,
    attributes: redactAttributes(link.attributes),
  }));
  const status = span.status.message
    ? { ...span.status, message: redactText(span.status.message) }
    : span.status;

  const filtrados: Record<string | symbol, unknown> = {
    name: redactText(span.name),
    attributes: redactAttributes(span.attributes),
    events: eventos,
    links,
    status,
  };

  return new Proxy(span, {
    get(alvo, propriedade) {
      if (propriedade in filtrados) {
        return filtrados[propriedade];
      }

      const valor: unknown = Reflect.get(alvo, propriedade, alvo);
      if (typeof valor === 'function') {
        const metodo = valor as (...argumentos: unknown[]) => unknown;
        return (...argumentos: unknown[]) =>
          Reflect.apply(metodo, alvo, argumentos);
      }

      return valor;
    },
  });
}

export class RedactingSpanExporter implements SpanExporter {
  constructor(private readonly destino: SpanExporter) {}

  export(
    spans: ReadableSpan[],
    resultCallback: Parameters<SpanExporter['export']>[1],
  ): void {
    this.destino.export(spans.map(redactSpan), resultCallback);
  }

  shutdown(): Promise<void> {
    return this.destino.shutdown();
  }

  forceFlush(): Promise<void> {
    return this.destino.forceFlush?.() ?? Promise.resolve();
  }
}
