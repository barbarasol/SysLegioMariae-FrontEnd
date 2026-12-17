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
  unidadeFiltroId = '';
  unidadeFiliadaFiltroId = '';
  unidadesFiliadasDaMae: UnidadeEstrutura[] = [];
  unidadeSelecionada: UnidadeEstrutura | null = null;
  // Exibição padrão: superior -> descendentes, e irmãos por UF, tipo e nome.
  // A opção de visão global por UF permanece disponível no seletor.
  modoOrdenacao: 'estado' | 'hierarquia' | 'hierarquia_tipo' = 'hierarquia_tipo';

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
    this.unidadeFiliadaFiltroId = '';
    this.unidadesFiliadasDaMae = [];
    this.unidadeSelecionada = null;
    this.recalcularFiltroEestrutura();
  }

  aoTrocarUnidade(): void {
    this.unidadeSelecionada = this.unidadeFiltroId
      ? this.unidadePorId.get(this.unidadeFiltroId) ?? null
      : null;

    this.unidadeFiliadaFiltroId = '';
    this.atualizarOpcoesFiliadas();
    this.recalcularEstrutura();
  }

  /** Atualiza as opções ao selecionar a unidade mãe. */
  private atualizarOpcoesFiliadas(): void {
    this.unidadesFiliadasDaMae = this.unidadeFiltroId
      ? [...(this.filhosPorPai.get(this.unidadeFiltroId) ?? [])]
          .sort((a, b) => {
            // Primeiro o tipo de conselho/unidade (Comitium, Curia, Praesidium...);
            // dentro de cada tipo, ordem alfabética pelo nome, sem agrupar por UF.
            const tipo = this.indiceTipo(a.tipo) - this.indiceTipo(b.tipo);
            if (tipo !== 0) return tipo;
            const nomeTipo = (a.tipoNome || a.tipo).localeCompare(
              b.tipoNome || b.tipo, 'pt-BR', { sensitivity: 'base' }
            );
            if (nomeTipo !== 0) return nomeTipo;
            const nome = a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
            if (nome !== 0) return nome;
            const uf = (a.ufSigla || a.estadoRegiao || '').localeCompare(
              b.ufSigla || b.estadoRegiao || '', 'pt-BR', { sensitivity: 'base' }
            );
            return uf || a.id.localeCompare(b.id);
          })
      : [];
  }

  /** Sem filiada escolhida, o resultado mantém todas as filiadas diretas. */
  aoTrocarFiliada(): void {
    if (this.unidadeFiliadaFiltroId &&
        !this.unidadesFiliadasDaMae.some(item => item.id === this.unidadeFiliadaFiltroId)) {
      this.unidadeFiliadaFiltroId = '';
    }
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
    this.atualizarOpcoesFiliadas();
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

  /** Mantém a unidade mãe na tabela e filtra somente suas filiadas diretas. */
  private achatarSubarvore(id: string): UnidadeLinha[] {
    const raiz = this.unidadePorId.get(id);
    if (!raiz) return [];

    const linhas: UnidadeLinha[] = [{ ...raiz, nivel: 0 }];
    const filiadasDiretas = [...(this.filhosPorPai.get(raiz.id) ?? [])]
      .sort((a, b) => this.compararEstrutura(a, b));
    for (const filiada of filiadasDiretas) {
      if (this.unidadeFiliadaFiltroId && filiada.id !== this.unidadeFiliadaFiltroId) continue;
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

  /** Imprime os dados exibidos na tabela, respeitando a unidade filiada. */
  imprimirConsolidacao(): void {
    if (this.carregando || this.linhasTabela.length === 0) return;
    const janela = window.open('', '_blank');
    if (!janela) {
      this.toastService.erro('O navegador bloqueou a janela. Permita pop-ups para imprimir o relatório.');
      return;
    }
    const escapar = (valor: unknown): string => String(valor ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    const tipoSelecionado = this.tipoSelecionado ? this.nomeTipo(this.tipoSelecionado) : 'Todas as unidades';
    const unidadeSelecionada = this.unidadeSelecionada?.nome ?? 'Todas as unidades';
    const filiadaSelecionada = this.unidadesFiliadasDaMae.find(
      item => item.id === this.unidadeFiliadaFiltroId
    )?.nome ?? 'Todas as filiadas diretas';
    const ordenacoes: Record<string, string> = {
      estado: 'UF + nome (alfabética)',
      hierarquia: 'Superior → filiados → UF → conselho → nome',
      hierarquia_tipo: 'Superior → filiados → conselho/praesidium → UF → nome'
    };
    const ordenacao = ordenacoes[this.modoOrdenacao] ?? this.modoOrdenacao;
    const dataImpressao = new Date().toLocaleString('pt-BR');
    const cabecalhos = this.colunasNumeros.map(coluna =>
      `<th title="${escapar(coluna.rotulo)}">${escapar(coluna.rotulo)}</th>`
    ).join('');
    const unidadesImpressas = this.linhasTabela.filter(linha => linha.tipo === 'unidade').length;
    const linhas = this.linhasTabela.map(linha => {
      const numeros = this.colunasNumeros.map(coluna =>
        `<td class="num">${escapar(this.formatarQuantidade(linha.valores[coluna.chave]))}</td>`
      ).join('');
      if (linha.tipo !== 'unidade' || !linha.unidade) {
        const geral = linha.tipo === 'geral';
        const rotulo = geral ? 'TOTAL GERAL DAS UFs' : `SUBTOTAL ${linha.uf ?? ''}`;
        return `<tr class="${geral ? 'total-geral' : 'subtotal'}">
          <th>${escapar(rotulo)}<div class="detalhe">${escapar(linha.fontes)} relatórios independentes contabilizados</div></th>
          ${numeros}<td class="situacao" colspan="2">Dados disponíveis</td>
        </tr>`;
      }
      const unidade = linha.unidade;
      const local = [unidade.ufSigla || unidade.estadoRegiao || '-',
        unidade.cidade || '-', unidade.subdivisaoLocalNome || 'Subdivisão não informada'].join(' — ');
      const referencia = unidade.unidadeSuperiorId ? this.referenciaConselhoDaLinha(unidade) : null;
      const competencia = unidade.numeros
        ? `Números: ${unidade.numeros.mes}/${unidade.numeros.ano} · ${unidade.numeros.status}`
        : 'Números ainda não informados no período';
      const recuo = Math.max(0, Math.min(Number(unidade.nivel) || 0, 8)) * 3;
      return `<tr>
        <th class="identificacao" style="padding-left:${recuo + 2}mm">
          <span class="tipo">${escapar(unidade.tipoNome)} ${escapar(this.numeroOrdemDaUnidade(unidade))}</span>
          <strong>${escapar(unidade.nome)}</strong>
          <div class="detalhe">${escapar(local)}</div>
          ${referencia ? `<div class="detalhe">${escapar(referencia)}</div>` : ''}
          <div class="detalhe">${escapar(competencia)}</div>
        </th>${numeros}
        <td class="situacao">${escapar(unidade.statusAprovacao)}</td>
      </tr>`;
    }).join('\n');
    const documento = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<title>Consolidação quantitativa — SysLegioMariae</title>
<style>
  @page { size: A3 landscape; margin: 9mm 7mm 11mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; margin: 0; color: #262326; font-size: 8pt; }
  .topo { border-bottom: 2px solid #8c282f; padding-bottom: 4mm; margin-bottom: 3mm; display: flex; align-items: flex-start; gap: 5mm; }
  .topo img { width: auto; height: 16mm; max-width: 16mm; object-fit: contain; flex: 0 0 auto; }
  .topo-conteudo { flex: 1; }
  h1 { margin: 0 0 1mm; font-size: 15pt; color: #7e252b; }
  .subtitulo { font-size: 9pt; font-weight: 700; }
  .metadados { font-size: 8pt; margin-top: 2mm; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 6.9pt; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 1px solid #c9cbd0; padding: 1.5mm .7mm; vertical-align: middle; overflow-wrap: anywhere; }
  thead th { background: #e8ecf2; color: #622027; font-size: 6pt; text-align: center; }
  thead th:first-child { width: 25%; text-align: left; }
  thead th:last-child { width: 7%; }
  tbody th { text-align: left; font-weight: 400; }
  tbody tr:nth-child(even):not(.subtotal):not(.total-geral) { background: #f7f8fa; }
  .tipo { color: #812b33; font-size: 6.5pt; font-weight: 700; display: block; }
  .identificacao strong { display: block; margin: .6mm 0; font-size: 7.8pt; }
  .detalhe { font-size: 6.2pt; color: #545961; line-height: 1.3; }
  .num { text-align: center; font-variant-numeric: tabular-nums; }
  .situacao { text-align: center; font-size: 6pt; }
  .subtotal th, .subtotal td { background: #dce6ee; font-weight: 700; }
  .total-geral th, .total-geral td { background: #7f2931; color: #fff; font-weight: 700; }
  .total-geral .detalhe { color: #fff; }
  .nota { font-size: 7pt; line-height: 1.4; margin-top: 3mm; }
  .rodape { color: #545961; font-size: 7pt; margin-top: 2mm; border-top: 1px solid #ccc; padding-top: 2mm; }
  .acoes-print { margin: 12px 0; }
  .acoes-print button { cursor: pointer; border: 1px solid #8c282f; background: #8c282f; color: white; border-radius: 5px; padding: 8px 16px; }
  @media print { .acoes-print { display: none; } body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
  @media screen { body { padding: 14px; } table { min-width: 1350px; } .tabela-area { overflow-x: auto; } }
</style></head><body>
<div class="acoes-print"><button type="button" onclick="window.print()">Imprimir / Salvar PDF</button></div>
<header class="topo">
  <img src="${escapar(window.location.origin)}/relatorios/Vexillum_Legionis.jpg" alt="Vexillum Legio Mariae">
  <div class="topo-conteudo">
    <h1>Conselhos–Praesidia</h1>
    <div class="subtitulo">Estrutura — Consolidação quantitativa | SysLegioMariae</div>
    <div class="metadados">
      <b>Tipo:</b> ${escapar(tipoSelecionado)} &nbsp;|&nbsp;
      <b>Unidade mãe:</b> ${escapar(unidadeSelecionada)} &nbsp;|&nbsp;
      <b>Unidade filiada:</b> ${escapar(filiadaSelecionada)} &nbsp;|&nbsp;
      <b>Organização:</b> ${escapar(ordenacao)}<br>
      <b>Gerado em:</b> ${escapar(dataImpressao)} &nbsp;|&nbsp;
      <b>Unidades exibidas:</b> ${unidadesImpressas}
    </div>
  </div>
</header>
<div class="tabela-area"><table>
  <thead><tr><th>CONSELHO / PRAESIDIUM</th>${cabecalhos}<th>Status</th></tr></thead>
  <tbody>${linhas}</tbody>
</table></div>
<p class="nota">— indica campo sem informação. “Tot Praesidia” utiliza o total declarado pela unidade.
Os subtotais somam relatórios independentes por UF sem duplicar subordinados. Regia, Senatus e Concilium
podem abranger mais de uma UF e não integram os subtotais estaduais.</p>
<footer class="rodape">Relatório de consulta cadastral — SysLegioMariae</footer>
</body></html>`;
    janela.document.open();
    janela.document.write(documento);
    janela.document.close();
    janela.focus();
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
