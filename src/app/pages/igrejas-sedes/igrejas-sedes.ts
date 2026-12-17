import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, forkJoin } from 'rxjs';
import {
  CadastroUnidadeService, CodigoPostalOpcao, CriarIgrejaRequest,
  IgrejaOpcao, MunicipioOpcao, PaisOpcao, SubdivisaoLocalOpcao,
  UfOpcao, UnidadeVinculadaIgreja
} from '../../services/cadastro-unidade.service';
import { mensagemDeErro } from '../../services/usuario.service';
import { ToastService } from '../../services/toast.service';
import { EstruturaEclesiasticaService } from '../../services/estrutura-eclesiastica.service';
import { EstruturaEclesiastica } from '../../models/estrutura-eclesiastica.model';
import { Breadcrumb, ItemBreadcrumb } from '../../components/breadcrumb/breadcrumb';
import { IgrejasSedesDashboard } from '../igrejas-sedes-dashboard/igrejas-sedes-dashboard';

type FormularioIgreja = {
  nome: string; padre: string; paisId: string; ufId: string; municipioId: string;
  subdivisaoLocalId: string; codigoPostal: string; logradouro: string;
  numeroLogradouro: string; complemento: string; bairro: string;
  celular: string; telefone: string; telefone2: string; email: string; site: string;
  distanciaConselho: number | null; horasDistanciaConselho: string;
  estruturaEclesiasticaId: string; estruturaEclesiasticaAdicionalId: string; igrejaSuperiorId: string;
};

@Component({
  selector: 'app-igrejas-sedes',
  standalone: true,
  imports: [FormsModule, Breadcrumb, IgrejasSedesDashboard],
  templateUrl: './igrejas-sedes.html',
  styleUrl: './igrejas-sedes.scss'
})
export class IgrejasSedes implements OnInit {
  readonly itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Igrejas/Sedes', routerLink: '/igrejas-sedes', icone: 'bi-building' }
  ];

  paises: PaisOpcao[] = [];
  ufs: UfOpcao[] = [];
  municipios: MunicipioOpcao[] = [];
  subdivisoes: SubdivisaoLocalOpcao[] = [];
  igrejas: IgrejaOpcao[] = [];
  estruturasEclesiasticas: EstruturaEclesiastica[] = [];
  podeEditarEstruturaEclesiastica = false;
  paisId = '';
  ufId = '';
  municipioId = '';
  subdivisaoLocalId = '';
  igrejaId = '';
  filtroIgreja = '';
  filtroVinculoUnidade: 'todos' | 'com' | 'sem' = 'todos';
  filtroDioceseId = '';
  filtroVicariatoId = '';
  filtroSetorId = '';
  igrejaSelecionada: IgrejaOpcao | null = null;
  unidadesVinculadas: UnidadeVinculadaIgreja[] = [];
  podeEditar = false;
  editando = false;
  criando = false;
  pesquisaExecutada = false;
  exibirDashboard = false;
  pesquisando = false;
  carregandoDetalhes = false;
  salvando = false;
  pesquisandoCep = false;
  cepResultados: CodigoPostalOpcao[] = [];
  avisoCep = '';
  erro = '';
  formulario: FormularioIgreja = this.criarFormulario();
  pesquisaEstrutura = '';
  mostrarSugestoesEstrutura = false;
  edicaoUfs: UfOpcao[] = [];
  edicaoMunicipios: MunicipioOpcao[] = [];
  edicaoSubdivisoes: SubdivisaoLocalOpcao[] = [];
  private buscaSeq = 0;
  private edicaoSeq = 0;
  private cepSeq = 0;
  private detalheSeq = 0;

  // Modal independente: nao altera a igreja selecionada para cadastro/edicao.
  igrejaModalUnidades: IgrejaOpcao | null = null;
  unidadesModal: UnidadeVinculadaIgreja[] = [];
  carregandoUnidadesModal = false;
  erroUnidadesModal = '';
  private modalSeq = 0;
  private focoAnteriorModal: HTMLElement | null = null;

  @ViewChild('janelaModalUnidades')
  private janelaModalUnidades?: ElementRef<HTMLElement>;

  @ViewChild('painelCadastroIgreja')
  private painelCadastroIgreja?: ElementRef<HTMLElement>;

  constructor(
    private cadastro: CadastroUnidadeService,
    private estruturaEclesiasticaService: EstruturaEclesiasticaService,
    private toast: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.estruturaEclesiasticaService.listar().subscribe({
      next: estruturas => { this.estruturasEclesiasticas = estruturas; if (this.editando) this.restaurarPesquisaEstrutura(); this.cdr.detectChanges(); },
      error: () => this.toast.erro('Não foi possível carregar a Estrutura Eclesiástica.')
    });
    this.estruturaEclesiasticaService.permissoes().subscribe({
      next: permissao => { this.podeEditarEstruturaEclesiastica = permissao.editar; this.cdr.detectChanges(); },
      error: () => { this.podeEditarEstruturaEclesiastica = false; this.cdr.detectChanges(); }
    });
    this.cadastro.listarPaises().subscribe({
      next: paises => { this.paises = paises; this.cdr.detectChanges(); },
      error: erro => this.mostrarErro(erro, 'Não foi possível carregar os países.')
    });
  }

  /** Total de unidades ativas retornado pela API (sem confundir ausente com zero). */
  totalUnidadesDaIgreja(igreja: IgrejaOpcao): number | null {
    // Compatibilidade com respostas camelCase e snake_case.
    const dados = igreja as IgrejaOpcao & {
      total_conselhos?: number | string | null;
      total_praesidia?: number | string | null;
    };
    const conselhos = dados.totalConselhos ?? dados.total_conselhos;
    const praesidia = dados.totalPraesidia ?? dados.total_praesidia;
    if (conselhos == null || praesidia == null ||
        String(conselhos).trim() === '' || String(praesidia).trim() === '') {
      return null;
    }
    const totalConselhos = Number(conselhos);
    const totalPraesidia = Number(praesidia);
    return Number.isFinite(totalConselhos) && Number.isFinite(totalPraesidia)
      ? totalConselhos + totalPraesidia
      : null;
  }

  get totalIgrejasSemContagem(): number {
    if (this.filtroVinculoUnidade === 'todos') return 0;
    return this.igrejas.filter(i => this.totalUnidadesDaIgreja(i) === null).length;
  }

  /** Nome do país para apresentação e ordenação das igrejas. */
  nomePaisDaIgreja(igreja: IgrejaOpcao): string {
    const nomeDaApi = (igreja as IgrejaOpcao & { paisNome?: string | null }).paisNome;
    return nomeDaApi?.trim() ||
      this.paises.find(p => p.id === igreja.paisId)?.nome || 'Não informado';
  }

  /** Ordem: país, UF, município, subdivisão e nome da igreja/sede. */
  /** Diferencia igrejas homônimas sem exigir pesquisa pelo endereço. */
  enderecoIdentificacaoIgreja(igreja: IgrejaOpcao): string {
    const partes = [
      igreja.logradouro?.trim(),
      igreja.numeroLogradouro?.trim() ? `nº ${igreja.numeroLogradouro.trim()}` : '',
      igreja.complemento?.trim(),
      igreja.bairro?.trim()
    ].filter((parte): parte is string => Boolean(parte));
    const endereco = partes.join(', ');
    const regiao = igreja.subdivisaoLocalNome?.trim() || '';
    const local = [regiao, igreja.municipioNome?.trim(), igreja.ufSigla?.trim()]
      .filter((parte): parte is string => Boolean(parte)).join(' / ');
    const cep = igreja.codigoPostal?.trim() ? `CEP ${igreja.codigoPostal.trim()}` : '';
    return [endereco || 'Endereço não informado', local, cep].filter(Boolean).join(' — ');
  }

  alternarDashboard(): void {
    this.exibirDashboard = !this.exibirDashboard;
  }

  get descricaoFiltroDashboard(): string {
    const partes: string[] = [];
    const diocese = this.estruturasEclesiasticas.find(e => String(e.id) === this.filtroDioceseId);
    const vicariato = this.estruturasEclesiasticas.find(e => String(e.id) === this.filtroVicariatoId);
    const setor = this.estruturasEclesiasticas.find(e => String(e.id) === this.filtroSetorId);
    const pais = this.paises.find(e => String(e.id) === this.paisId);
    const uf = this.ufs.find(e => String(e.id) === this.ufId);
    const municipio = this.municipios.find(e => String(e.id) === this.municipioId);
    const subdivisao = this.subdivisoes.find(e => String(e.id) === this.subdivisaoLocalId);
    if (pais) partes.push(pais.nome);
    if (uf) partes.push(uf.sigla || uf.nome);
    if (municipio) partes.push(municipio.nome);
    if (subdivisao) partes.push(subdivisao.nome);
    if (diocese) partes.push(diocese.nome);
    if (vicariato) partes.push(vicariato.nome);
    if (setor) partes.push(setor.nome);
    if (this.filtroIgreja.trim()) partes.push(`Nome contém: ${this.filtroIgreja.trim()}`);
    if (this.filtroVinculoUnidade === 'com') partes.push('Com unidade legionária');
    if (this.filtroVinculoUnidade === 'sem') partes.push('Sem unidade legionária');
    return partes.join(' • ') || 'Todas as localidades e estruturas disponíveis';
  }

  get igrejasFiltradas(): IgrejaOpcao[] {
    const filtro = this.normalizar(this.filtroIgreja);
    const comparar = (a: string, b: string): number =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true });
    return this.igrejas.filter(i => {
      if (filtro && !this.normalizar(i.nome).includes(filtro)) return false;
      // O cadastro pode apontar para a Diocese, para o Vicariato ou para o Setor.
      // Seleções nos níveis superiores incluem toda a árvore subordinada.
      const filtroEstrutura = this.filtroSetorId || this.filtroVicariatoId || this.filtroDioceseId;
      if (filtroEstrutura && !this.estruturaPertenceAoRamo(i.estruturaEclesiasticaId, filtroEstrutura)) return false;
      if (this.filtroVinculoUnidade === 'todos') return true;
      const total = this.totalUnidadesDaIgreja(i);
      if (total === null) return false;
      return this.filtroVinculoUnidade === 'sem' ? total === 0 : total > 0;
    }).sort((a, b) =>
      comparar(this.nomePaisDaIgreja(a), this.nomePaisDaIgreja(b)) ||
      comparar(a.ufNome || a.ufSigla || '', b.ufNome || b.ufSigla || '') ||
      comparar(a.municipioNome || '', b.municipioNome || '') ||
      comparar(a.subdivisaoLocalNome || '', b.subdivisaoLocalNome || '') ||
      comparar(a.nome, b.nome) || comparar(a.id, b.id)
    );
  }

  /** Tipos eclesiásticos são identificados por código, nunca pelo texto exibido. */
  get diocesesDisponiveis(): EstruturaEclesiastica[] {
    return this.ordenarEstruturas(this.estruturasEclesiasticas.filter(e =>
      e.ativo && ['DIOCESE', 'ARQUIDIOCESE', 'ORDINARIADO_MILITAR'].includes(e.tipoCodigo)));
  }

  get vicariatosDisponiveis(): EstruturaEclesiastica[] {
    if (!this.filtroDioceseId) return [];
    return this.ordenarEstruturas(this.estruturasEclesiasticas.filter(e =>
      e.ativo && e.tipoCodigo.startsWith('VICARIATO') &&
      this.estruturaPertenceAoRamo(e.id, this.filtroDioceseId) && e.id !== this.filtroDioceseId));
  }

  get setoresDisponiveis(): EstruturaEclesiastica[] {
    if (!this.filtroVicariatoId) return [];
    return this.ordenarEstruturas(this.estruturasEclesiasticas.filter(e =>
      e.ativo && ['FORANIA', 'SETOR', 'REGIAO_PASTORAL', 'DISTRITO_PASTORAL', 'DECANATO'].includes(e.tipoCodigo) &&
      this.estruturaPertenceAoRamo(e.id, this.filtroVicariatoId) && e.id !== this.filtroVicariatoId));
  }

  private ordenarEstruturas(estruturas: EstruturaEclesiastica[]): EstruturaEclesiastica[] {
    return estruturas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' }));
  }

  /** Inclui a própria estrutura e seus antecessores; protege contra ciclos/dados incompletos. */
  private estruturaPertenceAoRamo(estruturaId: string | null | undefined, ancestralId: string): boolean {
    if (!estruturaId) return false;
    const porId = new Map(this.estruturasEclesiasticas.map(e => [e.id, e]));
    const visitados = new Set<string>();
    let atual: string | null = estruturaId;
    while (atual && !visitados.has(atual)) {
      if (atual === ancestralId) return true;
      visitados.add(atual);
      atual = porId.get(atual)?.estruturaSuperiorId ?? null;
    }
    return false;
  }

  aoTrocarDiocese(): void {
    this.filtroVicariatoId = '';
    this.filtroSetorId = '';
    this.aoTrocarFiltroVinculo();
  }

  aoTrocarVicariato(): void {
    this.filtroSetorId = '';
    this.aoTrocarFiltroVinculo();
  }

  aoTrocarSetor(): void {
    this.aoTrocarFiltroVinculo();
  }

  aoTrocarFiltroVinculo(): void {
    this.erro = '';
    // Remove uma seleção que deixou de fazer parte do filtro atual.
    if (this.igrejaId && !this.igrejasFiltradas.some(i => i.id === this.igrejaId)) {
      ++this.detalheSeq;
      this.igrejaId = '';
      this.igrejaSelecionada = null;
      this.unidadesVinculadas = [];
      this.podeEditar = false;
      this.editando = false;
      this.criando = false;
    }
  }

  private normalizar(v: unknown): string {
    return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase('pt-BR').trim();
  }

  get estruturasAtivas(): EstruturaEclesiastica[] {
    // Prioriza as circunscrições principais, inclusive o Ordinariado Militar.
    // As demais estruturas permanecem acessíveis pela pesquisa completa.
    const principais = new Set(['ARQUIDIOCESE', 'DIOCESE', 'ORDINARIADO_MILITAR']);
    return this.estruturasEclesiasticas
      .filter(estrutura => estrutura.ativo)
      .sort((a, b) => {
        const prioridadeA = principais.has(a.tipoCodigo) && !a.estruturaSuperiorId ? 0 : 1;
        const prioridadeB = principais.has(b.tipoCodigo) && !b.estruturaSuperiorId ? 0 : 1;
        return prioridadeA - prioridadeB ||
          a.tipoNome.localeCompare(b.tipoNome, 'pt-BR') ||
          a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' });
      });
  }


  /** Pesquisa pela estrutura e pelo caminho completo de superiores. */
  caminhoEstruturaEclesiastica(id: string | null | undefined): string {
    if (!id) return '';
    const mapa = new Map(this.estruturasEclesiasticas.map(item => [String(item.id), item]));
    const partes: string[] = [];
    const visitados = new Set<string>();
    let atual: string | null = String(id);
    while (atual && !visitados.has(atual)) {
      visitados.add(atual);
      const estrutura = mapa.get(atual);
      if (!estrutura) {
        partes.push(`Estrutura nº ${atual} (não localizada)`);
        break;
      }
      const tipo = (estrutura.tipoNome || estrutura.tipoCodigo || '').trim();
      const nome = (estrutura.nome || '').trim();
      const rotulo = nome.toLocaleLowerCase('pt-BR').startsWith(tipo.toLocaleLowerCase('pt-BR'))
        ? nome : [tipo, nome].filter(Boolean).join(' ');
      partes.push(rotulo + (estrutura.ufSigla ? ` / ${estrutura.ufSigla}` : ''));
      atual = estrutura.estruturaSuperiorId ? String(estrutura.estruturaSuperiorId) : null;
    }
    if (atual) partes.push('[hierarquia cíclica]');
    return partes.join(' → ');
  }

  get estruturasFiltradasEdicao(): EstruturaEclesiastica[] {
    const termos = this.normalizar(this.pesquisaEstrutura).split(/\s+/).filter(Boolean);
    const estruturas = this.estruturasAtivas;
    if (!termos.length) return estruturas.slice(0, 60);
    return estruturas.filter(item => {
      const texto = this.normalizar(this.caminhoEstruturaEclesiastica(String(item.id)));
      return termos.every(termo => texto.includes(termo));
    }).slice(0, 60);
  }

  abrirPesquisaEstrutura(): void {
    if (this.podeEditarEstruturaEclesiastica) this.mostrarSugestoesEstrutura = true;
  }

  aoDigitarPesquisaEstrutura(valor: string): void {
    this.pesquisaEstrutura = valor;
    this.formulario.estruturaEclesiasticaId = '';
    this.mostrarSugestoesEstrutura = true;
  }

  selecionarEstruturaEdicao(id: string): void {
    if (!this.podeEditarEstruturaEclesiastica) return;
    this.formulario.estruturaEclesiasticaId = id;
    this.pesquisaEstrutura = this.caminhoEstruturaEclesiastica(id);
    this.mostrarSugestoesEstrutura = false;
  }

  restaurarPesquisaEstrutura(): void {
    this.pesquisaEstrutura = this.caminhoEstruturaEclesiastica(this.formulario.estruturaEclesiasticaId);
    this.mostrarSugestoesEstrutura = false;
  }

  aoTeclarPesquisaEstrutura(evento: KeyboardEvent): void {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      this.restaurarPesquisaEstrutura();
    } else if (evento.key === 'Enter' && this.mostrarSugestoesEstrutura) {
      evento.preventDefault();
      const primeira = this.estruturasFiltradasEdicao[0];
      if (primeira) this.selecionarEstruturaEdicao(String(primeira.id));
    }
  }

  igrejasSuperioresDisponiveis(): IgrejaOpcao[] {
    return this.igrejas.filter(igreja => igreja.id !== this.igrejaId && igreja.status === 'ATIVA')
      .sort((a,b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  /**
   * Exibe a estrutura da igreja, da divisão mais específica até a Diocese.
   * Usa os vínculos já retornados pela API e protege contra vínculos cíclicos.
   */
  hierarquiaEclesiasticaDaIgreja(igreja: IgrejaOpcao): string {
    const estruturaId = igreja.estruturaEclesiasticaId;
    if (!estruturaId) return '';

    const estruturasPorId = new Map(
      this.estruturasEclesiasticas.map(item => [String(item.id), item])
    );
    const visitados = new Set<string>();
    const partes: string[] = [];
    let idAtual: string | null = String(estruturaId);

    while (idAtual && !visitados.has(idAtual)) {
      visitados.add(idAtual);
      const estrutura = estruturasPorId.get(idAtual);
      if (!estrutura) {
        // A referência pode existir no banco, mas ainda não ter vindo na consulta.
        if (partes.length === 0) partes.push(`Estrutura nº ${idAtual}`);
        break;
      }

      const tipo = (estrutura.tipoNome || estrutura.tipoCodigo || '').trim();
      const nome = (estrutura.nome || '').trim();
      const titulo = nome.toLocaleLowerCase('pt-BR').startsWith(tipo.toLocaleLowerCase('pt-BR'))
        ? nome
        : [tipo, nome].filter(Boolean).join(' ');
      const ehDiocese = ['DIOCESE', 'ARQUIDIOCESE', 'ORDINARIADO_MILITAR'].includes(estrutura.tipoCodigo);
      const uf = ehDiocese && estrutura.ufSigla?.trim() ? `/${estrutura.ufSigla.trim()}` : '';
      if (titulo) partes.push(`${titulo}${uf}`);

      idAtual = estrutura.estruturaSuperiorId ? String(estrutura.estruturaSuperiorId) : null;
    }
    return partes.join(', ');
  }

  nomeEstruturaEclesiastica(id: string | null | undefined): string {
    const item = this.estruturasEclesiasticas.find(estrutura => estrutura.id === id);
    return item ? `${item.tipoNome} — ${item.nome}` : (id ? `Estrutura nº ${id}` : 'Não informada');
  }

  temVinculoAdicionalDaIgreja(igreja: IgrejaOpcao): boolean {
    const id = (igreja as IgrejaOpcao & { estruturaEclesiasticaAdicionalId?: string | null }).estruturaEclesiasticaAdicionalId;
    return id !== null && id !== undefined && String(id).trim() !== '';
  }

  vinculoAdicionalDaIgreja(igreja: IgrejaOpcao): string {
    const id = (igreja as IgrejaOpcao & { estruturaEclesiasticaAdicionalId?: string | null }).estruturaEclesiasticaAdicionalId;
    return this.nomeEstruturaEclesiastica(id);
  }

  get estruturasAdicionaisDisponiveis(): EstruturaEclesiastica[] {
    // Campo complementar: por ora permite circunscrições principais independentes.
    return this.estruturasEclesiasticas.filter(e => e.ativo &&
      ['ARQUIDIOCESE','DIOCESE','ORDINARIADO_MILITAR'].includes(e.tipoCodigo) &&
      !e.estruturaSuperiorId).sort((a,b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  nomeIgrejaSuperior(id: string | null | undefined): string {
    return this.igrejas.find(igreja => igreja.id === id)?.nome ?? (id ? `Igreja nº ${id}` : 'Não informada');
  }

  private criarFormulario(): FormularioIgreja {
    return {
      nome: '', padre: '', paisId: '', ufId: '', municipioId: '',
      subdivisaoLocalId: '', codigoPostal: '', logradouro: '',
      numeroLogradouro: '', complemento: '', bairro: '', celular: '',
      telefone: '', telefone2: '', email: '', site: '',
      distanciaConselho: null, horasDistanciaConselho: '',
      estruturaEclesiasticaId: '', estruturaEclesiasticaAdicionalId: '', igrejaSuperiorId: ''
    };
  }

  private mostrarErro(erro: unknown, texto: string): void {
    const mensagem = erro instanceof HttpErrorResponse ? mensagemDeErro(erro, texto) : texto;
    this.erro = mensagem;
    this.toast.erro(mensagem);
    this.cdr.detectChanges();
  }

  private limparIgreja(): void {
    this.igrejaId = '';
    this.igrejaSelecionada = null;
    this.igrejas = [];
    this.unidadesVinculadas = [];
    this.podeEditar = false;
    this.editando = false;
    this.criando = false;
    this.filtroIgreja = '';
    ++this.detalheSeq;
  }

  /** Inicia uma nova consulta mantendo somente o país anteriormente selecionado. */
  limparFiltros(): void {
    if (this.pesquisando || this.salvando) return;

    // Preservar paisId e a lista de UFs já carregada para esse país.
    this.ufId = '';
    this.municipioId = '';
    this.subdivisaoLocalId = '';
    this.municipios = [];
    this.subdivisoes = [];
    this.filtroDioceseId = '';
    this.filtroVicariatoId = '';
    this.filtroSetorId = '';
    this.filtroVinculoUnidade = 'todos';
    this.limparIgreja(); // Limpa também pesquisa por nome e seleção da igreja.
    this.erro = '';

    // O país é o único filtro preservado; recarregar a relação correspondente.
    void this.pesquisarIgrejas();
  }

  async aoTrocarPais(): Promise<void> {
    const seq = ++this.buscaSeq;
    this.ufId = '';
    this.municipioId = '';
    this.subdivisaoLocalId = '';
    this.ufs = []; this.municipios = []; this.subdivisoes = [];
    this.limparIgreja();
    if (!this.paisId) { this.cdr.detectChanges(); return; }
    try {
      this.ufs = await firstValueFrom(this.cadastro.listarUfs(this.paisId));
      if (seq !== this.buscaSeq) return;
    } catch (erro) { if (seq === this.buscaSeq) this.mostrarErro(erro, 'Erro ao carregar UFs.'); }
    this.cdr.detectChanges();
  }

  async aoTrocarUf(): Promise<void> {
    const seq = ++this.buscaSeq;
    this.municipioId = '';
    this.subdivisaoLocalId = '';
    this.municipios = []; this.subdivisoes = [];
    this.limparIgreja();
    if (!this.ufId) { this.cdr.detectChanges(); return; }
    try {
      const lista = await firstValueFrom(this.cadastro.listarMunicipios(this.ufId));
      if (seq !== this.buscaSeq) return;
      this.municipios = lista;
    } catch (erro) { if (seq === this.buscaSeq) this.mostrarErro(erro, 'Erro ao carregar municípios.'); }
    this.cdr.detectChanges();
  }

  async aoTrocarMunicipio(): Promise<void> {
    const seq = ++this.buscaSeq;
    this.subdivisaoLocalId = '';
    this.subdivisoes = [];
    this.limparIgreja();
    if (!this.municipioId) {
      await this.pesquisarIgrejas(seq);
      return;
    }
    try {
      const lista = await firstValueFrom(this.cadastro.listarSubdivisoesLocais(this.municipioId));
      if (seq !== this.buscaSeq) return;
      this.subdivisoes = lista;
      await this.pesquisarIgrejas(seq);
    } catch (erro) { if (seq === this.buscaSeq) this.mostrarErro(erro, 'Erro ao carregar subdivisões.'); }
    this.cdr.detectChanges();
  }

  async aoTrocarSubdivisao(): Promise<void> {
    const seq = ++this.buscaSeq;
    this.limparIgreja();
    await this.pesquisarIgrejas(seq);
  }

  async pesquisarIgrejas(seq = ++this.buscaSeq): Promise<void> {
    this.pesquisando = true;
    this.pesquisaExecutada = true;
    this.erro = '';
    try {
      const lista = await firstValueFrom(
        this.cadastro.listarIgrejas(
          this.municipioId || undefined,
          this.subdivisaoLocalId || undefined,
          this.ufId || undefined,
          this.paisId || undefined
        )
      );
      if (seq !== this.buscaSeq) return;
      this.igrejas = [...lista].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      // Atualização da pesquisa não deve preservar uma igreja de outro recorte.
      if (!this.igrejasFiltradas.some(i => i.id === this.igrejaId)) {
        this.igrejaId = '';
        this.igrejaSelecionada = null;
        this.unidadesVinculadas = [];
        this.podeEditar = false;
        this.editando = false;
        this.criando = false;
      }
    } catch (erro) { if (seq === this.buscaSeq) this.mostrarErro(erro, 'Erro ao pesquisar igrejas.'); }
    finally { if (seq === this.buscaSeq) this.pesquisando = false; this.cdr.detectChanges(); }
  }

  /** Consulta as unidades em um modal, sem modificar o cadastro atualmente selecionado. */
  async visualizarUnidadesDaIgreja(igrejaId: string): Promise<void> {
    const igreja = this.igrejas.find(item => item.id === igrejaId);
    // A consulta deve funcionar também para igrejas com zero unidades,
    // mostrando a mensagem de lista vazia no próprio modal.
    if (!igreja || this.pesquisando || this.salvando) return;

    const seq = ++this.modalSeq;
    this.focoAnteriorModal = document.activeElement instanceof HTMLElement
      ? document.activeElement : null;
    this.igrejaModalUnidades = igreja;
    this.unidadesModal = [];
    this.erroUnidadesModal = '';
    this.carregandoUnidadesModal = true;
    this.cdr.detectChanges();
    this.janelaModalUnidades?.nativeElement.focus();

    try {
      const unidades = await firstValueFrom(this.cadastro.listarUnidadesDaIgreja(igrejaId));
      if (seq !== this.modalSeq) return;
      this.unidadesModal = [...unidades].sort((a, b) =>
        a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base', numeric: true }) ||
        a.tipoNome.localeCompare(b.tipoNome, 'pt-BR', { sensitivity: 'base' })
      );
    } catch (erro) {
      if (seq !== this.modalSeq) return;
      this.erroUnidadesModal = erro instanceof HttpErrorResponse
        ? mensagemDeErro(erro, 'Não foi possível consultar as unidades vinculadas.')
        : 'Não foi possível consultar as unidades vinculadas.';
    } finally {
      if (seq === this.modalSeq) {
        this.carregandoUnidadesModal = false;
        this.cdr.detectChanges();
      }
    }
  }

  fecharModalUnidades(): void {
    if (!this.igrejaModalUnidades) return;
    ++this.modalSeq; // Ignora resposta de consulta que ainda esteja em andamento.
    this.igrejaModalUnidades = null;
    this.unidadesModal = [];
    this.carregandoUnidadesModal = false;
    this.erroUnidadesModal = '';
    this.cdr.detectChanges();
    this.focoAnteriorModal?.focus();
    this.focoAnteriorModal = null;
  }

  /** Fecha com Esc e restringe o foco à janela enquanto ela estiver aberta. */
  @HostListener('document:keydown', ['$event'])
  aoTeclarNoModal(evento: KeyboardEvent): void {
    if (!this.igrejaModalUnidades) return;
    if (evento.key === 'Escape') {
      evento.preventDefault();
      this.fecharModalUnidades();
      return;
    }
    if (evento.key !== 'Tab') return;
    const painel = this.janelaModalUnidades?.nativeElement;
    if (!painel) return;
    const focaveis = Array.from(painel.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
    )).filter(elemento => elemento.getClientRects().length > 0);
    if (!focaveis.length) {
      evento.preventDefault();
      painel.focus();
      return;
    }
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (evento.shiftKey && (document.activeElement === primeiro || document.activeElement === painel)) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primeiro.focus();
    } else if (!painel.contains(document.activeElement)) {
      evento.preventDefault();
      primeiro.focus();
    }
  }

  async selecionarIgreja(): Promise<void> {
    const seq = ++this.detalheSeq;
    this.editando = false;
    this.criando = false;
    this.podeEditar = false;
    this.unidadesVinculadas = [];
    this.igrejaSelecionada = this.igrejas.find(i => i.id === this.igrejaId) ?? null;
    if (!this.igrejaSelecionada) return;
    this.carregandoDetalhes = true;
    try {
      const resultado = await firstValueFrom(forkJoin({
        unidades: this.cadastro.listarUnidadesDaIgreja(this.igrejaId),
        permissao: this.cadastro.permissaoEdicaoIgreja(this.igrejaId)
      }));
      if (seq !== this.detalheSeq) return;
      this.unidadesVinculadas = [...resultado.unidades].sort((a, b) =>
        a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base', numeric: true }) ||
        a.tipoNome.localeCompare(b.tipoNome, 'pt-BR', { sensitivity: 'base' })
      );
      this.podeEditar = resultado.permissao.podeEditar;
    } catch (erro) { if (seq === this.detalheSeq) this.mostrarErro(erro, 'Erro ao carregar os vínculos da igreja.'); }
    finally { if (seq === this.detalheSeq) this.carregandoDetalhes = false; this.cdr.detectChanges(); }
  }

  /**
   * Ação direta da tabela de pesquisa. Não depende do modal de unidades:
   * seleciona a igreja, verifica a permissão no Backend e abre seu cadastro.
   * O servidor continua responsável por autorizar a gravação.
   */
  async editarIgrejaDaLista(igrejaId: string): Promise<void> {
    if (this.pesquisando || this.salvando || this.carregandoDetalhes) return;
    const igreja = this.igrejas.find(item => item.id === igrejaId);
    if (!igreja) return;

    this.igrejaId = igrejaId;
    await this.selecionarIgreja();

    // Uma pesquisa ou seleção posterior pode ter substituído esta igreja.
    if (this.igrejaId !== igrejaId || this.igrejaSelecionada?.id !== igrejaId) return;

    if (!this.podeEditar) {
      this.toast.erro('Seu usuário não possui permissão para editar esta Igreja/Paróquia/Sede.');
      this.cdr.detectChanges();
      this.painelCadastroIgreja?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    await this.iniciarEdicao();
    if (this.igrejaId === igrejaId && this.editando) {
      this.cdr.detectChanges();
      this.painelCadastroIgreja?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  iniciarNovaIgreja(): void {
    ++this.detalheSeq;
    ++this.edicaoSeq;
    ++this.cepSeq;
    this.igrejaId = '';
    this.igrejaSelecionada = null;
    this.unidadesVinculadas = [];
    this.podeEditar = false;
    this.erro = '';
    this.criando = true;
    this.editando = true;
    this.formulario = {
      ...this.criarFormulario(),
      paisId: this.paisId,
      ufId: this.ufId,
      municipioId: this.municipioId,
      subdivisaoLocalId: this.subdivisaoLocalId,
      // Herdar o filtro eclesiástico da consulta para o NOVO cadastro.
      // Priorizar a divisão territorial mais específica selecionada.
      // O usuário ainda pode alterar o vínculo no formulário.
      estruturaEclesiasticaId: this.filtroSetorId || this.filtroVicariatoId || this.filtroDioceseId || ''
    };
    this.restaurarPesquisaEstrutura();
    this.edicaoUfs = [...this.ufs];
    this.edicaoMunicipios = [...this.municipios];
    this.edicaoSubdivisoes = [...this.subdivisoes];
    this.avisoCep = '';
    this.cepResultados = [];
    this.cdr.detectChanges();
  }

  async iniciarEdicao(): Promise<void> {
    if (!this.podeEditar || !this.igrejaSelecionada) return;
    const i = this.igrejaSelecionada;
    const seq = ++this.edicaoSeq;
    const paisId = i.paisId || this.paisId;
    const ufId = i.ufId || this.ufId;
    const municipioId = i.municipioId || this.municipioId;
    this.formulario = {
      nome: i.nome, padre: i.padre ?? '', paisId, ufId,
      municipioId, subdivisaoLocalId: i.subdivisaoLocalId ?? '',
      codigoPostal: i.codigoPostal ?? '', logradouro: i.logradouro ?? '',
      numeroLogradouro: i.numeroLogradouro ?? '', complemento: i.complemento ?? '',
      bairro: i.bairro ?? '', celular: i.celular ?? '', telefone: i.telefone ?? '',
      telefone2: i.telefone2 ?? '', email: i.email ?? '', site: i.site ?? '',
      distanciaConselho: i.distanciaConselho ?? null,
      horasDistanciaConselho: i.horasDistanciaConselho ?? '',
      estruturaEclesiasticaId: i.estruturaEclesiasticaId ?? '',
      estruturaEclesiasticaAdicionalId: (i as IgrejaOpcao & { estruturaEclesiasticaAdicionalId?: string | null }).estruturaEclesiasticaAdicionalId ?? '',
      igrejaSuperiorId: i.igrejaSuperiorId ?? ''
    };
    this.restaurarPesquisaEstrutura();
    this.edicaoUfs = [];
    this.edicaoMunicipios = [];
    this.edicaoSubdivisoes = [];
    this.avisoCep = '';
    this.cepResultados = [];
    this.editando = true;
    this.cdr.detectChanges();
    // Os IDs da localização já vêm na igreja selecionada. Portanto, as três
    // consultas são independentes e podem ser executadas em paralelo.
    // Quando a pesquisa já possui as opções da MESMA localização, reutilizá-las
    // evita novas chamadas ao Backend ao abrir o formulário.
    try {
      const [ufs, municipios, subdivisoes] = await Promise.all([
        paisId
          ? (paisId === this.paisId && this.ufs.length > 0
              ? Promise.resolve(this.ufs)
              : firstValueFrom(this.cadastro.listarUfs(paisId)))
          : Promise.resolve([] as UfOpcao[]),
        ufId
          ? (ufId === this.ufId && this.municipios.length > 0
              ? Promise.resolve(this.municipios)
              : firstValueFrom(this.cadastro.listarMunicipios(ufId)))
          : Promise.resolve([] as MunicipioOpcao[]),
        municipioId
          ? (municipioId === this.municipioId && this.subdivisoes.length > 0
              ? Promise.resolve(this.subdivisoes)
              : firstValueFrom(this.cadastro.listarSubdivisoesLocais(municipioId)))
          : Promise.resolve([] as SubdivisaoLocalOpcao[])
      ]);
      // Impede que uma resposta antiga substitua os dados de uma nova edição.
      if (seq !== this.edicaoSeq) return;
      this.edicaoUfs = [...ufs];
      this.edicaoMunicipios = [...municipios];
      this.edicaoSubdivisoes = [...subdivisoes];
    } catch (erro) {
      if (seq === this.edicaoSeq) this.mostrarErro(erro, 'Erro ao carregar a localização da igreja.');
    } finally { this.cdr.detectChanges(); }
  }

  cancelarEdicao(): void {
    this.pesquisaEstrutura = '';
    this.mostrarSugestoesEstrutura = false;
    ++this.edicaoSeq;
    ++this.cepSeq;
    this.editando = false;
    this.criando = false;
    this.cepResultados = [];
    this.avisoCep = '';
  }

  async aoTrocarPaisEdicao(): Promise<void> {
    const seq = ++this.edicaoSeq;
    this.formulario.ufId = '';
    this.formulario.municipioId = '';
    this.formulario.subdivisaoLocalId = '';
    this.edicaoUfs = []; this.edicaoMunicipios = []; this.edicaoSubdivisoes = [];
    if (!this.formulario.paisId) return;
    try {
      const lista = await firstValueFrom(this.cadastro.listarUfs(this.formulario.paisId));
      if (seq === this.edicaoSeq) this.edicaoUfs = lista;
    } catch (erro) { if (seq === this.edicaoSeq) this.mostrarErro(erro, 'Erro ao carregar UFs.'); }
    this.cdr.detectChanges();
  }

  async aoTrocarUfEdicao(): Promise<void> {
    const seq = ++this.edicaoSeq;
    this.formulario.municipioId = '';
    this.formulario.subdivisaoLocalId = '';
    this.edicaoMunicipios = []; this.edicaoSubdivisoes = [];
    if (!this.formulario.ufId) return;
    try {
      const lista = await firstValueFrom(this.cadastro.listarMunicipios(this.formulario.ufId));
      if (seq === this.edicaoSeq) this.edicaoMunicipios = lista;
    } catch (erro) { if (seq === this.edicaoSeq) this.mostrarErro(erro, 'Erro ao carregar municípios.'); }
    this.cdr.detectChanges();
  }

  async aoTrocarMunicipioEdicao(): Promise<void> {
    const seq = ++this.edicaoSeq;
    this.formulario.subdivisaoLocalId = '';
    this.edicaoSubdivisoes = [];
    if (!this.formulario.municipioId) return;
    try {
      const lista = await firstValueFrom(this.cadastro.listarSubdivisoesLocais(this.formulario.municipioId));
      if (seq === this.edicaoSeq) this.edicaoSubdivisoes = lista;
    } catch (erro) { if (seq === this.edicaoSeq) this.mostrarErro(erro, 'Erro ao carregar subdivisões.'); }
    this.cdr.detectChanges();
  }

  async pesquisarCep(): Promise<void> {
    const seq = ++this.cepSeq;
    const codigo = this.formulario.codigoPostal.trim();
    if (!codigo || !this.formulario.paisId) {
      this.toast.erro('Informe o País e o CEP/Código Postal.');
      return;
    }
    this.cepResultados = [];
    this.pesquisandoCep = true;
    this.avisoCep = '';
    try {
      const resultado = await firstValueFrom(
        this.cadastro.buscarCodigosPostais(this.formulario.paisId, codigo)
      );
      if (seq !== this.cepSeq) return;
      this.cepResultados = resultado.resultados;
      if (!resultado.encontrado || !resultado.resultados.length) {
        this.avisoCep = 'CEP não localizado automaticamente. Verifique os campos informados.';
      } else if (resultado.resultados.length === 1) {
        await this.aplicarCep(resultado.resultados[0]);
      } else {
        this.avisoCep = 'Selecione o endereço ou a Região Administrativa correspondente.';
      }
    } catch (erro) { if (seq === this.cepSeq) this.mostrarErro(erro, 'Não foi possível consultar o CEP.'); }
    finally { if (seq === this.cepSeq) this.pesquisandoCep = false; this.cdr.detectChanges(); }
  }

  async escolherCep(id: string): Promise<void> {
    const encontrado = this.cepResultados.find(item => item.id === id);
    if (encontrado) await this.aplicarCep(encontrado);
  }

  private async aplicarCep(cep: CodigoPostalOpcao): Promise<void> {
    const seq = ++this.edicaoSeq;
    this.formulario.codigoPostal = cep.codigoPostal;
    this.formulario.logradouro = cep.logradouro ?? this.formulario.logradouro;
    this.formulario.bairro = cep.bairro ?? this.formulario.bairro;
    this.cepResultados = [];
    this.avisoCep = '';
    // Resolver os catálogos em ordem: País -> UF -> Município -> RA.
    try {
      const paisId = cep.paisId || this.formulario.paisId;
      const ufs = await firstValueFrom(this.cadastro.listarUfs(paisId));
      if (seq !== this.edicaoSeq) return;
      const uf = ufs.find(u => u.id === cep.ufId) ?? ufs.find(u =>
        this.normalizar(u.sigla) === this.normalizar(cep.ufSigla));
      if (!uf) throw new Error('UF não localizada no catálogo.');
      const municipios = await firstValueFrom(this.cadastro.listarMunicipios(uf.id));
      if (seq !== this.edicaoSeq) return;
      const municipio = municipios.find(m => m.id === cep.municipioId) ?? municipios.find(m =>
        this.normalizar(m.nome) === this.normalizar(cep.municipioNome));
      if (!municipio) throw new Error('Município não localizado no catálogo.');
      const subdivisoes = await firstValueFrom(this.cadastro.listarSubdivisoesLocais(municipio.id));
      if (seq !== this.edicaoSeq) return;
      const ra = subdivisoes.find(s => s.id === cep.subdivisaoLocalId) ?? subdivisoes.find(s =>
        this.normalizar(s.nome) === this.normalizar(cep.subdivisaoLocalNome));
      this.edicaoUfs = ufs;
      this.edicaoMunicipios = municipios;
      this.edicaoSubdivisoes = subdivisoes;
      this.formulario.paisId = paisId;
      this.formulario.ufId = uf.id;
      this.formulario.municipioId = municipio.id;
      this.formulario.subdivisaoLocalId = ra?.id ?? '';
      this.avisoCep = ra ? 'CEP, Município e Subdivisão Local identificados.' :
        'CEP e Município identificados. Confira a Subdivisão Local antes de salvar.';
    } catch (erro) {
      if (seq !== this.edicaoSeq) return;
      this.avisoCep = erro instanceof Error ? erro.message : 'Confira manualmente a localização.';
    }
    this.cdr.detectChanges();
  }


  /** Distância/tempo de consulta: prioriza uma unidade vinculada, sem
   * sobrescrever os valores próprios do cadastro da igreja. */
  distanciaDaUnidadeParaConsulta(igreja: IgrejaOpcao): number | null {
    return igreja.distanciaConselhoConsulta !== undefined
      ? igreja.distanciaConselhoConsulta
      : igreja.distanciaConselho;
  }

  horasDaUnidadeParaConsulta(igreja: IgrejaOpcao): string | null {
    return igreja.horasDistanciaConselhoConsulta !== undefined
      ? igreja.horasDistanciaConselhoConsulta
      : igreja.horasDistanciaConselho;
  }

  /** Apresentação padronizada para listagens, detalhes e impressão. */
  formatarDistanciaConselho(valor: number | null | undefined): string {
    if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return 'Não informada';
    return `${Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`;
  }

  formatarHorasDistanciaConselho(valor: string | null | undefined): string {
    return valor?.trim() ? `${valor.trim()} h` : 'Não informado';
  }

  /** Relatório da consulta exibida: A4 horizontal, Vexillum e rodapé institucional. */
  imprimirIgrejas(): void {
    const igrejas = this.igrejasFiltradas;
    if (this.pesquisando || !this.pesquisaExecutada || igrejas.length === 0) return;
    const popup = window.open('', '_blank');
    if (!popup) {
      this.toast.erro('O navegador bloqueou a janela de impressão. Permita pop-ups para este sistema.');
      return;
    }

    const escapar = (valor: unknown): string => String(valor ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const pais = this.paises.find(item => item.id === this.paisId)?.nome ?? 'Todos os países';
    const uf = this.ufs.find(item => item.id === this.ufId)?.nome ?? 'Todas as UFs';
    const municipio = this.municipios.find(item => item.id === this.municipioId)?.nome ?? 'Todos os municípios';
    const subdivisao = this.subdivisoes.find(item => item.id === this.subdivisaoLocalId)?.nome ?? 'Todas as subdivisões';
    const vinculo = this.filtroVinculoUnidade === 'com' ? 'Com unidade vinculada'
      : this.filtroVinculoUnidade === 'sem' ? 'Sem unidade vinculada' : 'Todas as igrejas';
    // Exibir no PDF os mesmos filtros eclesiásticos aplicados na consulta.
    // Os nomes vêm do catálogo carregado, e não dos IDs dos seletores.
    const nomeFiltroEclesiastico = (id: string, semSelecao: string): string =>
      id
        ? (this.estruturasEclesiasticas.find(estrutura => String(estrutura.id) === String(id))?.nome
          ?? `Estrutura nº ${id}`)
        : semSelecao;
    const dioceseFiltro = nomeFiltroEclesiastico(this.filtroDioceseId, 'Todas');
    const vicariatoFiltro = nomeFiltroEclesiastico(this.filtroVicariatoId, 'Todos');
    const setorFiltro = nomeFiltroEclesiastico(this.filtroSetorId, 'Todos');
    const consulta = [
      `País: ${pais}`, `UF: ${uf}`, `Município: ${municipio}`,
      `Subdivisão: ${subdivisao}`, `Vínculo: ${vinculo}`,
      `Diocese/Arquidiocese: ${dioceseFiltro}`,
      `Vicariato: ${vicariatoFiltro}`,
      `Setor/Forania: ${setorFiltro}`,
      ...(this.filtroIgreja.trim() ? [`Nome: ${this.filtroIgreja.trim()}`] : [])
    ];
    const data = new Date();
    const dataEmissao = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(data);
    const horaEmissao = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).format(data);

    // Obter o Setor/Forania efetivamente vinculado a cada igreja, sem
    // confundir o filtro aplicado à consulta com o vínculo individual.
    const estruturasPorId = new Map(
      this.estruturasEclesiasticas.map(estrutura => [String(estrutura.id), estrutura])
    );
    const setorOuForaniaDaIgreja = (igreja: IgrejaOpcao): string => {
      let idAtual = igreja.estruturaEclesiasticaId
        ? String(igreja.estruturaEclesiasticaId) : '';
      const visitados = new Set<string>();
      while (idAtual && !visitados.has(idAtual)) {
        visitados.add(idAtual);
        const estrutura = estruturasPorId.get(idAtual);
        if (!estrutura) break;
        if (estrutura.tipoCodigo === 'SETOR' || estrutura.tipoCodigo === 'FORANIA' || estrutura.tipoCodigo === 'ORDINARIADO_MILITAR') {
          return estrutura.nome?.trim() || '—';
        }
        idAtual = estrutura.estruturaSuperiorId
          ? String(estrutura.estruturaSuperiorId) : '';
      }
      return '—';
    };

    // Os dados já estão ordenados por País, UF, Município, RA e nome.
    // A impressão usa exatamente os registros filtrados na tela; cada igreja
    // é contabilizada uma única vez, mesmo quando possui várias unidades.
    const linhasRelatorio: string[] = [];
    let chaveMunicipioAnterior = '';
    let chaveSubdivisaoAnterior = '';
    let municipioAtual = '';
    let subdivisaoAtual = '';
    let ufAtual = '';
    let totalMunicipio = 0;
    let totalSubdivisao = 0;
    let unidadesSubdivisao = 0;
    let unidadesMunicipio = 0;
    let unidadesGeral = 0;
    let contagensAusentesSubdivisao = 0;
    let contagensAusentesMunicipio = 0;
    let contagensAusentesGeral = 0;

    // O último campo da tabela representa unidades legionárias vinculadas.
    // Quando a API não informa uma contagem, sinalizar em vez de assumir zero.
    const totalizarUnidades = (quantidade: number, ausentes: number): string =>
      `${quantidade}${ausentes ? '*' : ''}`;

    const fecharSubdivisao = (): void => {
      if (!totalSubdivisao) return;
      linhasRelatorio.push(`<tr class="subtotal-ra"><td colspan="9">Total da RA / Subdivisão: ${escapar(subdivisaoAtual)} — ${totalSubdivisao} ${totalSubdivisao === 1 ? 'igreja/paróquia/sede' : 'igrejas/paróquias/sedes'} (${escapar(municipioAtual)} / ${escapar(ufAtual)})</td><td class="numero" title="Total de unidades legionárias vinculadas">${totalizarUnidades(unidadesSubdivisao, contagensAusentesSubdivisao)}</td></tr>`);
      totalSubdivisao = 0;
      unidadesSubdivisao = 0;
      contagensAusentesSubdivisao = 0;
    };

    const fecharMunicipio = (): void => {
      if (!totalMunicipio) return;
      linhasRelatorio.push(`<tr class="subtotal-municipio"><td colspan="9">Total do município: ${escapar(municipioAtual)} / ${escapar(ufAtual)} — ${totalMunicipio} ${totalMunicipio === 1 ? 'igreja/paróquia/sede' : 'igrejas/paróquias/sedes'}</td><td class="numero" title="Total de unidades legionárias vinculadas">${totalizarUnidades(unidadesMunicipio, contagensAusentesMunicipio)}</td></tr>`);
      totalMunicipio = 0;
      unidadesMunicipio = 0;
      contagensAusentesMunicipio = 0;
    };

    igrejas.forEach((igreja, index) => {
      const paisIgreja = this.nomePaisDaIgreja(igreja);
      const ufIgreja = igreja.ufSigla || igreja.ufNome || '—';
      const municipioIgreja = igreja.municipioNome || 'Não informado';
      const subdivisaoIgreja = igreja.subdivisaoLocalNome || 'Sem subdivisão informada';
      // Incluir país/UF e os IDs na chave impede misturar municípios homônimos.
      const chaveMunicipio = JSON.stringify([
        igreja.paisId || paisIgreja, igreja.ufId || ufIgreja,
        igreja.municipioId || municipioIgreja
      ]);
      const chaveSubdivisao = JSON.stringify([
        chaveMunicipio, igreja.subdivisaoLocalId || subdivisaoIgreja
      ]);

      if (chaveMunicipioAnterior && chaveMunicipio !== chaveMunicipioAnterior) {
        fecharSubdivisao();
        fecharMunicipio();
      } else if (chaveSubdivisaoAnterior && chaveSubdivisao !== chaveSubdivisaoAnterior) {
        fecharSubdivisao();
      }

      chaveMunicipioAnterior = chaveMunicipio;
      chaveSubdivisaoAnterior = chaveSubdivisao;
      municipioAtual = municipioIgreja;
      subdivisaoAtual = subdivisaoIgreja;
      ufAtual = ufIgreja;
      totalMunicipio++;
      totalSubdivisao++;

      const totalUnidades = this.totalUnidadesDaIgreja(igreja);
      if (totalUnidades === null) {
        contagensAusentesSubdivisao++;
        contagensAusentesMunicipio++;
        contagensAusentesGeral++;
      } else {
        unidadesSubdivisao += totalUnidades;
        unidadesMunicipio += totalUnidades;
        unidadesGeral += totalUnidades;
      }
      const semUnidade = this.filtroVinculoUnidade === 'todos' && totalUnidades === 0;
      linhasRelatorio.push(`<tr${semUnidade ? ' class="sem-unidade"' : ''}>
      <td class="numero">${index + 1}</td>
      <td>${escapar(paisIgreja)}</td>
      <td>${escapar(ufIgreja)}</td>
      <td>${escapar(municipioIgreja)}</td>
      <td>${escapar(igreja.subdivisaoLocalNome || '—')}</td>
      <td class="nome">${escapar(igreja.nome)}${this.temVinculoAdicionalDaIgreja(igreja)
        ? `<div style="font-size:8px; font-weight:normal; margin-top:3px;">Vínculo adicional: ${escapar(this.vinculoAdicionalDaIgreja(igreja))}</div>` : ''}</td>
      <td class="setor-forania" title="${escapar(setorOuForaniaDaIgreja(igreja))}"><span>${escapar(setorOuForaniaDaIgreja(igreja))}</span></td>
      <td class="numero">${escapar(this.formatarDistanciaConselho(this.distanciaDaUnidadeParaConsulta(igreja)))}</td>
      <td class="numero">${escapar(this.formatarHorasDistanciaConselho(this.horasDaUnidadeParaConsulta(igreja)))}</td>
      <td class="numero">${escapar(totalUnidades ?? '—')}</td>
    </tr>`);
    });

    // Fechar o último grupo, que não possui uma próxima RA/município.
    fecharSubdivisao();
    fecharMunicipio();
    linhasRelatorio.push(`<tr class="total-geral"><td colspan="9">TOTAL GERAL — ${igrejas.length} ${igrejas.length === 1 ? 'IGREJA/PARÓQUIA/SEDE' : 'IGREJAS/PARÓQUIAS/SEDES'}</td><td class="numero" title="Total de unidades legionárias vinculadas">${totalizarUnidades(unidadesGeral, contagensAusentesGeral)}</td></tr>`);
    const linhas = linhasRelatorio.join('');
    const avisoContagem = contagensAusentesGeral
      ? `<div class="aviso-contagem">* Total de unidades parcialmente informado: ${contagensAusentesGeral} ${contagensAusentesGeral === 1 ? 'igreja está sem contagem' : 'igrejas estão sem contagem'} na resposta da API. Não foram consideradas como zero.</div>`
      : '';

    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <title>SysLegioMariae — Igrejas / Paróquias / Sedes</title>
    <style>
      @page { size: A4 landscape; margin: 13mm 10mm 19mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font: 10px Arial, Helvetica, sans-serif; color: #24313d; }
      header { position: relative; min-height: 61px; border-bottom: 2px solid #802329; padding: 1mm 24mm 3mm; text-align: center; }
      header img { position: absolute; left: 0; top: 0; max-width: 16mm; max-height: 19mm; object-fit: contain; }
      h1 { font-size: 15px; color: #7f2329; margin: 2px 0 3px; }
      h2 { font-size: 12px; margin: 0 0 3px; }
      .filtros { display: flex; gap: 5px 13px; flex-wrap: wrap; font-size: 9px; margin: 9px 0; }
      .resumo { font-weight: 700; margin: 6px 0 8px; }
      .aviso-contagem { font-size: 8.5px; margin-top: 5px; font-style: italic; }
      table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: 8.8px; }
      thead { display: table-header-group; } tr { page-break-inside: avoid; }
      th { background: #e9edf1; color: #293e50; }
      th, td { border: 1px solid #afb7c0; padding: 5px 4px; text-align: left; overflow-wrap: anywhere; }
      tbody tr:nth-child(even) { background: #f7f8fa; }
      /* Linhas consolidadas de RA, Município e total geral. */
      tbody tr.subtotal-ra td, tbody tr.subtotal-municipio td, tbody tr.total-geral td {
        font-weight: 700 !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      tbody tr.subtotal-ra td { background: #e8edf3 !important; color: #293e50; }
      tbody tr.subtotal-municipio td { background: #d6e1ed !important; color: #243748; }
      tbody tr.total-geral td { background: #802329 !important; color: #ffffff !important; }
      tbody tr.subtotal-ra td:last-child, tbody tr.subtotal-municipio td:last-child,
      tbody tr.total-geral td:last-child { text-align: center; }
      /* Dez colunas em A4 paisagem; a coluna Setor/Forania pode truncar. */
      th:nth-child(1) { width: 4%; } th:nth-child(2) { width: 7%; } th:nth-child(3) { width: 5%; }
      th:nth-child(4) { width: 10%; } th:nth-child(5) { width: 10%; } th:nth-child(6) { width: 27%; }
      th:nth-child(7) { width: 13%; } th:nth-child(8) { width: 9%; } th:nth-child(9) { width: 8%; }
      th:nth-child(10) { width: 7%; }
      .setor-forania { overflow: hidden; }
      .setor-forania span { display: block; width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
      .numero { text-align: center; } .nome { font-weight: 600; }
      .sem-unidade td { font-weight: 700; }
      /* Destaque somente na coluna do nome da igreja sem unidade. */
      .sem-unidade td.nome {
        background-color: #000000 !important;
        color: #ffffff !important;
        font-weight: 700 !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      footer { position: fixed; left: 0; right: 0; bottom: -12mm; border-top: 1px solid #aeb4bc;
        padding-top: 4px; text-align: right; color: #4b5563; font-size: 9px; }
      @media screen { body { padding: 16px; max-width: 1300px; margin: auto; } footer { position: static; margin-top: 15px; } }
    </style></head><body>
    <header><img src="${escapar(window.location.origin)}/relatorios/Vexillum_Legionis.jpg" alt="Vexillum Legio Mariae">
      <h1>LEGIÃO DE MARIA</h1><h2>IGREJAS / PARÓQUIAS / SEDES</h2>
      <div>Relatório de consulta cadastral — SysLegioMariae</div></header>
    <div class="filtros">${consulta.map(item => `<span>${escapar(item)}</span>`).join('')}</div>
    <div class="resumo">Total de igrejas na consulta: ${igrejas.length}</div>
    <table><thead><tr><th>Nº</th><th>País</th><th>UF</th><th>Município</th><th>RA / Subdivisão</th>
      <th>Igreja / Paróquia / Sede</th><th>Setor / Forania / Ordinariado</th><th>Distância conselho</th><th>Tempo desloc.</th><th>Unidades</th></tr></thead>
    <tbody>${linhas}</tbody></table>
    ${avisoContagem}
    <footer>Relatório gerado pelo SysLegioMariae em ${escapar(dataEmissao)} às ${escapar(horaEmissao)}h</footer>
    </body></html>`;

    popup.addEventListener('load', () => {
      const imagem = popup.document.querySelector('header img') as HTMLImageElement | null;
      if (imagem && !imagem.complete) {
        imagem.addEventListener('load', () => { popup.focus(); popup.print(); }, { once: true });
        imagem.addEventListener('error', () => { popup.focus(); popup.print(); }, { once: true });
      } else { popup.focus(); popup.print(); }
    }, { once: true });
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
  }

  async salvar(): Promise<void> {
    if ((!this.podeEditar && !this.criando) || (!this.igrejaId && !this.criando) || !this.editando || this.salvando) return;
    const f = this.formulario;
    if (this.podeEditarEstruturaEclesiastica && this.pesquisaEstrutura.trim() && !f.estruturaEclesiasticaId) {
      this.toast.erro('Selecione uma estrutura eclesiástica na lista ou use “Não vinculado”.');
      return;
    }
    if (!f.nome.trim() || !f.municipioId) {
      this.toast.erro('Informe o nome e o Município/Localidade da Igreja/Paróquia/Sede.');
      return;
    }
    if (f.distanciaConselho !== null && (!Number.isFinite(f.distanciaConselho) || f.distanciaConselho < 0 || f.distanciaConselho > 9999999.99 || Math.abs(f.distanciaConselho * 100 - Math.round(f.distanciaConselho * 100)) > 0.000001)) {
      this.toast.erro('Informe uma distância válida em km (até duas casas decimais).');
      return;
    }
    if (f.horasDistanciaConselho.trim() && !/^\d{1,3}:[0-5]\d$/.test(f.horasDistanciaConselho.trim())) {
      this.toast.erro('Informe o tempo de deslocamento no formato HH:MM.');
      return;
    }
    const payload: CriarIgrejaRequest & { estruturaEclesiasticaAdicionalId?: string | null } = {
      nome: f.nome.trim(), padre: f.padre.trim() || null,
      municipioId: f.municipioId, subdivisaoLocalId: f.subdivisaoLocalId || null,
      codigoPostal: f.codigoPostal.trim() || null,
      logradouro: f.logradouro.trim() || null, bairro: f.bairro.trim() || null,
      numeroLogradouro: f.numeroLogradouro.trim() || null,
      complemento: f.complemento.trim() || null,
      celular: f.celular.trim() || null, telefone: f.telefone.trim() || null,
      telefone2: f.telefone2.trim() || null,
      email: f.email.trim() || null, site: f.site.trim() || null,
      distanciaConselho: f.distanciaConselho,
      horasDistanciaConselho: f.horasDistanciaConselho.trim() || null,
      estruturaEclesiasticaId: f.estruturaEclesiasticaId || null,
      ...(this.podeEditarEstruturaEclesiastica ? { estruturaEclesiasticaAdicionalId: f.estruturaEclesiasticaAdicionalId || null } : {}),
      igrejaSuperiorId: f.igrejaSuperiorId || null
    };
    // Não permitir que um vínculo selecionado seja enviado sem autorização.
    // Uma consulta à API de permissões com falha desabilita o seletor;
    // o Backend também valida o perfil na operação de escrita.
    if (f.estruturaEclesiasticaAdicionalId && f.estruturaEclesiasticaAdicionalId === f.estruturaEclesiasticaId) {
      this.toast.erro('A estrutura adicional não pode ser igual ao vínculo principal.');
      return;
    }
    if (f.estruturaEclesiasticaAdicionalId && !this.podeEditarEstruturaEclesiastica) {
      this.toast.erro('Você não tem permissão para alterar o vínculo eclesiástico adicional.');
      return;
    }
    if ((payload.estruturaEclesiasticaId || payload.igrejaSuperiorId) && !this.podeEditarEstruturaEclesiastica) {
      this.toast.erro('Não foi possível confirmar a permissão para salvar os vínculos eclesiásticos. Atualize a página e confira o perfil PLATFORM_OWNER.');
      return;
    }
    this.salvando = true;
    try {
      const inclusao = this.criando;
      const atualizada = await firstValueFrom(inclusao
        ? this.cadastro.criarIgreja(payload)
        : this.cadastro.atualizarIgreja(this.igrejaId, payload));
      this.editando = false;
      this.criando = false;
      this.igrejaSelecionada = atualizada;
      // Reposicionar os filtros quando o município/RA da igreja mudar.
      this.paisId = f.paisId;
      this.ufId = f.ufId;
      this.municipioId = f.municipioId;
      this.subdivisaoLocalId = f.subdivisaoLocalId;
      this.ufs = [...this.edicaoUfs];
      this.municipios = [...this.edicaoMunicipios];
      this.subdivisoes = [...this.edicaoSubdivisoes];
      const idAtual = atualizada.id;
      ++this.buscaSeq;
      this.igrejas = [atualizada];
      this.igrejaId = idAtual;
      await this.pesquisarIgrejas();
      this.igrejaId = idAtual;
      await this.selecionarIgreja();
      // Conferir o resultado persistido informado pelo Backend; não anunciar
      // sucesso do vínculo caso a API tenha retornado valor diferente.
      if (this.podeEditarEstruturaEclesiastica &&
          String((atualizada as IgrejaOpcao & { estruturaEclesiasticaAdicionalId?: string | null }).estruturaEclesiasticaAdicionalId ?? '') !== String(payload.estruturaEclesiasticaAdicionalId ?? '')) {
        this.toast.erro('A API não confirmou o vínculo eclesiástico adicional. Atualize o Backend antes de considerar a gravação concluída.');
      } else if (payload.estruturaEclesiasticaId &&
          String(atualizada.estruturaEclesiasticaId ?? '') !== String(payload.estruturaEclesiasticaId)) {
        this.toast.erro('A Igreja foi salva, mas a API não confirmou o vínculo eclesiástico. Confira o cadastro e a versão do Backend antes de tentar novamente.');
      } else if (payload.igrejaSuperiorId &&
                 String(atualizada.igrejaSuperiorId ?? '') !== String(payload.igrejaSuperiorId)) {
        this.toast.erro('A Igreja foi salva, mas a API não confirmou a Igreja superior. Confira o cadastro e a versão do Backend.');
      } else {
        this.toast.sucesso(inclusao
          ? 'Nova Igreja/Paróquia/Sede cadastrada, mesmo sem unidade legionária vinculada.'
          : 'Igreja/Paróquia/Sede atualizada. Os vínculos das unidades foram preservados.');
      }
    } catch (erro) { this.mostrarErro(erro, 'Não foi possível salvar a igreja.'); }
    finally { this.salvando = false; this.cdr.detectChanges(); }
  }
}
