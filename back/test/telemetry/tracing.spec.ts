import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { NestInstrumentation } from '@opentelemetry/instrumentation-nestjs-core';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import { RedactingSpanExporter } from 'src/telemetry/redaction';
import {
  DEFAULT_SERVICE_NAME,
  createTelemetrySdk,
  isTelemetryEnabled,
  startTelemetry,
} from 'src/telemetry/tracing';

// Construir as instrumentações de verdade registra ganchos no módulo http do
// processo do Jest e afetaria os outros testes. O que se verifica aqui é a
// configuração que o back passa a cada uma.
jest.mock('@opentelemetry/sdk-node', () => ({
  NodeSDK: jest.fn().mockImplementation((configuracao: unknown) => ({
    configuracao,
    start: jest.fn(),
  })),
}));
jest.mock('@opentelemetry/instrumentation-http', () => ({
  HttpInstrumentation: jest.fn(),
}));
jest.mock('@opentelemetry/instrumentation-express', () => ({
  ExpressInstrumentation: jest.fn(),
  ExpressLayerType: {
    ROUTER: 'router',
    MIDDLEWARE: 'middleware',
    REQUEST_HANDLER: 'request_handler',
  },
}));
jest.mock('@opentelemetry/instrumentation-nestjs-core', () => ({
  NestInstrumentation: jest.fn(),
}));
jest.mock('@opentelemetry/instrumentation-pg', () => ({
  PgInstrumentation: jest.fn(),
}));
jest.mock('@opentelemetry/exporter-trace-otlp-http', () => ({
  OTLPTraceExporter: jest.fn(),
}));
jest.mock('@opentelemetry/exporter-metrics-otlp-http', () => ({
  OTLPMetricExporter: jest.fn(),
}));
jest.mock('@opentelemetry/sdk-metrics', () => ({
  PeriodicExportingMetricReader: jest.fn(),
}));
jest.mock('@opentelemetry/sdk-trace', () => ({
  BatchSpanProcessor: jest.fn(),
}));

const ENDPOINT = 'http://otel-collector:4318';

describe('isTelemetryEnabled', () => {
  it('should stay off without the collector address', () => {
    expect(isTelemetryEnabled({})).toBe(false);
  });

  it('should stay off when the address is blank', () => {
    expect(isTelemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: '   ' })).toBe(
      false,
    );
  });

  it('should turn on when the collector address is set', () => {
    expect(isTelemetryEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: ENDPOINT })).toBe(
      true,
    );
  });

  it('should never turn on in tests, even with the address inherited', () => {
    expect(
      isTelemetryEnabled({
        OTEL_EXPORTER_OTLP_ENDPOINT: ENDPOINT,
        NODE_ENV: 'test',
      }),
    ).toBe(false);
  });

  it('should respect the standard switch that disables the SDK', () => {
    expect(
      isTelemetryEnabled({
        OTEL_EXPORTER_OTLP_ENDPOINT: ENDPOINT,
        OTEL_SDK_DISABLED: 'true',
      }),
    ).toBe(false);
  });
});

describe('startTelemetry', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should not create the SDK when telemetry is off', () => {
    expect(startTelemetry({})).toBeUndefined();
    expect(NodeSDK).not.toHaveBeenCalled();
  });

  it('should create and start the SDK when telemetry is on', () => {
    const sdk = startTelemetry({ OTEL_EXPORTER_OTLP_ENDPOINT: ENDPOINT });

    expect(NodeSDK).toHaveBeenCalledTimes(1);
    expect(sdk?.start).toHaveBeenCalledTimes(1);
  });

  it('should read process.env when no environment is given', () => {
    const original = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;

    try {
      expect(startTelemetry()).toBeUndefined();
    } finally {
      if (original !== undefined) {
        process.env.OTEL_EXPORTER_OTLP_ENDPOINT = original;
      }
    }
  });
});

describe('createTelemetrySdk', () => {
  const env = { OTEL_EXPORTER_OTLP_ENDPOINT: ENDPOINT };

  function configuracao(ambiente: NodeJS.ProcessEnv = env) {
    createTelemetrySdk(ambiente);
    return (NodeSDK as unknown as jest.Mock).mock.calls.at(-1)[0] as {
      serviceName: string;
      spanProcessors: unknown[];
      metricReaders: unknown[];
      instrumentations: unknown[];
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should name the service edutrace-backend by default', () => {
    expect(configuracao().serviceName).toBe(DEFAULT_SERVICE_NAME);
    expect(DEFAULT_SERVICE_NAME).toBe('edutrace-backend');
  });

  it('should take the service name from OTEL_SERVICE_NAME', () => {
    expect(
      configuracao({ ...env, OTEL_SERVICE_NAME: 'edutrace-api' }).serviceName,
    ).toBe('edutrace-api');
  });

  it('should fall back to the default when the name is blank', () => {
    expect(
      configuracao({ ...env, OTEL_SERVICE_NAME: '  ' }).serviceName,
    ).toBe(DEFAULT_SERVICE_NAME);
  });

  it('should send every span through the redaction filter', () => {
    const { spanProcessors } = configuracao();

    expect(spanProcessors).toHaveLength(1);
    expect(BatchSpanProcessor).toHaveBeenCalledWith({
      exporter: expect.any(RedactingSpanExporter),
    });
    expect(OTLPTraceExporter).toHaveBeenCalledTimes(1);
  });

  it('should export metrics every 15 seconds', () => {
    const { metricReaders } = configuracao();

    expect(metricReaders).toHaveLength(1);
    expect(OTLPMetricExporter).toHaveBeenCalledTimes(1);
    expect(PeriodicExportingMetricReader).toHaveBeenCalledWith({
      exporter: expect.any(OTLPMetricExporter),
      exportIntervalMillis: 15_000,
    });
  });

  it('should instrument only incoming requests and skip preflight', () => {
    configuracao();

    const opcoes = (HttpInstrumentation as unknown as jest.Mock).mock
      .calls[0][0] as {
      disableOutgoingRequestInstrumentation: boolean;
      ignoreIncomingRequestHook: (requisicao: { method: string }) => boolean;
    };

    expect(opcoes.disableOutgoingRequestInstrumentation).toBe(true);
    expect(opcoes.ignoreIncomingRequestHook({ method: 'OPTIONS' })).toBe(true);
    expect(opcoes.ignoreIncomingRequestHook({ method: 'GET' })).toBe(false);
  });

  it('should keep only the route handler span of Express', () => {
    configuracao();

    expect(ExpressInstrumentation).toHaveBeenCalledWith({
      ignoreLayersType: ['middleware', 'router'],
    });
  });

  it('should not span connections and orphan queries on PostgreSQL', () => {
    configuracao();

    expect(PgInstrumentation).toHaveBeenCalledWith({
      enhancedDatabaseReporting: false,
      requireParentSpan: true,
      ignoreConnectSpans: true,
    });
  });

  it('should instrument Nest and register the four instrumentations', () => {
    const { instrumentations } = configuracao();

    expect(NestInstrumentation).toHaveBeenCalledTimes(1);
    expect(instrumentations).toHaveLength(4);
  });
});
