export type TipoUnidadeCodigo =
  | 'CONCILIUM'
  | 'SENATUS'
  | 'REGIA'
  | 'COMITIUM'
  | 'CURIA'
  | 'PRAESIDIUM'
  | 'PATRICIOS'
  | 'VELITE';

export interface CriarUnidadeRequest {
  tipoCodigo: TipoUnidadeCodigo;
  nome: string;
  nomeReduzido?: string | null;
  /** ID do município no cadastro geográfico. */
  municipioId?: string;
  /** Identificador da Igreja/Paróquia/Sede vinculada à unidade. */
  igrejaId?: string;
  /** Distância rodoviária até o conselho superior, em quilômetros. */
  distanciaConselho?: number | string | null;
  /** Duração H:MM ou HH:MM (máximo 99:59). */
  horasDistanciaConselho?: string | null;
  dataConstituicao?: string | null;
  unidadeSuperiorId?: string | null;
  observacao?: string | null;
}

export interface UnidadeCriadaResponse {
  id: string;
  nome: string;
  tipo: string;
  cidade: string | null;
  estadoRegiao: string | null;
  statusAprovacao: string;
}

export interface UnidadeResumo {
  id: string;
  nome: string;
  nomeReduzido: string | null;
  tipo: string;
  cidade: string | null;
  estadoRegiao: string | null;
  unidadeSuperiorId: string | null;
  statusAprovacao: string;
}