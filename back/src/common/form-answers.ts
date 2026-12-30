import { ValidateBy, ValidationArguments } from 'class-validator';

// Limites das respostas da triagem e da anamnese, que ficam em colunas JSONB. O
// formulário do front tem no máximo 2000 caracteres por texto, três níveis e
// menos de 30 campos por seção: há folga para ele crescer, mas não para uma
// requisição gravar um bloco que o relatório e o histórico repetiriam inteiro.
export const FORM_ANSWER_MAX_LENGTH = 2000;
export const FORM_ANSWERS_MAX_DEPTH = 5;
export const FORM_ANSWERS_MAX_KEYS = 100;
const FORM_KEY_MAX_LENGTH = 100;

// O PostgreSQL recusa os dois no JSONB, e o erro subiria como 500.
const UNSTORABLE = /[\0\p{Cs}]/u;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// O que há de errado nas respostas, ou null. A descida para no nível máximo,
// então um objeto muito aninhado não estoura a pilha.
function answersProblem(answers: Record<string, unknown>): string | null {
  let keys = 0;

  const visit = (
    group: Record<string, unknown>,
    depth: number,
  ): string | null => {
    if (depth > FORM_ANSWERS_MAX_DEPTH) {
      return `deve ter no máximo ${FORM_ANSWERS_MAX_DEPTH} níveis.`;
    }

    for (const [key, value] of Object.entries(group)) {
      keys += 1;
      if (keys > FORM_ANSWERS_MAX_KEYS) {
        return `deve ter no máximo ${FORM_ANSWERS_MAX_KEYS} respostas.`;
      }
      if (key.length > FORM_KEY_MAX_LENGTH || UNSTORABLE.test(key)) {
        return 'tem um nome de resposta inválido.';
      }
      if (Array.isArray(value)) {
        return 'não pode ter listas.';
      }
      if (typeof value === 'string') {
        if (value.length > FORM_ANSWER_MAX_LENGTH) {
          return `deve ter respostas de no máximo ${FORM_ANSWER_MAX_LENGTH} caracteres.`;
        }
        if (UNSTORABLE.test(value)) {
          return 'tem caracteres inválidos em uma resposta.';
        }
      }
      if (isObject(value)) {
        const problem = visit(value, depth + 1);
        if (problem) {
          return problem;
        }
      }
    }

    return null;
  };

  return Object.keys(answers).length === 0
    ? 'não pode ficar sem respostas.'
    : visit(answers, 1);
}

// Limita o tamanho, a quantidade e o aninhamento das respostas de uma seção. O
// valor que não é objeto fica com o IsObject do campo, que tem a mensagem dele.
export function FormAnswers() {
  return ValidateBy({
    name: 'formAnswers',
    validator: {
      validate: (value: unknown) => !isObject(value) || !answersProblem(value),
      defaultMessage: (args?: ValidationArguments) =>
        `O campo ${args?.property} ${
          isObject(args?.value) ? answersProblem(args.value) : 'é inválido.'
        }`,
    },
  });
}
