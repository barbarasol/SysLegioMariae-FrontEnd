export interface Oficial {
  id: string;
  membroId: string;
  pessoaId: string;

  nome: string;
  nomePreferido: string | null;
  cpf: string | null;
  rg: string | null;
  email: string | null;
  celular: string | null;
  telefone: string | null;

  dataNascimento: string | null;
  dtOrdenacaoPresbiteral: string | null;
  diaAniversario: number | null;
  mesAniversario: number | null;
  idade: number | null;

  cargo: string;
  cargoNome: string;
  ordemCargo: number | null;

  unidadeId: string;
  unidadeNome: string;
  unidadeTipo: string;
  cidade: string | null;
  estadoRegiao: string | null;

  numeroMandato: number | null;
  dataInicio: string;
  dataFim: string | null;
  /** Meses completos desde o início do mandato. */
  mesesMandato: number | null;
  /** Fim previsto: 36 meses após o início (exceto Diretor Espiritual). */
  fimPrevisto: string | null;
  mandatoVigente: boolean;
  cargoVencido: boolean;
  /** Vinculo cadastral do cargo, independente do status do membro. */
  vinculoAtivo: boolean;

  /** Endereço residencial cadastrado para o oficial. */
  enderecoLogradouro: string | null;
  enderecoNumero: string | null;
  enderecoComplemento: string | null;
  enderecoBairro: string | null;
  enderecoCep: string | null;
  enderecoLocalidade: string | null;
  enderecoRa: string | null;
  enderecoMunicipio: string | null;
  enderecoUf: string | null;

  status: string;
}

export interface Aniversariante {
  oficialId: string;
  unidadeId: string;
  nome: string;
  nomePreferido: string | null;
  celular: string | null;
  telefone: string | null;
  email: string | null;
  cargoNome: string;
  unidadeNome: string;
  unidadeTipo: string;
  dataNascimento: string;
  dia: number;
  mes: number;
  idadeCompleta: number;
  diasAte: number;
}

export interface ResumoOficiais {
  total: number;
  totalCargos: number;
  porCargo: Array<{
    cargo: string;
    cargoNome: string;
    total: number;
  }>;
  aniversariantesMes: number;
}

export interface CargoOficial {
  codigo: string;
  nome: string;
}

export interface FiltrosOficiais {
  abrangencia?: 'SOMENTE_UNIDADE' | 'FILIADAS_DIRETAS';
  busca?: string | null;
  unidadeId?: string | null;
  tipoUnidade?: string | null;
  cargo?: string | null;
  somenteVigentes?: boolean;
  somenteVencidos?: boolean;
}

/** Nome do mês em português, para o calendário. */
export const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];
/** Campos editáveis autorizados da pessoa e do vínculo de mandato. */
export interface AtualizarOficial {
  dtOrdenacaoPresbiteral: string | null;
  municipioId: string | null;
  subdivisaoLocalId: string | null;
  cep: string | null;
  localidade: string | null;
  logradouro: string | null;
  numeroLogradouro: string | null;
  complemento: string | null;
  bairro: string | null;
  nome: string;
  nomePreferido: string | null;
  email: string | null;
  celular: string | null;
  telefone: string | null;
  dataNascimento: string | null;
  unidadeId: string;
  cargo: string;
  numeroMandato: number | null;
  dataInicio: string;
  dataFim: string | null;
  /** Situação administrativa deste vínculo de cargo. */
  vinculoAtivo: boolean;
}

/** Detalhes de endereço resolvidos pela referência ao município. */
export interface OficialDetalhe extends Oficial, AtualizarOficial {
  paisId: string | null;
  ufId: string | null;
  paisNome: string | null;
  ufNome: string | null;
  municipioNome: string | null;
  subdivisaoLocalNome: string | null;
  podeEditar: boolean;
}
