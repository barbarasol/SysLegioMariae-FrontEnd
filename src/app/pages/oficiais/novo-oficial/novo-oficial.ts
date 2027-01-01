import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, finalize, of, Subject, switchMap } from 'rxjs';
import {
  CargoOpcao,
  CriarSolicitacaoOficial,
  MembroEncontrado,
  OrigemOficial,
  UnidadeOpcao
} from '../../../models/solicitacao-oficial.model';
import { SolicitacaoOficialService } from '../../../services/solicitacao-oficial.service';
import { ToastService } from '../../../services/toast.service';
import { mensagemDeErro } from '../../../services/usuario.service';
import { Breadcrumb, ItemBreadcrumb } from '../../../components/breadcrumb/breadcrumb';
import { CadastroUnidadeService, PaisOpcao, UfOpcao, MunicipioOpcao, SubdivisaoLocalOpcao, CodigoPostalOpcao } from '../../../services/cadastro-unidade.service';

@Component({
  selector: 'app-novo-oficial',
  imports: [FormsModule, Breadcrumb],
  templateUrl: './novo-oficial.html',
  styleUrl: './novo-oficial.scss'
})
export class NovoOficial implements OnInit {

  etapa = 1;

  origem: OrigemOficial = 'PESSOA_NOVA';

  unidades: UnidadeOpcao[] = [];
  cargos: CargoOpcao[] = [];
  paises: PaisOpcao[] = [];
  ufs: UfOpcao[] = [];
  municipios: MunicipioOpcao[] = [];
  subdivisoes: SubdivisaoLocalOpcao[] = [];
  paisId = '';
  ufId = '';
  buscandoCep = false;
  readonly dataAtualISO = new Date().toISOString().slice(0, 10);
  get diretorEspiritual(): boolean {
    const cargo = this.cargos.find(c => c.id === Number(this.dados.cargoId));
    return !!cargo && (/DIRETOR[_\s-]*ESPIRITUAL/i.test(cargo.codigo) || /DIRETOR\s+ESPIRITUAL/i.test(cargo.nome));
  }
  aoTrocarPais(): void {
    this.ufId = ''; this.dados.pessoaMunicipioId = ''; this.dados.pessoaSubdivisaoLocalId = '';
    this.ufs = []; this.municipios = []; this.subdivisoes = [];
    if (this.paisId) this.cadastro.listarUfs(this.paisId).subscribe({next: v => {this.ufs=v;this.cdr.detectChanges();}, error:()=>this.toastService.erro('Falha ao consultar divisões administrativas.')});
  }
  aoTrocarUf(): void {
    this.dados.pessoaMunicipioId = ''; this.dados.pessoaSubdivisaoLocalId = '';
    this.municipios=[]; this.subdivisoes=[];
    if (this.ufId) this.cadastro.listarMunicipios(this.ufId).subscribe({next:v=>{this.municipios=v;this.cdr.detectChanges();},error:()=>this.toastService.erro('Falha ao consultar municípios.')});
  }
  aoTrocarMunicipio(): void {
    this.dados.pessoaSubdivisaoLocalId = ''; this.subdivisoes=[];
    if (this.dados.pessoaMunicipioId) this.cadastro.listarSubdivisoesLocais(this.dados.pessoaMunicipioId).subscribe({next:v=>{this.subdivisoes=v;this.cdr.detectChanges();},error:()=>this.toastService.erro('Falha ao consultar subdivisões locais.')});
  }
  consultarCep(): void {
    const cep = this.dados.pessoaCep.trim();
    if (!this.paisId || !cep) return;
    this.buscandoCep = true;
    this.cadastro.buscarCodigosPostais(this.paisId, cep).pipe(finalize(()=>{this.buscandoCep=false;this.cdr.detectChanges();})).subscribe({
      next: resposta => {
        const r: CodigoPostalOpcao | undefined = resposta.resultados[0];
        if (!r) { this.toastService.erro('CEP não encontrado. Preencha o endereço manualmente.'); return; }
        if (r.ufId) {
          this.ufId = r.ufId;
          this.cadastro.listarUfs(this.paisId).subscribe(v=>{this.ufs=v;this.cdr.detectChanges();});
          this.cadastro.listarMunicipios(r.ufId).subscribe(v=>{this.municipios=v;this.cdr.detectChanges();});
        }
        this.dados.pessoaMunicipioId = r.municipioId || '';
        this.dados.pessoaSubdivisaoLocalId = r.subdivisaoLocalId || '';
        if (r.municipioId) this.cadastro.listarSubdivisoesLocais(r.municipioId).subscribe(v=>{this.subdivisoes=v;this.cdr.detectChanges();});
        // Na edição, nunca sobrescrever endereço importado/manual por dados do CEP.
        // No cadastro novo, manter o preenchimento automático original.
        if (this.origem === 'PESSOA_NOVA' || !this.dados.pessoaLogradouro?.trim()) {
          this.dados.pessoaLogradouro = r.logradouro || this.dados.pessoaLogradouro;
        }
        if (this.origem === 'PESSOA_NOVA' || !this.dados.pessoaBairro?.trim()) {
          this.dados.pessoaBairro = r.bairro || this.dados.pessoaBairro;
        }
        if (this.origem === 'PESSOA_NOVA' || !this.dados.pessoaLocalidade?.trim()) {
          this.dados.pessoaLocalidade = r.localidade || this.dados.pessoaLocalidade;
        }
        this.cdr.detectChanges();
      }, error:()=>this.toastService.erro('Falha ao consultar o CEP.')
    });
  }

  /** Busca de unidade: filtra a lista em memoria. */
  termoUnidade = '';
  unidadesFiltradas: UnidadeOpcao[] = [];
  unidadeEscolhida: UnidadeOpcao | null = null;
  mostrarListaUnidades = false;
  /** Ultima unidade escolhida neste perfil de navegador. */
  private readonly chaveUltimaUnidade = 'syslm:novo-oficial:ultima-unidade-id';

  private recuperarUltimaUnidade(): void {
    try {
      const id = localStorage.getItem(this.chaveUltimaUnidade);
      if (!id) return;
      const unidade = this.unidades.find(u => u.id === id);
      if (!unidade) {
        localStorage.removeItem(this.chaveUltimaUnidade);
        return;
      }
      this.unidadeEscolhida = unidade;
      this.dados.unidadeId = unidade.id;
      this.termoUnidade = `${unidade.tipo} - ${unidade.nome}`;
      this.mostrarListaUnidades = false;
    } catch {
      // Armazenamento indisponivel: mantem a escolha manual.
    }
  }

  private guardarUltimaUnidade(id: string): void {
    try {
      localStorage.setItem(this.chaveUltimaUnidade, id);
    } catch {
      // Falha de armazenamento nao impede o cadastro.
    }
  }


  // ---- Membro existente ----
  termoBusca = '';
  buscando = false;
  erroBusca = '';
  buscaRealizada = false;
  membros: MembroEncontrado[] = [];
  membroSelecionado: MembroEncontrado | null = null;

  private readonly busca$ = new Subject<string>();

  // ---- Formulario ----
  dados = {
    pessoaNome: '',
    pessoaNomePreferido: '',
    pessoaCpf: '',
    pessoaDataNascimento: '',
    pessoaEmail: '',
    pessoaCelular: '',
    pessoaTelefone: '',
    pessoaDtOrdenacaoPresbiteral: '',
    pessoaMunicipioId: '',
    pessoaSubdivisaoLocalId: '',
    pessoaCep: '',
    pessoaLogradouro: '',
    pessoaNumeroLogradouro: '',
    pessoaComplemento: '',
    pessoaBairro: '',
    pessoaLocalidade: '',


    dtIngresso: '',
    dtCompromisso: '',
    pretoriano: false,
    adjutor: false,
    mesc: false,
    catequista: false,
    coroinha: false,

    unidadeId: '',
    cargoId: null as number | null,
    numeroMandato: null as number | null,
    dataInicio: '',
    dataFim: '',

    justificativa: ''
  };

  erro = '';
  carregando = false;

  itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Oficiais', routerLink: '/oficiais', icone: 'bi-people' },
    { label: 'Novo Oficial', icone: 'bi-person-add' }
  ];

  constructor(
    private service: SolicitacaoOficialService,
    private cadastro: CadastroUnidadeService,
    private toastService: ToastService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.carregarCatalogos();
    this.cadastro.listarPaises().subscribe({
      next: lista => {this.paises=lista; const brasil=lista.find(p=>p.sigla?.toUpperCase()==='BR'); if(brasil && !this.paisId){this.paisId=brasil.id;this.aoTrocarPais();} this.cdr.detectChanges();},
      error:()=>this.toastService.erro('Falha ao consultar países.')
    });

    this.busca$
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        switchMap((termo) => {
          if (termo.length < 3 || this.origem !== 'MEMBRO_EXISTENTE') {
            this.buscando = false;
            this.buscaRealizada = false;
            return of([] as MembroEncontrado[]);
          }

          this.buscando = true;
          this.erroBusca = '';
          this.buscaRealizada = false;
          this.cdr.detectChanges();

          return this.service.buscarMembros(termo).pipe(
            catchError((error: HttpErrorResponse) => {
              this.erroBusca = mensagemDeErro(error, 'Não foi possível consultar os membros cadastrados.');
              return of([] as MembroEncontrado[]);
            }),
            finalize(() => {
              this.buscando = false;
              this.cdr.detectChanges();
            })
          );
        })
      )
      .subscribe((membros) => {
        this.membros = Array.isArray(membros) ? membros : [];
        this.buscaRealizada = this.termoBusca.trim().length >= 3 && this.origem === 'MEMBRO_EXISTENTE';
        this.cdr.detectChanges();
      });
  }


  /**
   * Normaliza a entrada internacional para a mascara visual. Para o Brasil,
   * exibe DDI + DDD + numero; para outros paises preserva + e digitos,
   * sem assumir o tamanho de um codigo de area estrangeiro.
   */
  private formatarTelefoneInternacional(valor: string): string {
    const digitos = String(valor ?? '').replace(/\D/g, '').slice(0, 15);
    if (!digitos) return '';

    if (!digitos.startsWith('55')) return `+${digitos}`;

    const ddd = digitos.slice(2, 4);
    const numero = digitos.slice(4);
    let exibicao = '+55';
    if (ddd) exibicao += ` (${ddd}${ddd.length === 2 ? ')' : ''}`;
    if (numero) {
      const tamanhoInicial = numero.length > 8 ? 5 : 4;
      exibicao += ` ${numero.slice(0, tamanhoInicial)}`;
      if (numero.length > tamanhoInicial) exibicao += `-${numero.slice(tamanhoInicial)}`;
    }
    return exibicao;
  }

  /** Somente o padrao E.164 e enviado ao Backend: + seguido de digitos. */
  private numeroInternacional(valor: string): string {
    const digitos = String(valor ?? '').replace(/\D/g, '').slice(0, 15);
    return digitos ? `+${digitos}` : '';
  }

  prepararTelefone(tipo: 'celular' | 'telefone'): void {
    const campo = tipo === 'celular' ? 'pessoaCelular' : 'pessoaTelefone';
    if (!this.dados[campo]) this.dados[campo] = '+55';
  }

  aoAlterarTelefone(tipo: 'celular' | 'telefone', valor: string): void {
    const campo = tipo === 'celular' ? 'pessoaCelular' : 'pessoaTelefone';
    this.dados[campo] = this.formatarTelefoneInternacional(valor);
  }

  aoSairTelefone(tipo: 'celular' | 'telefone'): void {
    const campo = tipo === 'celular' ? 'pessoaCelular' : 'pessoaTelefone';
    if (['', '+', '+55'].includes(this.dados[campo].trim())) this.dados[campo] = '';
  }

  private validarTelefones(): boolean {
    const campos: Array<[string, string]> = [
      ['Celular', this.dados.pessoaCelular],
      ['Telefone', this.dados.pessoaTelefone]
    ];
    for (const [rotulo, valor] of campos) {
      if (!valor.trim()) continue;
      const numero = this.numeroInternacional(valor);
      const digitos = numero.slice(1);
      const valido = /^\+[1-9]\d{7,14}$/.test(numero) &&
        (!digitos.startsWith('55') || [12, 13].includes(digitos.length));
      if (!valido) {
        this.toastService.erro(
          `${rotulo} invalido. Informe DDI, DDD e numero, por exemplo +5561999878150.`
        );
        return false;
      }
    }
    return true;
  }

  /** Acrescenta 3 anos de calendario; 29/02 vira 28/02 se necessario. */
  private dataMaisTresAnos(iso: string): string {
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!partes) return '';
    const ano = Number(partes[1]);
    const mes = Number(partes[2]);
    const dia = Number(partes[3]);
    const dataOriginal = new Date(Date.UTC(ano, mes - 1, dia));
    if (dataOriginal.getUTCFullYear() !== ano ||
        dataOriginal.getUTCMonth() !== mes - 1 ||
        dataOriginal.getUTCDate() !== dia || ano + 3 > 9999) return '';

    const anoFim = ano + 3;
    const ultimoDia = new Date(Date.UTC(anoFim, mes, 0)).getUTCDate();
    const diaFim = Math.min(dia, ultimoDia);
    return `${anoFim}-${String(mes).padStart(2, '0')}-${String(diaFim).padStart(2, '0')}`;
  }

  /** A designação do Diretor Espiritual não tem prazo nem número de mandato obrigatório. */
  aoAlterarCargo(): void {
    if (this.diretorEspiritual) {
      this.dados.dataFim = '';
      this.dados.numeroMandato = null;
    } else {
      this.dados.dataFim = this.dataMaisTresAnos(this.dados.dataInicio);
    }
  }

  aoAlterarInicioMandato(valor: string): void {
    this.dados.dataInicio = valor || '';
    // Somente os demais oficiais têm previsão automática de 3 anos.
    this.dados.dataFim = this.diretorEspiritual ? '' : this.dataMaisTresAnos(this.dados.dataInicio);
  }

  private mandatoValido(): boolean {
    if (this.diretorEspiritual && this.dados.dataFim) {
      this.toastService.erro('O Diretor Espiritual tem exercício por prazo indeterminado. O encerramento deve ser registrado na edição do vínculo.');
      return false;
    }
    if (this.dados.dataFim && this.dados.dataFim < this.dados.dataInicio) {
      this.toastService.erro('O fim do mandato nao pode ser anterior ao inicio.');
      return false;
    }
    return true;
  }

  get nomeUnidadeSelecionada(): string {
    const unidade = this.unidades.find(
      (item) => item.id === this.dados.unidadeId
    );

    return unidade
      ? `${unidade.tipo} - ${unidade.nome}`
      : '-';
  }

  get nomeCargoSelecionado(): string {
    const cargo = this.cargos.find(
      (item) => item.id === Number(this.dados.cargoId)
    );

    return cargo ? cargo.nome : '-';
  }

  get etapaValida(): boolean {
    if (this.etapa === 1) {
      return this.origem === 'MEMBRO_EXISTENTE'
        ? !!this.membroSelecionado
        : !!this.dados.pessoaNome.trim();
    }

    if (this.etapa === 2) {
      return (
        !!this.dados.unidadeId &&
        !!this.dados.cargoId &&
        !!this.dados.dataInicio
      );
    }

    return true;
  }

  carregarCatalogos(): void {
    this.service.catalogos().subscribe({
      next: (catalogos) => {
        this.unidades = catalogos.unidades;
        this.cargos = catalogos.cargos;
        this.recuperarUltimaUnidade();
      },
      error: (error: HttpErrorResponse) => {
        this.toastService.erro(
          mensagemDeErro(
            error,
            'Nao foi possivel carregar unidades e cargos.'
          )
        );
      }
    });
  }

  trocarOrigem(nova: OrigemOficial): void {
    this.origem = nova;
    this.erro = '';
    this.membroSelecionado = null;
    this.membros = [];
    this.termoBusca = '';
    this.erroBusca = '';
    this.buscaRealizada = false;
    this.busca$.next('');
  }

  aoDigitarUnidade(): void {
    const termo = this.termoUnidade.trim().toLowerCase();

    if (!termo) {
      this.unidadesFiltradas = this.unidades.slice(0, 15);
      this.mostrarListaUnidades = true;
      return;
    }

    this.unidadesFiltradas = this.unidades
      .filter((u) =>
        u.nome.toLowerCase().includes(termo) ||
        u.tipo.toLowerCase().includes(termo) ||
        (u.cidade ?? '').toLowerCase().includes(termo)
      )
      .slice(0, 30);

    this.mostrarListaUnidades = true;
  }

  escolherUnidade(unidade: UnidadeOpcao): void {
    this.unidadeEscolhida = unidade;
    this.dados.unidadeId = unidade.id;
    this.guardarUltimaUnidade(unidade.id);
    this.termoUnidade = `${unidade.tipo} - ${unidade.nome}`;
    this.mostrarListaUnidades = false;
  }

  limparUnidade(): void {
    this.unidadeEscolhida = null;
    this.dados.unidadeId = '';
    this.termoUnidade = '';
    this.unidadesFiltradas = [];
    this.mostrarListaUnidades = false;
  }

  /** Volta direto para uma etapa ja visitada. */
  irParaEtapa(numero: number): void {
    if (numero >= 1 && numero < this.etapa) {
      this.erro = '';
      this.etapa = numero;
    }
  }

  voltar(): void {
    if (this.etapa > 1) {
      this.erro = '';
      this.etapa--;
    }
  }
  aoDigitarBusca(): void {
    const termo = this.termoBusca.trim();
    this.erroBusca = '';
    this.buscaRealizada = false;
    this.membros = [];
    this.buscando = termo.length >= 3;
    // Enviar também a string vazia permite cancelar pesquisas anteriores.
    this.busca$.next(termo.length >= 3 ? termo : '');
  }

  selecionarMembro(membro: MembroEncontrado): void {
    this.membroSelecionado = membro;
    this.membros = [];
    this.termoBusca = membro.nome;
    // Dados previamente cadastrados, sem alterar a pessoa no banco.
    this.dados.pessoaNome = membro.nome;
    this.dados.pessoaNomePreferido = membro.nomePreferido ?? '';
    this.dados.pessoaCpf = membro.cpf ?? '';
    this.dados.pessoaEmail = membro.email ?? '';
    this.dados.pessoaCelular = membro.celular ?? '';
    this.dados.pessoaTelefone = membro.telefone ?? '';
    this.dados.pessoaDataNascimento = membro.dataNascimento?.slice(0, 10) ?? '';
    this.dados.pessoaDtOrdenacaoPresbiteral = membro.dtOrdenacaoPresbiteral?.slice(0, 10) ?? '';
    this.dados.pessoaMunicipioId = membro.municipioId ?? '';
    this.dados.pessoaSubdivisaoLocalId = membro.subdivisaoLocalId ?? '';
    this.dados.pessoaCep = membro.cep ?? '';
    this.dados.pessoaLogradouro = membro.logradouro ?? '';
    this.dados.pessoaNumeroLogradouro = membro.numeroLogradouro ?? '';
    this.dados.pessoaComplemento = membro.complemento ?? '';
    this.dados.pessoaBairro = membro.bairro ?? '';
    this.dados.pessoaLocalidade = membro.localidade ?? '';
    // Reconstituir a hierarquia geográfica para exibir os valores do cadastro.
    // Respostas de pesquisas anteriores não devem substituir a pessoa atual.
    const selecionadoId = membro.pessoaId;
    this.paisId = membro.paisId || this.paisId;
    this.ufId = membro.ufId || '';
    this.ufs = [];
    this.municipios = [];
    this.subdivisoes = [];
    if (this.paisId) {
      this.cadastro.listarUfs(this.paisId).subscribe({
        next: lista => {
          if (this.membroSelecionado?.pessoaId !== selecionadoId) return;
          this.ufs = lista;
          this.cdr.detectChanges();
        },
        error: () => this.toastService.erro('Não foi possível carregar as divisões administrativas.')
      });
    }
    if (this.ufId) {
      this.cadastro.listarMunicipios(this.ufId).subscribe({
        next: lista => {
          if (this.membroSelecionado?.pessoaId !== selecionadoId) return;
          this.municipios = lista;
          this.cdr.detectChanges();
        },
        error: () => this.toastService.erro('Não foi possível carregar os municípios.')
      });
    }
    if (this.dados.pessoaMunicipioId) {
      this.cadastro.listarSubdivisoesLocais(this.dados.pessoaMunicipioId).subscribe({
        next: lista => {
          if (this.membroSelecionado?.pessoaId !== selecionadoId) return;
          this.subdivisoes = lista;
          this.cdr.detectChanges();
        },
        error: () => this.toastService.erro('Não foi possível carregar as subdivisões locais.')
      });
    }
  }

  limparMembro(): void {
    this.membroSelecionado = null;
    this.termoBusca = '';
    this.membros = [];
    this.erroBusca = '';
    this.buscaRealizada = false;
    this.busca$.next('');
  }

  proximaEtapa(): void {
    if (this.etapa < 3 && this.etapaValida) {
      if (this.etapa === 1 && this.origem === 'PESSOA_NOVA' && !this.validarTelefones()) return;
      if (this.etapa === 2 && !this.mandatoValido()) return;
      this.erro = '';
      this.etapa++;
    }
  }

  enviar(): void {
    if (this.carregando || !this.etapaValida) {
      return;
    }
    if (this.origem === 'PESSOA_NOVA' && !this.validarTelefones()) return;
    if (!this.mandatoValido()) return;

    this.erro = '';
    this.carregando = true;

    const payload: CriarSolicitacaoOficial = {
      origem: this.origem,

      pessoaId: this.origem === 'MEMBRO_EXISTENTE'
        ? this.membroSelecionado?.pessoaId ?? null
        : null,
      membroId: this.origem === 'MEMBRO_EXISTENTE'
        ? this.membroSelecionado?.membroId ?? null
        : null,

      pessoaNome: this.dados.pessoaNome.trim().toLocaleUpperCase('pt-BR'),
      pessoaNomePreferido: this.dados.pessoaNomePreferido.trim().toLocaleUpperCase('pt-BR'),
      pessoaCpf: this.dados.pessoaCpf,
      pessoaDataNascimento: this.dados.pessoaDataNascimento || null,
      pessoaEmail: this.dados.pessoaEmail,
      pessoaCelular: this.numeroInternacional(this.dados.pessoaCelular),
      pessoaTelefone: this.numeroInternacional(this.dados.pessoaTelefone),
      pessoaDtOrdenacaoPresbiteral: this.diretorEspiritual ? (this.dados.pessoaDtOrdenacaoPresbiteral || null) : null,
      pessoaMunicipioId: this.dados.pessoaMunicipioId || null,
      pessoaSubdivisaoLocalId: this.dados.pessoaSubdivisaoLocalId || null,
      pessoaCep: this.dados.pessoaCep || null,
      pessoaLogradouro: this.dados.pessoaLogradouro || null,
      pessoaNumeroLogradouro: this.dados.pessoaNumeroLogradouro || null,
      pessoaComplemento: this.dados.pessoaComplemento || null,
      pessoaBairro: this.dados.pessoaBairro || null,
      pessoaLocalidade: this.dados.pessoaLocalidade || null,

      dtIngresso: this.dados.dtIngresso || null,
      dtCompromisso: this.dados.dtCompromisso || null,
      pretoriano: this.dados.pretoriano,
      adjutor: this.dados.adjutor,
      mesc: this.dados.mesc,
      catequista: this.dados.catequista,
      coroinha: this.dados.coroinha,

      unidadeId: this.dados.unidadeId,
      cargoId: Number(this.dados.cargoId),
      numeroMandato: this.diretorEspiritual ? null : this.dados.numeroMandato,
      dataInicio: this.dados.dataInicio,
      dataFim: this.diretorEspiritual ? null : (this.dados.dataFim || null),

      justificativa: this.dados.justificativa
    };

    this.service
      .criar(payload)
      .pipe(
        finalize(() => {
          this.carregando = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (solicitacao) => {
          this.toastService.sucesso(
            `Proposta de oficial para "${solicitacao.nome}" enviada para analise.`
          );

          this.router.navigate(['/solicitacoes-oficiais']);
        },
        error: (error: HttpErrorResponse) => {
          this.toastService.erro(
            mensagemDeErro(
              error,
              'Nao foi possivel enviar a proposta.'
            )
          );
        }
      });
  }
}