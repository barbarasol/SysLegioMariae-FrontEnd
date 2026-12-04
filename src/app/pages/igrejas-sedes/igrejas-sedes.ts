import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, forkJoin } from 'rxjs';
import {
  CadastroUnidadeService, CodigoPostalOpcao, CriarIgrejaRequest,
  IgrejaOpcao, MunicipioOpcao, PaisOpcao, SubdivisaoLocalOpcao,
  UfOpcao, UnidadeVinculadaIgreja
} from '../../services/cadastro-unidade.service';
import { mensagemDeErro } from '../../services/usuario.service';
import { ToastService } from '../../services/toast.service';
import { Breadcrumb, ItemBreadcrumb } from '../../components/breadcrumb/breadcrumb';

type FormularioIgreja = {
  nome: string; padre: string; paisId: string; ufId: string; municipioId: string;
  subdivisaoLocalId: string; codigoPostal: string; logradouro: string;
  numeroLogradouro: string; complemento: string; bairro: string;
  celular: string; telefone: string; telefone2: string; email: string; site: string;
};

@Component({
  selector: 'app-igrejas-sedes',
  standalone: true,
  imports: [FormsModule, Breadcrumb],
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
  paisId = '';
  ufId = '';
  municipioId = '';
  subdivisaoLocalId = '';
  igrejaId = '';
  filtroIgreja = '';
  filtroVinculoUnidade: 'todos' | 'com' | 'sem' = 'todos';
  igrejaSelecionada: IgrejaOpcao | null = null;
  unidadesVinculadas: UnidadeVinculadaIgreja[] = [];
  podeEditar = false;
  editando = false;
  criando = false;
  pesquisaExecutada = false;
  pesquisando = false;
  carregandoDetalhes = false;
  salvando = false;
  pesquisandoCep = false;
  cepResultados: CodigoPostalOpcao[] = [];
  avisoCep = '';
  erro = '';
  formulario: FormularioIgreja = this.criarFormulario();
  edicaoUfs: UfOpcao[] = [];
  edicaoMunicipios: MunicipioOpcao[] = [];
  edicaoSubdivisoes: SubdivisaoLocalOpcao[] = [];
  private buscaSeq = 0;
  private edicaoSeq = 0;
  private cepSeq = 0;
  private detalheSeq = 0;

  constructor(
    private cadastro: CadastroUnidadeService,
    private toast: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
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
  get igrejasFiltradas(): IgrejaOpcao[] {
    const filtro = this.normalizar(this.filtroIgreja);
    const comparar = (a: string, b: string): number =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true });
    return this.igrejas.filter(i => {
      if (filtro && !this.normalizar(i.nome).includes(filtro)) return false;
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

  private criarFormulario(): FormularioIgreja {
    return {
      nome: '', padre: '', paisId: '', ufId: '', municipioId: '',
      subdivisaoLocalId: '', codigoPostal: '', logradouro: '',
      numeroLogradouro: '', complemento: '', bairro: '', celular: '',
      telefone: '', telefone2: '', email: '', site: ''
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
      if (!this.igrejas.some(i => i.id === this.igrejaId)) {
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

  /** Abre os vínculos da igreja diretamente pela tabela de resultados. */
  async visualizarUnidadesDaIgreja(igrejaId: string): Promise<void> {
    this.igrejaId = igrejaId;
    await this.selecionarIgreja();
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
      subdivisaoLocalId: this.subdivisaoLocalId
    };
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
      telefone2: i.telefone2 ?? '', email: i.email ?? '', site: i.site ?? ''
    };
    this.edicaoUfs = [];
    this.edicaoMunicipios = [];
    this.edicaoSubdivisoes = [];
    this.avisoCep = '';
    this.cepResultados = [];
    this.editando = true;
    this.cdr.detectChanges();
    // A pesquisa pode ter sido feita só por país ou UF. Recarregar o caminho
    // geográfico da igreja antes de disponibilizar a edição.
    try {
      if (paisId) {
        const ufs = await firstValueFrom(this.cadastro.listarUfs(paisId));
        if (seq !== this.edicaoSeq) return;
        this.edicaoUfs = ufs;
      }
      if (ufId) {
        const municipios = await firstValueFrom(this.cadastro.listarMunicipios(ufId));
        if (seq !== this.edicaoSeq) return;
        this.edicaoMunicipios = municipios;
      }
      if (municipioId) {
        const subdivisoes = await firstValueFrom(this.cadastro.listarSubdivisoesLocais(municipioId));
        if (seq !== this.edicaoSeq) return;
        this.edicaoSubdivisoes = subdivisoes;
      }
    } catch (erro) {
      if (seq === this.edicaoSeq) this.mostrarErro(erro, 'Erro ao carregar a localização da igreja.');
    } finally { this.cdr.detectChanges(); }
  }

  cancelarEdicao(): void {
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

  async salvar(): Promise<void> {
    if ((!this.podeEditar && !this.criando) || (!this.igrejaId && !this.criando) || !this.editando || this.salvando) return;
    const f = this.formulario;
    if (!f.nome.trim() || !f.municipioId) {
      this.toast.erro('Informe o nome e o Município/Localidade da Igreja/Paróquia/Sede.');
      return;
    }
    const payload: CriarIgrejaRequest = {
      nome: f.nome.trim(), padre: f.padre.trim() || null,
      municipioId: f.municipioId, subdivisaoLocalId: f.subdivisaoLocalId || null,
      codigoPostal: f.codigoPostal.trim() || null,
      logradouro: f.logradouro.trim() || null, bairro: f.bairro.trim() || null,
      numeroLogradouro: f.numeroLogradouro.trim() || null,
      complemento: f.complemento.trim() || null,
      celular: f.celular.trim() || null, telefone: f.telefone.trim() || null,
      telefone2: f.telefone2.trim() || null,
      email: f.email.trim() || null, site: f.site.trim() || null
    };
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
      this.toast.sucesso(inclusao
        ? 'Nova Igreja/Paróquia/Sede cadastrada, mesmo sem unidade legionária vinculada.'
        : 'Igreja/Paróquia/Sede atualizada. Os vínculos das unidades foram preservados.');
    } catch (erro) { this.mostrarErro(erro, 'Não foi possível salvar a igreja.'); }
    finally { this.salvando = false; this.cdr.detectChanges(); }
  }
}
