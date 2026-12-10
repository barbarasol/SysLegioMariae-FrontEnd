export interface RegistroVisita {
  id: string;
  unidade_id: string;
  ano: number;
  data_visita: string;
  visitantes: string;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
  usu_inc_id: string | null;
  usu_alt_id: string | null;
}

export interface FormVisita {
  data_visita: string;
  visitantes: string;
  observacoes: string;
}

export function visitaVazia(): FormVisita {
  return { data_visita: '', visitantes: '', observacoes: '' };
}

/** Unidade diretamente filiada à unidade superior escolhida no filtro. */
export interface UnidadeFiliadaVisitas {
  id: string;
  tipo: string;
  tipoNome: string;
  nome: string;
  ufSigla: string | null;
  municipioNome: string | null;
  subdivisaoLocalNome: string | null;
  /** Texto composto para exibição: município + RA/Subdivisão. */
  cidadeNome: string | null;
  /** Paróquia/Sede à qual a filiada está vinculada. */
  igrejaNome: string | null;
  /** Endereço cadastrado na Igreja/Paróquia/Sede vinculada, não o da unidade. */
  igrejaEndereco: string | null;
  /** Nome dos dois oficiais principais da unidade (presidente e vice-presidente). */
  presidenteNome: string | null;
  vicePresidenteNome: string | null;
  /** Opcional: exibido apenas na impressão quando fornecido pela API. */
  presidenteTelefone?: string | null;
  vicePresidenteTelefone?: string | null;
  /** Dia e horário de início da reunião (campos já existentes no cadastro da unidade). */
  diaReuniaoNome: string | null;
  horarioInicioReuniao: string | null;
  distanciaConselho: string | null;
  horasDistanciaConselho: string | null;
  visitas: RegistroVisita[];
}

export interface ConsultaVisitasFiliadas {
  unidades: UnidadeFiliadaVisitas[];
  permissoes: { editar: boolean };
}
