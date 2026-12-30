// Downloads registrados por hora de cada usuário.
export const DOWNLOAD_REGISTER_RATE_LIMIT = 200;

// Janela do limite: 1 hora, em milissegundos.
export const DOWNLOAD_REGISTER_RATE_TTL_MS = 3_600_000;

// Limite do POST /audit-logs/downloads, aplicado com @Throttle sobre o
// ThrottlerModule do AppModule. Cada chamada grava uma linha no log de
// auditoria, que é somente inserção, então o limite geral de 300 por minuto
// deixaria uma sessão comprometida encher o log. O front só baixa o PDF depois
// do registro, então o limite cobre com folga quem exporta os relatórios de
// todos os estudantes de uma vez.
export const DOWNLOAD_REGISTER_THROTTLE = {
  default: {
    limit: DOWNLOAD_REGISTER_RATE_LIMIT,
    ttl: DOWNLOAD_REGISTER_RATE_TTL_MS,
  },
};
