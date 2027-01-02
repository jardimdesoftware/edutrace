import type { StudentData } from '@/interfaces/StudentData';

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function buscarPessoas<T extends Pick<StudentData, 'full_name' | 'email'>>(
  pessoas: readonly T[],
  busca: string,
): T[] {
  const termo = normalizar(busca.trim());
  if (!termo) return [...pessoas];
  return pessoas.filter(({ full_name, email }) =>
    normalizar(full_name).includes(termo) || normalizar(email).includes(termo)
  );
}
