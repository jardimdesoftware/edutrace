import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buscarPessoas } from './buscaDePessoas';

const pessoas = [
  { full_name: 'João', email: 'TurmaA@escola', cpf: '***.456.***-**' },
  { full_name: 'Joaquim', email: 'turmaB@escola', cpf: '***.789.***-**' },
];

describe('busca de pessoas', () => {
  it('encontra parte do e-mail sem diferenciar maiúsculas', () => {
    assert.deepEqual(buscarPessoas(pessoas, '  A@ESCOLA '), [pessoas[0]]);
  });

  it('aceita nomes com ou sem acento e preserva a ordem da lista', () => {
    assert.deepEqual(buscarPessoas(pessoas, 'joao'), [pessoas[0]]);
    assert.deepEqual(buscarPessoas(pessoas, 'JOA\u0303O'), [pessoas[0]]);
    assert.deepEqual(buscarPessoas(pessoas, 'joa'), pessoas);
  });

  it('não pesquisa nos dígitos visíveis do CPF', () => {
    assert.deepEqual(buscarPessoas(pessoas, '456'), []);
  });

  it('mantém a lista quando a busca está em branco', () => {
    assert.deepEqual(buscarPessoas(pessoas, '  '), pessoas);
  });
});
