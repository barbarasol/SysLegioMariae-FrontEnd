export interface EstruturaEclesiastica {
  id: string;
  estruturaSuperiorId: string | null;
  tipoCodigo: string;
  tipoNome: string;
  nome: string;
  sigla: string | null;
  paisNome: string | null;
  ufSigla: string | null;
  municipioNome: string | null;
  responsavelNome: string | null;
  telefone: string | null;
  email: string | null;
  site: string | null;
  observacao: string | null;
  ativo: boolean;
}
export type EstruturaFormulario = Omit<EstruturaEclesiastica,'id' | 'tipoNome'>;
export interface TipoEstruturaEclesiastica { codigo: string; nome: string; }
export function estruturaVazia(): EstruturaFormulario {
  return { estruturaSuperiorId: null, tipoCodigo: '', nome: '', sigla: null,
    paisNome: 'Brasil', ufSigla: null, municipioNome: null, responsavelNome: null,
    telefone: null, email: null, site: null, observacao: null, ativo: true };
}
