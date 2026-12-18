import {
  ExpressInstrumentation,
  ExpressLayerType,
} from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { NestInstrumentation } from '@opentelemetry/instrumentation-nestjs-core';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import { RedactingSpanExporter } from './redaction';

export const DEFAULT_SERVICE_NAME = 'edutrace-backend';

// Métricas a cada 15 s, o mesmo intervalo de coleta do Prometheus.
const METRIC_EXPORT_INTERVAL_MS = 15_000;

// A telemetria é opt-in: sem o endereço do coletor o SDK nem é criado, e o
// back sobe como sempre. Nos testes ela nunca liga, mesmo com a variável
// herdada do ambiente.
export function isTelemetryEnabled(env: NodeJS.ProcessEnv): boolean {
  if (env.NODE_ENV === 'test' || env.OTEL_SDK_DISABLED === 'true') {
    return false;
  }

  return Boolean(env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim());
}

export function createTelemetrySdk(env: NodeJS.ProcessEnv): NodeSDK {
  return new NodeSDK({
    serviceName: env.OTEL_SERVICE_NAME?.trim() || DEFAULT_SERVICE_NAME,

    // O exportador lê OTEL_EXPORTER_OTLP_ENDPOINT e acrescenta /v1/traces. O
    // filtro de redação fica entre o processador e o exportador, então nenhum
    // span sai sem passar por ele.
    spanProcessors: [
      new BatchSpanProcessor({
        exporter: new RedactingSpanExporter(new OTLPTraceExporter()),
      }),
    ],
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter(),
        exportIntervalMillis: METRIC_EXPORT_INTERVAL_MS,
      }),
    ],

    instrumentations: [
      new HttpInstrumentation({
        // As chamadas de saída (SMTP não passa por aqui; o Google, sim) levam
        // credenciais na URL e não ajudam a diagnosticar a API.
        disableOutgoingRequestInstrumentation: true,
        ignoreIncomingRequestHook: (requisicao) =>
          requisicao.method === 'OPTIONS',
      }),
      // Só o handler da rota: um span por middleware (cors, cookie-parser,
      // csrf, throttler) polui o trace sem informar nada.
      new ExpressInstrumentation({
        ignoreLayersType: [
          ExpressLayerType.MIDDLEWARE,
          ExpressLayerType.ROUTER,
        ],
      }),
      new NestInstrumentation(),
      // Sem texto de consulta enriquecido e sem span órfão de consulta fora de
      // uma requisição, como as da subida da aplicação.
      new PgInstrumentation({
        enhancedDatabaseReporting: false,
        requireParentSpan: true,
        // Sem os spans pg.connect e pg-pool.connect, que só repetem o tempo do pool.
        ignoreConnectSpans: true,
      }),
    ],
  });
}

export function startTelemetry(
  env: NodeJS.ProcessEnv = process.env,
): NodeSDK | undefined {
  if (!isTelemetryEnabled(env)) {
    return undefined;
  }

  const sdk = createTelemetrySdk(env);
  sdk.start();
  return sdk;
}
