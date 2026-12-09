import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, of } from 'rxjs';
import {
  Aniversariante,
  AtualizarOficial,
  CargoOficial,
  MESES,
  Oficial,
  OficialDetalhe,
  FiltrosOficiais,
  ResumoOficiais
} from '../../models/oficial.model';
import { OficialService } from '../../services/oficial.service';
import { MensagemAniversarioService, type MensagemAniversarioUnidade, corpoMensagemAniversario, mensagemAssinada, ASSINATURA_ANIVERSARIO } from '../../services/mensagem-aniversario.service';
import { type UnidadeOficialAcessivel } from '../../services/oficial.service';
import { ToastService } from '../../services/toast.service';
import { mensagemDeErro } from '../../services/usuario.service';
import { CadastroUnidadeService, PaisOpcao, UfOpcao, MunicipioOpcao, SubdivisaoLocalOpcao, CodigoPostalOpcao } from '../../services/cadastro-unidade.service';
import { Breadcrumb, ItemBreadcrumb } from '../../components/breadcrumb/breadcrumb';

type Aba = 'oficiais' | 'calendario';

@Component({
  selector: 'app-oficiais',
  imports: [FormsModule, RouterLink, Breadcrumb],
  templateUrl: './oficiais.html',
  styleUrl: './oficiais.scss'
})
export class Oficiais implements OnInit {

  aba: Aba = 'oficiais';

  readonly meses = MESES;

  oficiais: Oficial[] = [];
  cargos: CargoOficial[] = [];

  resumo: ResumoOficiais = {
    total: 0,
    totalCargos: 0,
    porCargo: [],
    aniversariantesMes: 0
  };

  filtros: FiltrosOficiais = {
    busca: '',
    cargo: '',
    somenteVigentes: false
  };

  carregando = false;
  tiposUnidades: Array<{codigo: string; nome: string}> = [];
  unidadesDisponiveis: UnidadeOficialAcessivel[] = [];
  tipoUnidadeSelecionado = '';
  unidadeIdSelecionada = '';
  carregandoUnidades = false;

  get unidadesFiltradasPorTipo(): UnidadeOficialAcessivel[] {
    return this.unidadesDisponiveis.filter(u => !this.tipoUnidadeSelecionado || u.tipo === this.tipoUnidadeSelecionado);
  }

  aoTrocarTipoUnidade(): void {
    this.unidadeIdSelecionada = '';
    this.cdr.detectChanges();
  }

  carregarUnidadesParaFiltro(): void {
    this.carregandoUnidades = true;
    this.oficialService.unidadesAcessiveis()
      .pipe(finalize(() => { this.carregandoUnidades = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: (unidades) => {
          this.unidadesDisponiveis = [...unidades].sort((a,b) => a.nome.localeCompare(b.nome, 'pt-BR'));
          // Catálogo completo vem de legio.tipo_unidade; as unidades são escopadas.
          this.cdr.detectChanges();
        },
        error: (error: HttpErrorResponse) => {
          this.toastService.erro(mensagemDeErro(error, 'Não foi possível consultar as unidades autorizadas.'));
        }
      });
  }

  private filtrosUnidades(): { unidadeId?: string; tipoUnidade?: string } {
    return {
      unidadeId: this.unidadeIdSelecionada || undefined,
      tipoUnidade: this.tipoUnidadeSelecionado || undefined
    };
  }

  podeEditarOficial(oficial: Oficial): boolean {
    return this.unidadesDisponiveis.some(u => u.id === oficial.unidadeId && u.podeEditar);
  }


  carregarTiposUnidades(): void {
    this.oficialService.tiposUnidades().subscribe({
      next: tipos => { this.tiposUnidades = tipos; this.cdr.detectChanges(); },
      error: (error: HttpErrorResponse) => {
        this.toastService.erro(mensagemDeErro(error, 'Falha ao consultar os tipos de unidade.'));
      }
    });
  }

  oficialEditando: OficialDetalhe | null = null;
  oficialExcluindo: OficialDetalhe | null = null;
  excluindo = false;
  paisesEdicao: PaisOpcao[] = [];
  ufsEdicao: UfOpcao[] = [];
  municipiosEdicao: MunicipioOpcao[] = [];
  subdivisoesEdicao: SubdivisaoLocalOpcao[] = [];
  paisIdEdicao = '';
  ufIdEdicao = '';
  buscandoCepEdicao = false;

  get diretorEspiritualEdicao(): boolean {
    const cargo = this.cargos.find(c => c.codigo === this.formularioEdicao?.cargo);
    return !!cargo && (/DIRETOR[_\s-]*ESPIRITUAL/i.test(cargo.codigo) || /DIRETOR\s+ESPIRITUAL/i.test(cargo.nome));
  }

  trocarPaisEdicao(): void {
    this.ufIdEdicao = '';
    if (this.formularioEdicao) { this.formularioEdicao.municipioId = null; this.formularioEdicao.subdivisaoLocalId = null; }
    this.ufsEdicao = []; this.municipiosEdicao = []; this.subdivisoesEdicao = [];
    if (this.paisIdEdicao) this.cadastro.listarUfs(this.paisIdEdicao).subscribe({
      next: itens => { this.ufsEdicao = itens; this.cdr.detectChanges(); },
      error: () => this.toastService.erro('Não foi possível consultar as divisões administrativas.')
    });
  }
  trocarUfEdicao(): void {
    if (this.formularioEdicao) { this.formularioEdicao.municipioId = null; this.formularioEdicao.subdivisaoLocalId = null; }
    this.municipiosEdicao = []; this.subdivisoesEdicao = [];
    if (this.ufIdEdicao) this.cadastro.listarMunicipios(this.ufIdEdicao).subscribe({
      next: itens => { this.municipiosEdicao = itens; this.cdr.detectChanges(); },
      error: () => this.toastService.erro('Não foi possível consultar os municípios.')
    });
  }
  trocarMunicipioEdicao(): void {
    if (!this.formularioEdicao) return;
    this.formularioEdicao.subdivisaoLocalId = null;
    this.subdivisoesEdicao = [];
    if (this.formularioEdicao.municipioId) this.cadastro.listarSubdivisoesLocais(this.formularioEdicao.municipioId).subscribe({
      next: itens => { this.subdivisoesEdicao = itens; this.cdr.detectChanges(); },
      error: () => this.toastService.erro('Não foi possível consultar as subdivisões.')
    });
  }
  consultarCepEdicao(): void {
    const dados = this.formularioEdicao;
    if (!dados || !this.paisIdEdicao || !dados.cep) return;
    this.buscandoCepEdicao = true;
    this.cadastro.buscarCodigosPostais(this.paisIdEdicao, dados.cep).pipe(
      finalize(() => { this.buscandoCepEdicao = false; this.cdr.detectChanges(); })
    ).subscribe({ next: resposta => {
      const item: CodigoPostalOpcao | undefined = resposta.resultados[0];
      if (!item) { this.toastService.erro('CEP não encontrado. Preencha manualmente.'); return; }
      dados.logradouro = item.logradouro || dados.logradouro;
      dados.bairro = item.bairro || dados.bairro;
      dados.localidade = item.localidade || dados.localidade;
      if (item.ufId) {
        this.ufIdEdicao = item.ufId;
        this.cadastro.listarUfs(this.paisIdEdicao).subscribe(v => { this.ufsEdicao = v; this.cdr.detectChanges(); });
        this.cadastro.listarMunicipios(item.ufId).subscribe(v => { this.municipiosEdicao = v; this.cdr.detectChanges(); });
      }
      dados.municipioId = item.municipioId || null;
      dados.subdivisaoLocalId = item.subdivisaoLocalId || null;
      if (item.municipioId) this.cadastro.listarSubdivisoesLocais(item.municipioId).subscribe(v => {this.subdivisoesEdicao = v; this.cdr.detectChanges();});
      this.cdr.detectChanges();
    }, error: () => this.toastService.erro('Falha na consulta do CEP.') });
  }

  private carregarCatalogosEndereco(dados: OficialDetalhe): void {
    this.paisIdEdicao = dados.paisId || '';
    this.ufIdEdicao = dados.ufId || '';
    this.cadastro.listarPaises().subscribe({
      next: paises => {
        this.paisesEdicao = paises;
        if (!this.paisIdEdicao) this.paisIdEdicao = paises.find(p => p.sigla === 'BR')?.id || '';
        if (this.paisIdEdicao) this.cadastro.listarUfs(this.paisIdEdicao).subscribe({
          next: ufs => { this.ufsEdicao = ufs; this.cdr.detectChanges(); }
        });
        if (this.ufIdEdicao) this.cadastro.listarMunicipios(this.ufIdEdicao).subscribe({
          next: municipios => { this.municipiosEdicao = municipios; this.cdr.detectChanges(); }
        });
        if (dados.municipioId) this.cadastro.listarSubdivisoesLocais(dados.municipioId).subscribe({
          next: subdivisoes => { this.subdivisoesEdicao = subdivisoes; this.cdr.detectChanges(); }
        });
        this.cdr.detectChanges();
      }, error: () => this.toastService.erro('Não foi possível carregar os países.')
    });
  }

  /**
   * Aceita +DDI (formato internacional) e números brasileiros antigos sem DDI.
   * O DDI 55 é presumido somente quando há DDD + número (10 ou 11 dígitos).
   * Para outros países, informe o código internacional com o sinal +.
   */
  private numeroInternacional(valor: string | null | undefined): string {
    const bruto = String(valor ?? '').trim();
    if (!bruto) return '';

    let digitos = bruto.replace(/\D/g, '');
    if (bruto.startsWith('00')) digitos = digitos.slice(2);
    if (!bruto.startsWith('+') && !bruto.startsWith('00') &&
        (digitos.length === 10 || digitos.length === 11)) {
      digitos = `55${digitos}`;
    }
    return digitos ? `+${digitos}` : '';
  }

  private telefoneInternacionalValido(valor: string | null | undefined): boolean {
    const numero = this.numeroInternacional(valor);
    if (!numero) return true; // Campo opcional.
    if (!/^\+[1-9]\d{7,14}$/.test(numero)) return false;
    const digitos = numero.slice(1);
    return !digitos.startsWith('55') || (digitos.length === 12 || digitos.length === 13);
  }

  /** Máscara brasileira +55 (DDD) NNNN-NNNN / NNNNN-NNNN; demais DDI: +dígitos. */
  formatarTelefoneInternacional(valor: string | null | undefined): string {
    const numero = this.numeroInternacional(valor);
    if (!numero) return '';
    const digitos = numero.slice(1).slice(0, 15);
    if (!digitos.startsWith('55')) return `+${digitos}`;

    const ddd = digitos.slice(2, 4);
    const local = digitos.slice(4);
    let exibicao = '+55';
    if (ddd) exibicao += ` (${ddd}${ddd.length === 2 ? ')' : ''}`;
    if (local) {
      const primeiroBloco = local.startsWith('9') || local.length > 8 ? 5 : 4;
      exibicao += ` ${local.slice(0, primeiroBloco)}`;
      if (local.length > primeiroBloco) exibicao += `-${local.slice(primeiroBloco)}`;
    }
    return exibicao;
  }

  prepararTelefoneEdicao(tipo: 'celular' | 'telefone'): void {
    if (!this.formularioEdicao) return;
    if (!this.formularioEdicao[tipo]) this.formularioEdicao[tipo] = '+55';
  }

  aoAlterarTelefoneEdicao(tipo: 'celular' | 'telefone', valor: string): void {
    if (!this.formularioEdicao) return;
    this.formularioEdicao[tipo] = this.formatarTelefoneInternacional(valor);
  }

  aoSairTelefoneEdicao(tipo: 'celular' | 'telefone'): void {
    if (!this.formularioEdicao) return;
    if (['', '+', '+55'].includes(String(this.formularioEdicao[tipo] ?? '').trim())) {
      this.formularioEdicao[tipo] = null;
    }
  }

  formularioEdicao: AtualizarOficial | null = null;
  carregandoEdicao = false;
  salvandoEdicao = false;

  get unidadesEditaveis(): UnidadeOficialAcessivel[] {
    return this.unidadesDisponiveis.filter(u => u.podeEditar);
  }

  fecharEdicao(): void {
    if (this.salvandoEdicao) return;
    this.oficialEditando = null;
    this.formularioEdicao = null;
  }

  salvarEdicao(): void {
    if (!this.oficialEditando || !this.formularioEdicao || this.salvandoEdicao) return;
    const dados = this.formularioEdicao;
    if (!dados.nome.trim() || !dados.unidadeId || !dados.cargo || !dados.dataInicio) {
      this.toastService.erro('Preencha nome, unidade, cargo e data de início.');
      return;
    }
    for (const [rotulo, valor] of [
      ['Celular', dados.celular],
      ['Telefone', dados.telefone]
    ] as const) {
      if (!this.telefoneInternacionalValido(valor)) {
        this.toastService.erro(
          `${rotulo} inválido. Informe DDI, DDD e número, por exemplo +5561999878150.`
        );
        return;
      }
    }

    // O formulário conserva a máscara; somente o payload usa E.164.
    const payload: AtualizarOficial = {
      ...dados,
      celular: this.numeroInternacional(dados.celular) || null,
      telefone: this.numeroInternacional(dados.telefone) || null
    };
    this.salvandoEdicao = true;
    this.oficialService.atualizar(this.oficialEditando.id, payload).pipe(
      finalize(() => { this.salvandoEdicao = false; this.cdr.detectChanges(); })
    ).subscribe({
      next: () => {
        this.toastService.sucesso('Dados do oficial atualizados com sucesso.');
        this.oficialEditando = null;
        this.formularioEdicao = null;
        this.carregar();
        this.carregarResumo();
        this.carregarAniversariantes();
      },
      error: (error: HttpErrorResponse) => {
        this.toastService.erro(mensagemDeErro(error, 'Não foi possível atualizar o oficial.'));
      }
    });
  }

  // ---- Calend\u00E1rio ----
  aniversariantes: Aniversariante[] = [];
  carregandoAniversariantes = false;
  mesSelecionado = new Date().getMonth() + 1;

  // ---- WhatsApp ----
  /**
   * Template padrao da mensagem de parabens.
   *
   * Todo caractere nao-ASCII (acentos e emoji) usa escape Unicode.
   * Motivo: se o arquivo for salvo em Latin-1/Windows-1252 por algum
   * editor, os bytes viram invalidos e o WhatsApp exibe o caractere de substituicao. Com
   * escape, o arquivo e 100% ASCII e nada pode corromper.
   *
   * Variaveis: {nome} {cargo} {unidade} {idade} {ano}
   */
  readonly templatePadrao =
    'Feliz anivers\u00E1rio, {nome}! \u{1F389}\n\n' +
    'Em nome de toda a fam\u00EDlia legion\u00E1ria da unidade {unidade}, ' +
    'desejamos a voc\u00EA um dia aben\u00E7oado e um novo ano ' +
    'de gra\u00E7as.\n\n' +
    'Que Nossa Senhora o(a) acompanhe sempre.\n\n' +
    'Com carinho, Salve Maria!\n\n' +
    'SysLegiomariae - Sistema da Legi\u00E3o de Maria';


  /** Rascunho editável: o rodapé institucional nunca integra o textarea. */
  templateMensagem = corpoMensagemAniversario(this.templatePadrao);
  readonly assinaturaObrigatoria = ASSINATURA_ANIVERSARIO;
  mensagensPorUnidade: Record<string, MensagemAniversarioUnidade> = {};
  unidadeMensagemId = '';
  carregandoMensagensUnidade = false;
  private versaoMensagensUnidade = 0;
  salvandoTemplate = false;

  get unidadesComAniversariantes(): Array<{ id: string; nome: string; tipo: string }> {
    const unidades = new Map<string, { id: string; nome: string; tipo: string }>();
    for (const pessoa of this.aniversariantes) {
      if (pessoa.unidadeId && !unidades.has(pessoa.unidadeId)) {
        unidades.set(pessoa.unidadeId, {
          id: pessoa.unidadeId, nome: pessoa.unidadeNome, tipo: pessoa.unidadeTipo
        });
      }
    }
    return [...unidades.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  get mensagemModeloSelecionada(): string {
    return this.mensagensPorUnidade[this.unidadeMensagemId]?.mensagem || this.templatePadrao;
  }

  get podeEditarTemplate(): boolean {
    return !this.carregandoMensagensUnidade && this.mensagensPorUnidade[this.unidadeMensagemId]?.podeEditar === true;
  }

  get pessoaPreviaMensagem(): Aniversariante | null {
    const pessoas = this.aniversariantes.filter(p => p.unidadeId === this.unidadeMensagemId);
    return pessoas.find(p => this.ehAniversarioHoje(p)) || pessoas[0] || null;
  }

  selecionarUnidadeMensagem(unidadeId: string): void {
    if (this.salvandoTemplate) return;
    this.unidadeMensagemId = unidadeId;
    this.editandoTemplate = false;
    this.templateMensagem = corpoMensagemAniversario(this.mensagemModeloSelecionada);
  }

  private carregarMensagensUnidade(): void {
    const ids = this.unidadesComAniversariantes.map(u => u.id);
    const versao = ++this.versaoMensagensUnidade;
    const unidadeAnterior = this.unidadeMensagemId;
    this.unidadeMensagemId = ids.includes(unidadeAnterior) ? unidadeAnterior : (ids[0] || '');
    this.editandoTemplate = false;
    this.templateMensagem = corpoMensagemAniversario(this.templatePadrao);
    this.mensagensPorUnidade = {};
    if (!ids.length) { this.carregandoMensagensUnidade = false; return; }
    this.carregandoMensagensUnidade = true;
    this.mensagemAniversarioService.listar(ids).pipe(
      finalize(() => { if (versao === this.versaoMensagensUnidade) { this.carregandoMensagensUnidade = false; this.cdr.detectChanges(); } })
    ).subscribe({
      next: modelos => {
        if (versao !== this.versaoMensagensUnidade) return;
        this.mensagensPorUnidade = Object.fromEntries(modelos.map(x => [x.unidadeId, x]));
        this.templateMensagem = corpoMensagemAniversario(this.mensagemModeloSelecionada);
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        if (versao === this.versaoMensagensUnidade) this.toastService.erro(
          mensagemDeErro(erro, 'Não foi possível carregar a mensagem de aniversário das unidades.')
        );
      }
    });
  }

  /** Se falso, mostra a pre-visualizacao; se true, o campo de texto. */
  editandoTemplate = false;

  itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Conselhos-Praesidia', routerLink: '/afiliacao', icone: 'bi-diagram-3' },
    { label: 'Oficiais', routerLink: '/oficiais', icone: 'bi-people' }
  ];
  
  /** Chips de vari\u00E1veis exibidos abaixo do campo de texto. */
  readonly variaveisTemplate = [
    '{nome}',
    '{cargo}',
    '{unidade}',
    '{idade}',
    '{ano}'
  ];

  constructor(
    private oficialService: OficialService,
    private mensagemAniversarioService: MensagemAniversarioService,
    private cadastro: CadastroUnidadeService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.carregarUnidadesParaFiltro();
    this.carregarTiposUnidades();
    this.carregarCargos();
    this.carregar();
    this.carregarResumo();
  }

  get nomeMesSelecionado(): string {
    return this.meses[this.mesSelecionado - 1] ?? '';
  }

  /**
   * Cat\u00E1logo de cargos de oficial \u2014 alimenta o filtro e os chips
   * de resumo. Buscado uma \u00FAnica vez.
   */
  carregarCargos(): void {
    this.oficialService
      .cargos()
      .subscribe({
        next: (cargos) => {
          this.cargos = cargos;
        },
        error: () => {
          // Sem os cargos o filtro fica vazio, mas a lista carrega.
          this.cargos = [];
        }
      });
  }

  carregar(): void {
    this.carregando = true;

    this.oficialService
      .listar({ ...this.filtros, ...this.filtrosUnidades() })
      .pipe(
        finalize(() => {
          this.carregando = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (oficiais) => {
          this.oficiais = oficiais;
        },
        error: (error: HttpErrorResponse) => {
          this.oficiais = [];

          this.toastService.erro(
            mensagemDeErro(
              error,
              'N\u00E3o foi poss\u00EDvel carregar os oficiais.'
            )
          );
        }
      });
  }

  private carregarResumo(): void {
    this.oficialService
      .resumo(undefined, this.filtrosUnidades())
      .subscribe({
        next: (resumo) => {
          this.resumo = resumo;
          this.cdr.detectChanges();
        },
        error: () => {
          // O resumo é acessório: se falhar, a lista continua.
        }
      });
  }

  /** Total de meses em anos e meses, para exibir na coluna. */
  tempoMandato(oficial: Oficial): string {
    const meses = oficial.mesesMandato ?? 0;

    if (meses <= 0) {
      return 'Rec\u00E9m-empossado';
    }

    const anos = Math.floor(meses / 12);
    const resto = meses % 12;

    if (anos === 0) {
      return `${resto} ${resto === 1 ? 'm\u00EAs' : 'meses'}`;
    }

    if (resto === 0) {
      return `${anos} ${anos === 1 ? 'ano' : 'anos'}`;
    }

    return `${anos} ${anos === 1 ? 'ano' : 'anos'} e ${resto} ${
      resto === 1 ? 'm\u00EAs' : 'meses'
    }`;
  }

  aniversario(oficial: Oficial): string {
    if (!oficial.diaAniversario || !oficial.mesAniversario) {
      return '-';
    }

    const dia = String(oficial.diaAniversario).padStart(2, '0');
    const mes = String(oficial.mesAniversario).padStart(2, '0');

    return `${dia}/${mes}`;
  }

  trocarAba(aba: Aba): void {
    this.aba = aba;

    if (aba === 'calendario' && this.aniversariantes.length === 0) {
      this.carregarAniversariantes();
    }
  }

  filtrar(): void {
    this.carregar();
    this.carregarResumo();
    if (this.aba === 'calendario') this.carregarAniversariantes();
  }

  limparFiltros(): void {
    this.tipoUnidadeSelecionado = '';
    this.unidadeIdSelecionada = '';
    this.filtros = {
      busca: '',
      cargo: '',
      somenteVigentes: false
    };

    this.carregar();
    this.carregarResumo();
    if (this.aba === 'calendario') this.carregarAniversariantes();
  }

  carregarAniversariantes(): void {
    this.carregandoAniversariantes = true;

    this.oficialService
      .aniversariantes(this.mesSelecionado, undefined, this.filtrosUnidades())
      .pipe(
        finalize(() => {
          this.carregandoAniversariantes = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (aniversariantes) => {
          this.aniversariantes = aniversariantes;
          this.carregarMensagensUnidade();
        },
        error: (error: HttpErrorResponse) => {
          this.aniversariantes = [];
          this.mensagensPorUnidade = {};
          this.unidadeMensagemId = '';

          this.toastService.erro(
            mensagemDeErro(
              error,
              'N\u00E3o foi poss\u00EDvel carregar os aniversariantes.'
            )
          );
        }
      });
  }

  /** Agrupa os aniversariantes por dia do m\u00EAs. */
  get aniversariantesPorDia(): Array<{
    dia: number;
    pessoas: Aniversariante[];
  }> {

    const mapa = new Map<number, Aniversariante[]>();

    for (const pessoa of this.aniversariantes) {
      const lista = mapa.get(pessoa.dia) ?? [];
      lista.push(pessoa);
      mapa.set(pessoa.dia, lista);
    }

    return Array.from(mapa.entries())
      .map(([dia, pessoas]) => ({ dia, pessoas }))
      .sort((a, b) => a.dia - b.dia);
  }

  /** Busca se tem aniversariante hoje */
  get aniversarianteDeHoje(): Aniversariante | null {
    return (
      this.aniversariantes.find(pessoa =>
        this.ehAniversarioHoje(pessoa)
      ) ?? null
    );
  }

  get diasComAniversario(): Set<number> {
    return new Set(
      this.aniversariantes.map((pessoa) => pessoa.dia)
    );
  }

  /** So o mes atual permite enviar parabens. */
  get ehMesAtual(): boolean {
    return this.mesSelecionado === new Date().getMonth() + 1;
  }

  /** Grade do m\u00EAs: 6 semanas por 7 dias, com null nas c\u00E9lulas vazias. */
  get gradeDoMes(): Array<Array<number | null>> {

    const ano = new Date().getFullYear();

    const primeiroDia = new Date(ano, this.mesSelecionado - 1, 1);
    const diasNoMes = new Date(
      ano,
      this.mesSelecionado,
      0
    ).getDate();

    const inicioSemana = primeiroDia.getDay();

    const celulas: Array<number | null> = [];

    for (let i = 0; i < inicioSemana; i++) {
      celulas.push(null);
    }

    for (let dia = 1; dia <= diasNoMes; dia++) {
      celulas.push(dia);
    }

    while (celulas.length % 7 !== 0) {
      celulas.push(null);
    }

    const semanas: Array<Array<number | null>> = [];

    for (let i = 0; i < celulas.length; i += 7) {
      semanas.push(celulas.slice(i, i + 7));
    }

    return semanas;
  }

  ehHoje(dia: number): boolean {
    const hoje = new Date();

    return (
      hoje.getDate() === dia &&
      hoje.getMonth() + 1 === this.mesSelecionado
    );
  }

  // ==================================================
  // WHATSAPP
  // ==================================================

  /**
   * Somente d\u00EDgitos, com DDI 55 quando o n\u00FAmero parece
   * brasileiro sem c\u00F3digo de pa\u00EDs.
   */
  private normalizarTelefone(bruto: string | null): string {
    if (!bruto || !this.telefoneInternacionalValido(bruto)) return '';
    return this.numeroInternacional(bruto).slice(1); // wa.me recebe somente dígitos.
  }

  /**
   * O aniversario e hoje?
   *
   * Compara dia e mes do aniversario com a data atual. O envio de
   * parabens fica liberado apenas no proprio dia. Antes disso a
   * mensagem seria adiantada, e depois seria atrasada.
   */
  ehAniversarioHoje(pessoa: Aniversariante): boolean {
    const hoje = new Date();

    return (
      pessoa.dia === hoje.getDate() &&
      pessoa.mes === hoje.getMonth() + 1
    );
  }

  /** Explica por que o envio esta bloqueado. */
  motivoBloqueio(pessoa: Aniversariante): string {
    if (this.ehAniversarioHoje(pessoa)) {
      return '';
    }

    const hoje = new Date();

    const atual =
      hoje.getFullYear() * 10000 +
      (hoje.getMonth() + 1) * 100 +
      hoje.getDate();

    const alvo =
      hoje.getFullYear() * 10000 +
      pessoa.mes * 100 +
      pessoa.dia;

    return alvo > atual
      ? 'Anivers\u00E1rio ainda n\u00E3o chegou'
      : 'A data j\u00E1 passou';
  }

  /** Troca as vari\u00E1veis do template pelos dados do oficial. */
  montarMensagem(pessoa: Aniversariante | null): string {
    if (!pessoa) {
      return mensagemAssinada(this.mensagemModeloSelecionada);
    }

    // Exibir a natureza da unidade junto ao nome na previa e no WhatsApp.
    // Exemplo: PRAESIDIUM NOSSA SENHORA DE LOURDES.
    const tipoUnidade = (pessoa.unidadeTipo || '').trim();
    const nomeUnidade = (pessoa.unidadeNome || '').trim();
    const unidadeCompleta = tipoUnidade && !nomeUnidade.toLocaleUpperCase('pt-BR').startsWith(`${tipoUnidade.toLocaleUpperCase('pt-BR')} `)
      ? `${tipoUnidade} ${nomeUnidade}`.trim()
      : nomeUnidade || tipoUnidade;

    const modelo = this.mensagensPorUnidade[pessoa.unidadeId]?.mensagem || this.templatePadrao;
    return mensagemAssinada(modelo)
      .replace(/{nome}/g, pessoa.nomePreferido || pessoa.nome)
      .replace(/{nomeCompleto}/g, pessoa.nome)
      .replace(/{cargo}/g, pessoa.cargoNome)
      .replace(/{unidade}/g, unidadeCompleta)
      .replace(/{idade}/g, String(pessoa.idadeCompleta))
      .replace(/{ano}/g, String(new Date().getFullYear()));
  }

  /** Pr\u00E9via da mensagem j\u00E1 com os dados substitu\u00EDdos. */
  previaMensagem(pessoa: Aniversariante | null): string {
    return this.montarMensagem(pessoa);
  }

  /**
   * Abre o WhatsApp (web ou app) com a mensagem pronta.
   *
   * Usa a URL universal `wa.me`, que encaminha para o WhatsApp Web
   * no desktop e para o aplicativo no celular.
   */
  abrirWhatsapp(pessoa: Aniversariante): void {
    const telefone = this.normalizarTelefone(
      pessoa.celular || pessoa.telefone
    );

    const mensagem = this.montarMensagem(pessoa);

    if (!telefone) {
      this.toastService.erro(
        'Esta pessoa n\u00E3o possui celular cadastrado.'
      );
      return;
    }

    const url =
      `https://wa.me/${telefone}` +
      `?text=${encodeURIComponent(mensagem)}`;

    window.open(url, '_blank', 'noopener');
  }

  editarTemplate(): void {
    if (!this.podeEditarTemplate) return;
    this.templateMensagem = corpoMensagemAniversario(this.mensagemModeloSelecionada);
    this.editandoTemplate = true;
  }

  /** Salva no PostgreSQL o modelo compartilhado da unidade selecionada. */
  salvarTemplate(): void {
    if (!this.podeEditarTemplate || !this.unidadeMensagemId || this.salvandoTemplate) return;
    if (!this.templateMensagem.trim()) {
      this.toastService.erro('Informe o texto da mensagem antes de salvar.');
      return;
    }
    const unidadeId = this.unidadeMensagemId;
    this.salvandoTemplate = true;
    this.mensagemAniversarioService.salvar(unidadeId, this.templateMensagem).pipe(
      finalize(() => { this.salvandoTemplate = false; this.cdr.detectChanges(); })
    ).subscribe({
      next: modelo => {
        this.mensagensPorUnidade[modelo.unidadeId] = modelo;
        this.editandoTemplate = false;
        this.toastService.sucesso('Mensagem de aniversário salva para a unidade.');
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => this.toastService.erro(
        mensagemDeErro(erro, 'Não foi possível salvar a mensagem da unidade.')
      )
    });
  }

  restaurarTemplate(): void {
    // Restaura o corpo padrão no editor; exige clicar em Salvar para persistir.
    this.templateMensagem = corpoMensagemAniversario(this.templatePadrao);
  }

  inserirVariavel(variavel: string): void {
    this.templateMensagem = `${this.templateMensagem} ${variavel}`;
  }

  // ==================================================
  // ACOES DA LINHA (aba Oficiais)
  // ==================================================

  /**
   * Abre o WhatsApp com uma mensagem simples de contato.
   *
   * Diferente do envio de parabens (que usa o template
   * editavel), aqui a mensagem e direta, sem variaveis.
   */
  abrirWhatsappOficial(oficial: Oficial): void {
    const telefone = this.normalizarTelefone(
      oficial.celular || oficial.telefone
    );

    if (!telefone) {
      this.toastService.erro(
        'Este oficial n\u00E3o possui celular ou telefone cadastrado.'
      );
      return;
    }

    const nome = oficial.nomePreferido || oficial.nome;

    const mensagem =
      `Ol\u00E1, ${nome}! Falamos do Sys Legio Mariae.`;

    const url =
      `https://wa.me/${telefone}` +
      `?text=${encodeURIComponent(mensagem)}`;

    window.open(url, '_blank', 'noopener');
  }

  editarOficial(oficial: Oficial): void {
    if (!this.podeEditarOficial(oficial)) return;
    this.carregandoEdicao = true;
    this.oficialService.obter(oficial.id).pipe(
      finalize(() => { this.carregandoEdicao = false; this.cdr.detectChanges(); })
    ).subscribe({
      next: dados => {
        if (!dados.podeEditar) {
          this.toastService.erro('Sem permissão para editar este oficial.');
          return;
        }
        this.oficialEditando = dados;
        this.formularioEdicao = {
          nome: dados.nome,
          nomePreferido: dados.nomePreferido,
          email: dados.email,
          celular: dados.celular ? this.formatarTelefoneInternacional(dados.celular) : null,
          telefone: dados.telefone ? this.formatarTelefoneInternacional(dados.telefone) : null,
          dataNascimento: dados.dataNascimento,
          dtOrdenacaoPresbiteral: dados.dtOrdenacaoPresbiteral,
          municipioId: dados.municipioId,
          subdivisaoLocalId: dados.subdivisaoLocalId,
          cep: dados.cep, localidade: dados.localidade, logradouro: dados.logradouro,
          numeroLogradouro: dados.numeroLogradouro, complemento: dados.complemento, bairro: dados.bairro,
          unidadeId: dados.unidadeId,
          cargo: dados.cargo,
          numeroMandato: dados.numeroMandato,
          dataInicio: dados.dataInicio,
          dataFim: dados.dataFim
        };
        this.carregarCatalogosEndereco(dados);
        this.cdr.detectChanges();
      },
      error: (error: HttpErrorResponse) => this.toastService.erro(
        mensagemDeErro(error, 'Não foi possível obter os dados do oficial.')
      )
    });
  }

  excluirOficial(oficial: Oficial): void {
    if (!this.podeEditarOficial(oficial)) return;
    this.oficialService.obter(oficial.id).subscribe({
      next: dados => {
        if (!dados.podeEditar) { this.toastService.erro('Sem autorização para excluir.'); return; }
        this.oficialExcluindo = dados;
        this.cdr.detectChanges();
      }, error: erro => this.toastService.erro(mensagemDeErro(erro, 'Não foi possível consultar o oficial.'))
    });
  }
  confirmarExclusao(): void {
    const oficial = this.oficialExcluindo;
    if (!oficial || this.excluindo) return;
    this.excluindo = true;
    this.oficialService.encerrar(oficial.id).pipe(finalize(() => {
      this.excluindo = false; this.cdr.detectChanges();
    })).subscribe({
      next: () => {
        this.oficialExcluindo = null;
        this.toastService.sucesso('Mandato encerrado. Dados pessoais e membro preservados.');
        this.carregar(); this.carregarResumo(); this.carregarAniversariantes();
      }, error: erro => this.toastService.erro(mensagemDeErro(erro, 'Não foi possível encerrar o mandato.'))
    });
  }

  trocarMes(valor: number): void {
    this.mesSelecionado = valor;
    this.carregarAniversariantes();
    this.carregarResumo();
  }
}