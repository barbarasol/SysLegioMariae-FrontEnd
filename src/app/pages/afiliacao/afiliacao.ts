import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  catchError,
  finalize,
  forkJoin,
  of,
  timeout
} from 'rxjs';

import {
  CadastroUnidadeService,
  TipoUnidadeOpcao,
  UnidadeEstrutura
} from '../../services/cadastro-unidade.service';
import { ToastService } from '../../services/toast.service';
import { montarLinhasConsolidadas, type LinhaTabelaConsolidada, COLUNAS_ESTRUTURA } from '../../utils/consolidar-estrutura.util';
import { Breadcrumb, ItemBreadcrumb } from '../../components/breadcrumb/breadcrumb';

interface UnidadeLinha extends UnidadeEstrutura {
  nivel: number;
}

@Component({
  selector: 'app-afiliacao',
  imports: [FormsModule, RouterLink, Breadcrumb],
  templateUrl: './afiliacao.html',
  styleUrl: './afiliacao.scss'
})
export class Afiliacao implements OnInit {
  tipos: TipoUnidadeOpcao[] = [];
  tiposFiltro: TipoUnidadeOpcao[] = [];

  unidades: UnidadeEstrutura[] = [];
  unidadesDoTipo: UnidadeEstrutura[] = [];
  estruturaVisivel: UnidadeLinha[] = [];
  linhasTabela: LinhaTabelaConsolidada[] = [];
  /** Numeração sequencial por tipo, reiniciada a cada reordenação/filtro. */
  private numerosPorUnidade = new Map<string, number>();
  readonly colunasNumeros = COLUNAS_ESTRUTURA;

  tipoSelecionado = '';
  filtroNomeUnidade = '';
  unidadeFiltroId = '';
  unidadeSelecionada: UnidadeEstrutura | null = null;
  // Exibição padrão: superior -> descendentes, e irmãos por UF, tipo e nome.
  // A opção de visão global por UF permanece disponível no seletor.
  modoOrdenacao: 'estado' | 'hierarquia' | 'hierarquia_tipo' = 'hierarquia';

  carregando = false;
  erroCarregamento = '';

  private unidadePorId = new Map<string, UnidadeEstrutura>();
  private filhosPorPai = new Map<string, UnidadeEstrutura[]>();
  private unidadesPorTipo = new Map<string, UnidadeEstrutura[]>();

  readonly ordemTipos = [
    'CONCILIUM',
    'SENATUS',
    'REGIA',
    'COMITIUM',
    'CURIA',
    'PRAESIDIUM',
    'VELITE',
    'PATRICIOS'
  ];

  itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Conselhos-Praesidia', routerLink: '/afiliacao', icone: 'bi-diagram-3' }
  ];

  constructor(
    private cadastroUnidadeService: CadastroUnidadeService,
    private router: Router,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.carregar();
  }

  carregar(): void {
    this.carregando = true;
    this.erroCarregamento = '';

    forkJoin({
      tipos: this.cadastroUnidadeService
        .listarTipos()
        .pipe(
          timeout(15000),
          catchError(() => of([] as TipoUnidadeOpcao[]))
        ),

      unidades: this.cadastroUnidadeService
        .listarEstrutura()
        .pipe(
          timeout(15000),
          catchError((erro) => {
            console.error(
              'Erro ao carregar estrutura de unidades:',
              erro
            );

            this.erroCarregamento =
              'Não foi possível carregar a estrutura das unidades.';

            return of([] as UnidadeEstrutura[]);
          })
        )
    })
      .pipe(
        finalize(() => {
          this.carregando = false;

          // O projeto pode trabalhar sem Zone.js. Força a atualização
          // do template depois que as requisições HTTP terminarem.
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: ({ tipos, unidades }) => {
          this.tipos = tipos;
          this.tiposFiltro = this.ordenarTipos(tipos);

          this.unidades = unidades;
          this.reconstruirIndices();
          this.recalcularFiltroEestrutura();

          if (this.erroCarregamento) {
            this.toastService.erro(this.erroCarregamento);
          }

          this.cdr.detectChanges();
        },
        error: (erro) => {
          // Como cada chamada já possui catchError, este bloco é apenas
          // uma última proteção contra erro inesperado do forkJoin.
          console.error('Erro inesperado ao carregar afiliação:', erro);

          this.unidades = [];
          this.tipos = [];
          this.tiposFiltro = [];
          this.unidadesDoTipo = [];
          this.estruturaVisivel = [];
          this.linhasTabela = [];
          this.erroCarregamento =
            'Não foi possível carregar a estrutura das unidades.';

          this.toastService.erro(this.erroCarregamento);
          this.cdr.detectChanges();
        }
      });
  }

  aoTrocarTipo(): void {
    this.unidadeFiltroId = '';
    this.unidadeSelecionada = null;
    this.recalcularFiltroEestrutura();
  }

  /** Localiza por nome independentemente de acentos ou maiúsculas. */
  private normalizarPesquisaUnidade(valor: string | null | undefined): string {
    return String(valor ?? '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR').trim();
  }

  get unidadesParaSelecao(): UnidadeEstrutura[] {
    const nome = this.normalizarPesquisaUnidade(this.filtroNomeUnidade);
    const origem = this.tipoSelecionado ? this.unidadesDoTipo : this.unidades;
    return origem.filter(unidade =>
      !nome || this.normalizarPesquisaUnidade(unidade.nome).includes(nome)
    ).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base', numeric: true }) ||
      (a.subdivisaoLocalNome || '').localeCompare(b.subdivisaoLocalNome || '', 'pt-BR'));
  }

  /** Atualiza a própria tabela de resultados enquanto o usuário digita.
   * A seleção de unidade continua disponível para explorar suas filiadas.
   */
  aoPesquisarNomeUnidade(): void {
    if (this.unidadeFiltroId && !this.unidadesParaSelecao.some(unidade => unidade.id === this.unidadeFiltroId)) {
      this.unidadeFiltroId = '';
      this.unidadeSelecionada = null;
    }
    this.recalcularEstrutura();
  }

  aoTrocarUnidade(): void {
    this.unidadeSelecionada = this.unidadeFiltroId
      ? this.unidadePorId.get(this.unidadeFiltroId) ?? null
      : null;

    this.recalcularEstrutura();
  }

  aoTrocarOrdenacao(): void {
    this.recalcularEstrutura();
  }

  selecionarUnidade(unidade: UnidadeEstrutura): void {
    this.unidadeSelecionada = unidade;
  }

  editar(unidade: UnidadeEstrutura, event?: Event): void {
    event?.stopPropagation();

    this.router.navigate(['/nova-unidade'], {
      queryParams: {
        id: unidade.id,
        modo: 'editar'
      }
    });
  }

  excluir(unidade: UnidadeEstrutura, event?: Event): void {
    event?.stopPropagation();

    this.router.navigate(['/nova-unidade'], {
      queryParams: {
        id: unidade.id,
        modo: 'excluir'
      }
    });
  }

  nomeTipo(codigo: string): string {
    return this.tipos.find(
      (tipo) => tipo.codigo === codigo
    )?.nome ?? codigo;
  }

  private ordenarTipos(
    tipos: TipoUnidadeOpcao[]
  ): TipoUnidadeOpcao[] {
    return [...tipos].sort((a, b) => {
      const ia = this.indiceTipo(a.codigo);
      const ib = this.indiceTipo(b.codigo);

      if (ia !== ib) {
        return ia - ib;
      }

      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }

  private reconstruirIndices(): void {
    this.unidadePorId.clear();
    this.filhosPorPai.clear();
    this.unidadesPorTipo.clear();

    for (const unidade of this.unidades) {
      this.unidadePorId.set(unidade.id, unidade);

      const tipo = unidade.tipo;
      const porTipo = this.unidadesPorTipo.get(tipo) ?? [];
      porTipo.push(unidade);
      this.unidadesPorTipo.set(tipo, porTipo);

      if (unidade.unidadeSuperiorId) {
        const filhos =
          this.filhosPorPai.get(unidade.unidadeSuperiorId) ?? [];

        filhos.push(unidade);
        this.filhosPorPai.set(
          unidade.unidadeSuperiorId,
          filhos
        );
      }
    }

    for (const lista of this.unidadesPorTipo.values()) {
      lista.sort((a, b) => this.compararPorEstado(a, b));
    }

    for (const lista of this.filhosPorPai.values()) {
      lista.sort((a, b) => this.compararEstrutura(a, b));
    }
  }

  private recalcularFiltroEestrutura(): void {
    this.unidadesDoTipo = this.tipoSelecionado
      ? [...(
          this.unidadesPorTipo.get(this.tipoSelecionado) ?? []
        )]
      : [];

    this.recalcularEstrutura();
  }

  private recalcularEstrutura(): void {
    const nomePesquisado = this.normalizarPesquisaUnidade(this.filtroNomeUnidade);
    if (nomePesquisado) {
      // Pesquisa textual: mostrar somente as unidades correspondentes na tabela,
      // e não apenas restringir o menu suspenso. Cada linha conserva suas ações.
      // O tipo selecionado continua sendo respeitado.
      const origem = this.tipoSelecionado ? this.unidadesDoTipo : this.unidades;
      const encontrados = origem.filter(unidade =>
        this.normalizarPesquisaUnidade(unidade.nome).includes(nomePesquisado)
      );
      this.estruturaVisivel = [...encontrados]
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base', numeric: true }) ||
          this.compararPorEstado(a, b))
        .map(unidade => ({ ...unidade, nivel: 0 }));
      this.atualizarLinhasTabela();
      return;
    }

    if (this.unidadeFiltroId) {
      this.estruturaVisivel =
        this.achatarSubarvore(this.unidadeFiltroId);
      this.atualizarLinhasTabela();
      return;
    }

    if (this.modoOrdenacao === 'estado') {
      // Lista estritamente ordenada por UF -> nome; sem recuo hierárquico.
      const base = this.tipoSelecionado ? this.unidadesDoTipo : this.unidades;
      this.estruturaVisivel = [...base]
        .sort((a, b) => this.compararPorEstado(a, b))
        .map((item) => ({ ...item, nivel: 0 }));
      this.atualizarLinhasTabela();
      return;
    }

    if (this.tipoSelecionado) {
      const idsRaizes = new Set(
        this.unidadesDoTipo.map((item) => item.id)
      );

      const linhas: UnidadeLinha[] = [];
      const visitados = new Set<string>();

      for (const unidade of [...this.unidadesDoTipo].sort((a, b) => this.compararEstrutura(a, b))) {
        if (visitados.has(unidade.id)) {
          continue;
        }

        visitados.add(unidade.id);
        linhas.push({ ...unidade, nivel: 0 });

        this.adicionarDescendentes(
          unidade.id,
          1,
          linhas,
          visitados,
          idsRaizes
        );
      }

      this.estruturaVisivel = linhas;
      this.atualizarLinhasTabela();
      return;
    }

    const raizes = this.unidades
      .filter(
        (item) =>
          !item.unidadeSuperiorId ||
          !this.unidadePorId.has(item.unidadeSuperiorId)
      )
      .sort((a, b) => this.compararEstrutura(a, b));

    const linhas: UnidadeLinha[] = [];
    const visitados = new Set<string>();

    for (const raiz of raizes) {
      if (visitados.has(raiz.id)) {
        continue;
      }

      visitados.add(raiz.id);
      linhas.push({ ...raiz, nivel: 0 });

      this.adicionarDescendentes(
        raiz.id,
        1,
        linhas,
        visitados
      );
    }

    // Segurança para qualquer unidade que tenha ficado fora da árvore.
    for (const item of [...this.unidades].sort((a, b) => this.compararEstrutura(a, b))) {
      if (visitados.has(item.id)) {
        continue;
      }

      visitados.add(item.id);
      linhas.push({ ...item, nivel: 0 });

      this.adicionarDescendentes(
        item.id,
        1,
        linhas,
        visitados
      );
    }

    this.estruturaVisivel = linhas;
    this.atualizarLinhasTabela();
  }

  private achatarSubarvore(id: string): UnidadeLinha[] {
    const raiz = this.unidadePorId.get(id);

    if (!raiz) {
      return [];
    }

    const linhas: UnidadeLinha[] = [
      { ...raiz, nivel: 0 }
    ];

    // Ao selecionar uma unidade superior, apresentar somente suas filiadas
    // DIRETAS. Os descendentes das filiadas (Curiae, Praesidia etc.) não
    // devem aparecer nesta consulta. A expansão recursiva permanece ativa
    // somente na visualização geral da estrutura, sem unidade selecionada.
    const filiadasDiretas = [...(this.filhosPorPai.get(raiz.id) ?? [])]
      .sort((a, b) => this.compararEstrutura(a, b));

    for (const filiada of filiadasDiretas) {
      linhas.push({ ...filiada, nivel: 1 });
    }

    return linhas;
  }

  private adicionarDescendentes(
    paiId: string,
    nivel: number,
    destino: UnidadeLinha[],
    visitados: Set<string>,
    ignorarRaizes?: Set<string>
  ): void {
    const filhos = [...(this.filhosPorPai.get(paiId) ?? [])]
      .sort((a, b) => this.compararEstrutura(a, b));

    for (const filho of filhos) {
      if (
        visitados.has(filho.id) ||
        ignorarRaizes?.has(filho.id)
      ) {
        continue;
      }

      visitados.add(filho.id);
      destino.push({ ...filho, nivel });

      this.adicionarDescendentes(
        filho.id,
        nivel + 1,
        destino,
        visitados,
        ignorarRaizes
      );
    }
  }

  private atualizarLinhasTabela(): void {
    this.linhasTabela = montarLinhasConsolidadas(
      this.estruturaVisivel,
      this.unidades,
      this.modoOrdenacao === 'estado' ? 'estado' : 'hierarquia'
    );

    // Cada tipo tem seu contador próprio: COMITIUM 01, 02...;
    // CURIA 01, 02...; PRAESIDIUM 01, 02... .
    // Não contar subtotais e não modificar a identificação persistida.
    this.numerosPorUnidade.clear();
    const contadores = new Map<string, number>();
    for (const linha of this.linhasTabela) {
      if (linha.tipo !== 'unidade' || !linha.unidade) continue;
      const tipo = String(linha.unidade.tipo ?? '').trim().toUpperCase();
      const proximo = (contadores.get(tipo) ?? 0) + 1;
      contadores.set(tipo, proximo);
      this.numerosPorUnidade.set(String(linha.unidade.id), proximo);
    }
  }

  /** Exibe 01, 02... dentro de cada categoria, sem misturar contadores. */
  numeroOrdemDaUnidade(unidade: { id: string }): string {
    return String(this.numerosPorUnidade.get(String(unidade.id)) ?? 0)
      .padStart(2, '0');
  }

  /** A tabela consolidada usa UnidadeLinhaTabela, uma projeção da estrutura.
   * Os campos de distância são opcionais nessa projeção e são lidos sem
   * desabilitar a checagem de tipos do template Angular.
   */
  distanciaConselhoDaLinha(unidade: unknown): string | null {
    const valor = (unidade as Partial<UnidadeEstrutura> | null)?.distanciaConselho;
    const texto = String(valor ?? '').trim();
    return texto || null;
  }

  horasDistanciaConselhoDaLinha(unidade: unknown): string | null {
    const valor = (unidade as Partial<UnidadeEstrutura> | null)?.horasDistanciaConselho;
    const texto = String(valor ?? '').trim();
    return texto || null;
  }

  /** Mostra distância e tempo em uma frase compacta, sem alterar os dados originais. */
  referenciaConselhoDaLinha(unidade: unknown): string | null {
    const distancia = this.distanciaConselhoDaLinha(unidade);
    const tempo = this.horasDistanciaConselhoDaLinha(unidade);
    if (!distancia && !tempo) return null;

    let km: string | null = null;
    if (distancia) {
      const numero = Number(distancia.replace(',', '.'));
      km = Number.isFinite(numero)
        ? numero.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : distancia;
    }

    let horas: string | null = null;
    if (tempo) {
      const correspondencia = tempo.match(/^(\d{1,3}):(\d{2})(?::\d{2})?$/);
      horas = correspondencia
        ? `${correspondencia[1].padStart(2, '0')}:${correspondencia[2]}`
        : tempo;
    }

    if (km && horas) return `Do conselho superior tem ${km} km em ${horas} h`;
    if (km) return `Do conselho superior tem ${km} km`;
    return `Do conselho superior leva ${horas} h`;
  }

  formatarQuantidade(numero: number | null): string {
    return numero == null ? '—' : numero.toLocaleString('pt-BR');
  }

  private compararPorEstado(a: UnidadeEstrutura, b: UnidadeEstrutura): number {
    const ufA = (a.ufSigla || a.estadoRegiao || '').trim();
    const ufB = (b.ufSigla || b.estadoRegiao || '').trim();
    const estado = ufA.localeCompare(ufB, 'pt-BR', { sensitivity: 'base' });
    if (estado !== 0) return estado;
    const nome = a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
    if (nome !== 0) return nome;
    return a.id.localeCompare(b.id);
  }

  private compararEstrutura(a: UnidadeEstrutura, b: UnidadeEstrutura): number {
    // Apenas unidades IRMÃS são comparadas aqui. A árvore de filiação
    // (unidadeSuperiorId) é percorrida recursivamente, sem misturar ramos.
    // Dentro do mesmo superior: priorizar tipo ou UF conforme a opção.
    const ufA = (a.ufSigla || a.estadoRegiao || '').trim();
    const ufB = (b.ufSigla || b.estadoRegiao || '').trim();
    const uf = ufA.localeCompare(ufB, 'pt-BR', { sensitivity: 'base' });
    const tipo = this.indiceTipo(a.tipo) - this.indiceTipo(b.tipo);

    if (this.modoOrdenacao === 'hierarquia_tipo') {
      if (tipo !== 0) return tipo;
      if (uf !== 0) return uf;
    } else {
      if (uf !== 0) return uf;
      if (tipo !== 0) return tipo;
    }

    // Tipos não previstos no catálogo também ficam agrupados entre si.
    const nomeTipo = (a.tipoNome || a.tipo).localeCompare(
      b.tipoNome || b.tipo,
      'pt-BR',
      { sensitivity: 'base' }
    );
    if (nomeTipo !== 0) return nomeTipo;

    const nome = a.nome.localeCompare(b.nome, 'pt-BR', {
      sensitivity: 'base'
    });
    return nome || a.id.localeCompare(b.id);
  }

  private indiceTipo(codigo: string): number {
    const indice = this.ordemTipos.indexOf(codigo);
    return indice < 0 ? 999 : indice;
  }
}
