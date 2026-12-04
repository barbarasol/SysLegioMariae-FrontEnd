export type CodigoChamada = 'C' | 'J' | 'V' | 'F';

/** Contexto da reuniao, devolvido pelo token lido no QR. */
export interface TokenReuniao {
  id: string;
  token: string;

  unidadeReuniaoId: string;
  unidadeReuniaoNome: string;
  unidadeReuniaoTipo: string;

  unidadeId: string;
  unidadeNome: string;

  dataReuniao: string;
  validoAte: string;
  ativo: boolean;
  revogadoEm: string | null;
}

export interface PresencaRegistrada {
  id: string;
  membroId: string | null;
  nome: string;
  chamada: CodigoChamada;
  visitante: boolean;
  registradoEm: string;
}

export interface MembroSugerido {
  membroId: string;
  nome: string;
  nomePreferido: string | null;
  cpf: string | null;
  jaRegistrado: boolean;
}

export interface RegistrarPresencaInput {
  membroId?: string | null;
  nome?: string | null;
  chamada?: CodigoChamada | null;
  observacao?: string | null;
}

/** Rotulos das chamadas que quem chega pelo QR pode marcar. */
export const CHAMADAS_QR: Array<{
  codigo: CodigoChamada;
  nome: string;
  icone: string;
}> = [
  { codigo: 'C', nome: 'Compareci', icone: 'bi-check-circle' },
  { codigo: 'J', nome: 'Justifiquei', icone: 'bi-chat-left-text' },
  { codigo: 'F', nome: 'Faltei', icone: 'bi-x-circle' }
];