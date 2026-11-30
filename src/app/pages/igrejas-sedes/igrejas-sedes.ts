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
  igrejaSelecionada: IgrejaOpcao | null = null;
  unidadesVinculadas: UnidadeVinculadaIgreja[] = [];
  podeEditar = false;
  editando = false;
  criando = false;
  pesquisaExecutada = false;
  quantidadeIgrejas = 0;
  pesquisando = false;
  carregandoDetalhes = false;
  salvando = false;
  pesquisandoCep = false;
  cepResultados: CodigoPostalOpcao[] = [];
  avisoCep = '';
  cadastrarVinculoCepRa = false;
  cepSemRaMapeada = false;
  erro = '';
  formulario: FormularioIgreja = this.criarFormulario();
  edicaoUfs: UfOpcao[] = [];
  edicaoMunicipios: MunicipioOpcao[] = [];
  edicaoSubdivisoes: SubdivisaoLocalOpcao[] = [];
  private buscaSeq = 0;
  private edicaoSeq = 0;
  private cepSeq = 0;
  private cepPesquisaTimer: ReturnType<typeof setTimeout> | null = null;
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

  /**
   * Ordenação da tabela: UF → Município → Subdivisão Local → Igreja.
   * A ausência de subdivisão é exibida depois das subdivisões cadastradas.
   * O filtro por nome não altera a ordem geográfica dos resultados.
   */
  get igrejasFiltradas(): IgrejaOpcao[] {
    const filtro = this.normalizar(this.filtroIgreja);
    const filtradas = filtro
      ? this.igrejas.filter(igreja => this.normalizar(igreja.nome).includes(filtro))
      : this.igrejas;

    const comparar = (a: string | null | undefined, b: string | null | undefined): number =>
      String(a ?? '').trim().localeCompare(String(b ?? '').trim(), 'pt-BR', {
        sensitivity: 'base',
        numeric: true
      });

    const compararSubdivisao = (a: string | null | undefined, b: string | null | undefined): number => {
      const valorA = String(a ?? '').trim();
      const valorB = String(b ?? '').trim();
      if (!valorA && valorB) return 1;
      if (valorA && !valorB) return -1;
      return comparar(valorA, valorB);
    };

    return [...filtradas].sort((a, b) =>
      comparar(a.ufNome || a.ufSigla, b.ufNome || b.ufSigla) ||
      comparar(a.municipioNome, b.municipioNome) ||
      compararSubdivisao(a.subdivisaoLocalNome, b.subdivisaoLocalNome) ||
      comparar(a.nome, b.nome) ||
      comparar(a.id, b.id)
    );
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
    this.quantidadeIgrejas = 0;
    this.pesquisaExecutada = false;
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
    this.igrejas = [];
    this.quantidadeIgrejas = 0;
    this.igrejaId = '';
    this.igrejaSelecionada = null;
    this.unidadesVinculadas = [];
    this.podeEditar = false;
    this.editando = false;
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
      this.quantidadeIgrejas = this.igrejas.length;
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
      this.unidadesVinculadas = resultado.unidades;
      this.podeEditar = resultado.permissao.podeEditar;
    } catch (erro) { if (seq === this.detalheSeq) this.mostrarErro(erro, 'Erro ao carregar os vínculos da igreja.'); }
    finally { if (seq === this.detalheSeq) this.carregandoDetalhes = false; this.cdr.detectChanges(); }
  }

  /** Ação de cada linha: carrega a igreja, consulta a autorização e abre a edição. */
  async editarIgrejaDaLista(id: string): Promise<void> {
    if (this.pesquisando || this.carregandoDetalhes || this.salvando) return;
    this.igrejaId = id;
    await this.selecionarIgreja();
    if (!this.igrejaSelecionada || this.igrejaSelecionada.id !== id) return;
    if (!this.podeEditar) {
      this.toast.erro('Seu perfil não possui permissão para editar esta Igreja/Paróquia/Sede.');
      return;
    }
    await this.iniciarEdicao();
  }

  iniciarNovaIgreja(): void {
    ++this.detalheSeq;
    ++this.edicaoSeq;
    ++this.cepSeq;
    this.limparTimerCep();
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
    this.cadastrarVinculoCepRa = false;
    this.cepSemRaMapeada = false;
    this.cepResultados = [];
    this.cdr.detectChanges();
  }

  async iniciarEdicao(): Promise<void> {
    if (!this.podeEditar || !this.igrejaSelecionada) return;
    const i = this.igrejaSelecionada;
    const seq = ++this.edicaoSeq;
    ++this.cepSeq;
    this.limparTimerCep();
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
    this.cadastrarVinculoCepRa = false;
    this.cepSemRaMapeada = false;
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
    this.limparTimerCep();
    this.editando = false;
    this.criando = false;
    this.cepResultados = [];
    this.avisoCep = '';
  }

  async aoTrocarPaisEdicao(): Promise<void> {
    this.limparTimerCep();
    ++this.cepSeq;
    this.cepResultados = [];
    this.avisoCep = '';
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

  private limparTimerCep(): void {
    if (this.cepPesquisaTimer !== null) {
      clearTimeout(this.cepPesquisaTimer);
      this.cepPesquisaTimer = null;
    }
  }

  /** Consulta automática quando o CEP brasileiro atinge 8 dígitos. */
  aoAlterarCepFormulario(valor: string): void {
    this.limparTimerCep();
    ++this.cepSeq; // invalida respostas de uma pesquisa anterior
    this.cepResultados = [];
    this.avisoCep = '';
    this.cadastrarVinculoCepRa = false;
    this.cepSemRaMapeada = false;
    const pais = this.paises.find(item => item.id === this.formulario.paisId);
    const ehBrasil = String(pais?.sigla ?? '').toUpperCase() === 'BR';
    const texto = String(valor ?? '');
    const numeros = texto.replace(/\D/g, '').slice(0, 8);
    this.formulario.codigoPostal = ehBrasil
      ? (numeros.length > 5 ? `${numeros.slice(0, 5)}-${numeros.slice(5)}` : numeros)
      : texto.slice(0, 20);
    if (ehBrasil && numeros.length === 8) {
      this.cepPesquisaTimer = setTimeout(() => {
        this.cepPesquisaTimer = null;
        void this.pesquisarCep();
      }, 300);
    }
  }

  async pesquisarCep(): Promise<void> {
    this.limparTimerCep();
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
        await this.aplicarCep(resultado.resultados[0], seq);
      } else {
        this.avisoCep = 'Selecione o endereço ou a Região Administrativa correspondente.';
      }
    } catch (erro) { if (seq === this.cepSeq) this.mostrarErro(erro, 'Não foi possível consultar o CEP.'); }
    finally { if (seq === this.cepSeq) this.pesquisandoCep = false; this.cdr.detectChanges(); }
  }

  async escolherCep(id: string): Promise<void> {
    const encontrado = this.cepResultados.find(item => item.id === id);
    if (encontrado) await this.aplicarCep(encontrado, this.cepSeq);
  }

  private async aplicarCep(cep: CodigoPostalOpcao, consultaSeq: number): Promise<void> {
    if (consultaSeq !== this.cepSeq) return;
    const seq = ++this.edicaoSeq;
    this.avisoCep = '';
    // Resolver os catálogos em ordem: País -> UF -> Município -> RA.
    try {
      const paisId = cep.paisId || this.formulario.paisId;
      const ufs = await firstValueFrom(this.cadastro.listarUfs(paisId));
      if (seq !== this.edicaoSeq || consultaSeq !== this.cepSeq) return;
      const uf = ufs.find(u => u.id === cep.ufId) ?? ufs.find(u =>
        this.normalizar(u.sigla) === this.normalizar(cep.ufSigla));
      if (!uf) throw new Error('UF não localizada no catálogo.');
      const municipios = await firstValueFrom(this.cadastro.listarMunicipios(uf.id));
      if (seq !== this.edicaoSeq || consultaSeq !== this.cepSeq) return;
      const municipio = municipios.find(m => m.id === cep.municipioId) ?? municipios.find(m =>
        this.normalizar(m.nome) === this.normalizar(cep.municipioNome));
      if (!municipio) throw new Error('Município não localizado no catálogo.');
      const subdivisoes = await firstValueFrom(this.cadastro.listarSubdivisoesLocais(municipio.id));
      if (seq !== this.edicaoSeq || consultaSeq !== this.cepSeq) return;
      const ra = subdivisoes.find(s => s.id === cep.subdivisaoLocalId) ?? subdivisoes.find(s =>
        this.normalizar(s.nome) === this.normalizar(cep.subdivisaoLocalNome));
      this.formulario.codigoPostal = cep.codigoPostal;
      // Preservar alterações já informadas pelo usuário nos campos de endereço.
      if (!this.formulario.logradouro.trim() && cep.logradouro?.trim()) {
        this.formulario.logradouro = cep.logradouro;
      }
      if (!this.formulario.bairro.trim() && cep.bairro?.trim()) {
        this.formulario.bairro = cep.bairro;
      }
      this.cepResultados = [];
      this.edicaoUfs = ufs;
      this.edicaoMunicipios = municipios;
      this.edicaoSubdivisoes = subdivisoes;
      this.formulario.paisId = paisId;
      this.formulario.ufId = uf.id;
      this.formulario.municipioId = municipio.id;
      this.formulario.subdivisaoLocalId = ra?.id ?? '';
      this.cepSemRaMapeada = !ra && this.normalizar(uf.sigla) === 'DF' && this.normalizar(municipio.nome) === 'BRASILIA';
      this.cadastrarVinculoCepRa = false;
      this.avisoCep = ra ? 'CEP, Município e Subdivisão Local identificados.' :
        'CEP e Município identificados. Confira a Subdivisão Local antes de salvar.';
    } catch (erro) {
      if (seq !== this.edicaoSeq || consultaSeq !== this.cepSeq) return;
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
      cadastrarVinculoCepRa: this.cepSemRaMapeada && this.cadastrarVinculoCepRa,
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
