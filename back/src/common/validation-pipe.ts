import {
  ArgumentMetadata,
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';

const NUL = '\u0000';

// Percorre os objetos e listas com uma pilha, e não com recursão: o JSON
// aninhado em milhares de níveis cabe no limite do corpo e estouraria a pilha
// de chamadas.
function hasNul(input: unknown): boolean {
  const pending: unknown[] = [input];

  while (pending.length > 0) {
    const value = pending.pop();

    if (typeof value === 'string') {
      if (value.includes(NUL)) {
        return true;
      }
    } else if (typeof value === 'object' && value !== null) {
      for (const [key, child] of Object.entries(value)) {
        pending.push(key, child);
      }
    }
  }

  return false;
}

// O PostgreSQL recusa o NUL em TEXT e em JSONB, e o erro subiria como 500, até
// no login, que não exige sessão. A conferência vale para corpo, query e
// parâmetro de rota de todas as rotas, e vem depois da validação do DTO, para
// que o campo com regra própria responda com a mensagem dele.
class NulRejectingValidationPipe extends ValidationPipe {
  async transform(value: unknown, metadata: ArgumentMetadata) {
    const result: unknown = await super.transform(value, metadata);

    if (metadata.type !== 'custom' && hasNul(value)) {
      throw new BadRequestException([
        'A requisição não pode conter o caractere nulo.',
      ]);
    }

    return result;
  }
}

// transform: true faz o controller receber a instância do DTO, e não o corpo
// cru. Sem isso o @Transform do CPF normalizaria apenas o objeto usado na
// validação, e o valor com máscara chegaria ao banco assim mesmo.
//
// whitelist: true restringe o corpo às propriedades com decorator de
// validação, e o service o repassa inteiro ao Prisma: sem isso qualquer coluna
// do model enviada no corpo, como id ou created_at, seria gravada.
// forbidNonWhitelisted: true responde 400 com o nome de cada campo fora do DTO,
// em vez de descartá-lo em silêncio, para que a tentativa de gravar um campo
// indevido ou um erro de contrato não passe como alteração aceita. As telas de
// edição do front enviam só os campos editáveis (utils/editPayload.ts).
export function createValidationPipe(): ValidationPipe {
  return new NulRejectingValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}
