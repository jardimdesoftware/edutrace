import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace';
import {
  RedactingSpanExporter,
  redactAttributes,
  redactSpan,
  redactText,
} from 'src/telemetry/redaction';

describe('redactText', () => {
  it('should replace an e-mail in plain text', () => {
    expect(redactText('falha para joao.silva@ifpe.edu.br no cadastro')).toBe(
      'falha para [email] no cadastro',
    );
  });

  it('should replace a percent-encoded e-mail from a request path', () => {
    expect(redactText('/screenings/ana.souza%40ifpe.edu.br/v2')).toBe(
      '/screenings/[email]/v2',
    );
  });

  it('should replace every e-mail in the same text', () => {
    expect(redactText('a@x.com e b@y.org')).toBe('[email] e [email]');
  });

  it('should replace a CPF with or without punctuation', () => {
    expect(redactText('cpf 123.456.789-09')).toBe('cpf [cpf]');
    expect(redactText('cpf 12345678909')).toBe('cpf [cpf]');
  });

  it('should replace a JWT such as the session cookie', () => {
    expect(
      redactText('sessao eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura-123'),
    ).toBe('sessao [token]');
  });

  it('should keep text that identifies no one', () => {
    expect(redactText('GET /students/:email')).toBe('GET /students/:email');
    expect(redactText('SELECT * FROM "User" WHERE "id" = $1')).toBe(
      'SELECT * FROM "User" WHERE "id" = $1',
    );
  });
});

describe('redactAttributes', () => {
  it('should drop the attributes that point to the user or the machine', () => {
    const resultado = redactAttributes({
      'client.address': '203.0.113.9',
      'client.port': 51234,
      'network.peer.address': '10.0.0.5',
      'network.peer.port': 4000,
      'net.peer.ip': '10.0.0.5',
      'http.client_ip': '203.0.113.9',
      'user_agent.original': 'Mozilla/5.0',
      'http.user_agent': 'Mozilla/5.0',
      'http.request.method': 'GET',
    });

    expect(resultado).toEqual({ 'http.request.method': 'GET' });
  });

  it('should drop headers, bodies, end-user ids and query parameters', () => {
    const resultado = redactAttributes({
      'http.request.header.cookie': ['__Host-edutrace_session=abc'],
      'http.request.header.authorization': 'Bearer abc',
      'http.response.header.set-cookie': 'x=1',
      'http.request.body': '{"password":"x"}',
      'db.query.parameter.1': 'maria@ifpe.edu.br',
      'enduser.id': '42',
      'http.route': '/students/:email',
    });

    expect(resultado).toEqual({ 'http.route': '/students/:email' });
  });

  it('should drop the query string from the address attributes', () => {
    const resultado = redactAttributes({
      'url.full': '/students/x?token=SEGREDO&cpf=123',
      'url.path': '/students/x?token=SEGREDO',
      'http.url': 'https://api.exemplo/a?b=1#frag',
      'http.target': '/a?b=1',
    });

    expect(resultado).toEqual({
      'url.full': '/students/x',
      'url.path': '/students/x',
      'http.url': 'https://api.exemplo/a',
      'http.target': '/a',
    });
  });

  it('should hide the whole url.query attribute', () => {
    expect(redactAttributes({ 'url.query': 'token=SEGREDO' })).toEqual({
      'url.query': '[removido]',
    });
  });

  it('should replace the e-mail inside the path', () => {
    expect(
      redactAttributes({ 'url.path': '/students/joao.silva@ifpe.edu.br' }),
    ).toEqual({ 'url.path': '/students/[email]' });
  });

  it('should filter string items of an array and keep the rest', () => {
    const resultado = redactAttributes({
      destinatarios: ['a@x.com', 'texto', 3, true],
    });

    expect(resultado).toEqual({ destinatarios: ['[email]', 'texto', 3, true] });
  });

  it('should keep numbers and booleans and skip undefined values', () => {
    const resultado = redactAttributes({
      'http.response.status_code': 401,
      'http.retry': false,
      vazio: undefined,
    });

    expect(resultado).toEqual({
      'http.response.status_code': 401,
      'http.retry': false,
    });
  });

  it('should accept missing attributes', () => {
    expect(redactAttributes(undefined)).toEqual({});
  });

  it('should keep the SQL text, which carries placeholders and no values', () => {
    const sql = 'SELECT "email" FROM "User" WHERE "email" = $1 LIMIT $2';

    expect(redactAttributes({ 'db.query.text': sql })).toEqual({
      'db.query.text': sql,
    });
  });
});

describe('redactSpan', () => {
  function criarSpan() {
    const exportador = new InMemorySpanExporter();
    const provider = new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter: exportador })],
    });
    const tracer = provider.getTracer('teste');

    const span = tracer.startSpan('GET /students/joao@ifpe.edu.br', {
      kind: SpanKind.SERVER,
      attributes: {
        'url.path': '/students/joao@ifpe.edu.br',
        'url.query': 'token=SEGREDO',
        'client.address': '203.0.113.9',
        'http.request.method': 'GET',
      },
    });
    span.addEvent('exception', {
      'exception.message': 'Estudante joao@ifpe.edu.br não encontrado',
      'client.address': '203.0.113.9',
    });
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: 'cpf 123.456.789-09 inválido',
    });
    span.end();

    return exportador.getFinishedSpans()[0];
  }

  it('should redact the name, attributes, events and status of a real SDK span', () => {
    const redigido = redactSpan(criarSpan());

    expect(redigido.name).toBe('GET /students/[email]');
    expect(redigido.attributes).toEqual({
      'url.path': '/students/[email]',
      'url.query': '[removido]',
      'http.request.method': 'GET',
    });
    expect(redigido.events[0].name).toBe('exception');
    expect(redigido.events[0].attributes).toEqual({
      'exception.message': 'Estudante [email] não encontrado',
    });
    expect(redigido.status).toEqual({
      code: SpanStatusCode.ERROR,
      message: 'cpf [cpf] inválido',
    });
  });

  it('should leave the original span untouched', () => {
    const original = criarSpan();

    redactSpan(original);

    expect(original.name).toBe('GET /students/joao@ifpe.edu.br');
    expect(original.attributes['client.address']).toBe('203.0.113.9');
    expect(original.status.message).toBe('cpf 123.456.789-09 inválido');
  });

  it('should still expose what the OTLP exporter reads from the span', () => {
    const original = criarSpan();
    const redigido = redactSpan(original);

    expect(redigido.spanContext().traceId).toBe(original.spanContext().traceId);
    expect(redigido.kind).toBe(SpanKind.SERVER);
    expect(redigido.startTime).toEqual(original.startTime);
    expect(redigido.resource).toBe(original.resource);
    expect(redigido.instrumentationScope.name).toBe('teste');
  });

  it('should redact link attributes and keep a status without message', () => {
    const base = criarSpan();
    const span = {
      name: 'a',
      attributes: {},
      events: [],
      links: [
        {
          context: base.spanContext(),
          attributes: { 'client.address': '1.2.3.4', origem: 'x@y.com' },
        },
      ],
      status: { code: SpanStatusCode.OK },
    } as unknown as ReadableSpan;

    const redigido = redactSpan(span);

    expect(redigido.links[0].attributes).toEqual({ origem: '[email]' });
    expect(redigido.status).toEqual({ code: SpanStatusCode.OK });
  });
});

describe('RedactingSpanExporter', () => {
  function criarDestino(): jest.Mocked<SpanExporter> {
    return {
      export: jest.fn(),
      shutdown: jest.fn().mockResolvedValue(undefined),
      forceFlush: jest.fn().mockResolvedValue(undefined),
    };
  }

  function spanSimples(): ReadableSpan {
    return {
      name: 'GET /students/ana@ifpe.edu.br',
      attributes: { 'client.address': '1.2.3.4' },
      events: [],
      links: [],
      status: { code: SpanStatusCode.UNSET },
    } as unknown as ReadableSpan;
  }

  it('should hand the redacted spans to the real exporter', () => {
    const destino = criarDestino();
    const retorno = jest.fn();

    new RedactingSpanExporter(destino).export([spanSimples()], retorno);

    const [spans, callback] = destino.export.mock.calls[0];
    expect(spans).toHaveLength(1);
    expect(spans[0].name).toBe('GET /students/[email]');
    expect(spans[0].attributes).toEqual({});
    expect(callback).toBe(retorno);
  });

  it('should shut the real exporter down', async () => {
    const destino = criarDestino();

    await new RedactingSpanExporter(destino).shutdown();

    expect(destino.shutdown).toHaveBeenCalledTimes(1);
  });

  it('should flush the real exporter', async () => {
    const destino = criarDestino();

    await new RedactingSpanExporter(destino).forceFlush();

    expect(destino.forceFlush).toHaveBeenCalledTimes(1);
  });

  it('should resolve the flush when the real exporter has none', async () => {
    const destino: SpanExporter = {
      export: jest.fn(),
      shutdown: jest.fn().mockResolvedValue(undefined),
    };

    await expect(
      new RedactingSpanExporter(destino).forceFlush(),
    ).resolves.toBeUndefined();
  });
});
