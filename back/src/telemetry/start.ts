import { startTelemetry } from './tracing';

// Importado antes de qualquer outro módulo em main.ts: as instrumentações
// precisam registrar seus ganchos antes de o Express, o Nest e o pg serem
// carregados, senão não enxergam essas chamadas.
startTelemetry();
