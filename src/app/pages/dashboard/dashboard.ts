import { CommonModule } from '@angular/common';
import { environment } from '../../../environments/environment';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit, OnDestroy, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TimeoutError, timeout } from 'rxjs';
import {
  Chart, CategoryScale, LinearScale, BarElement, ArcElement, LineElement,
  PointElement, LineController, BarController, DoughnutController, Tooltip, Legend
} from 'chart.js';
import { Breadcrumb, ItemBreadcrumb } from '../../components/breadcrumb/breadcrumb';

Chart.register(CategoryScale, LinearScale, BarElement, ArcElement, LineElement,
  PointElement, LineController, BarController, DoughnutController, Tooltip, Legend);

/** Os nomes das propriedades correspondem às colunas de unidade_numeros. */
export interface TotaisUnidadeNumeros {
  qtd_senatus: number;
  qtd_regiae: number;
  qtd_comitia: number;
  qtd_comitia_juv: number;
  qtd_curiae: number;
  qtd_curiae_juv: number;
  qtd_praesidia: number;
  qtd_praesidia_juv: number;
  qtd_velites: number;
  qtd_praticios: number;
  qtd_pretorianos: number;
  qtd_adjutores: number;
  qtd_ativos_com_promessa: number;
  qtd_ativos_sem_promessa: number;
  qtd_auxiliares_permanentes: number;
  qtd_auxiliares_provisorios: number;
  qtd_mescs: number;
  qtd_catequistas: number;
  qtd_coroinhas: number;
  qtd_praesidia_total: number;
}

export type CampoTotal = keyof TotaisUnidadeNumeros;
export interface EvolucaoMensal { mes: number; membros: number | null; }
export interface UnidadeAtualizacao {
  id: string | number;
  nome: string;
  tipo: string;
  ultima_atualizacao: string | null;
}
export interface ResumoDashboard {
  ano: number;
  ultima_atualizacao: string | null;
  totais: TotaisUnidadeNumeros;
  evolucao: EvolucaoMensal[];
  unidades: UnidadeAtualizacao[];
}

@Component({
  standalone: true,
  imports: [CommonModule, Breadcrumb],
  selector: 'app-dashboard',
  styleUrl: './dashboard.scss',
  templateUrl: './dashboard.html',
})
export class Dashboard implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private temporizadorGraficos: ReturnType<typeof setTimeout> | null = null;
  private readonly charts: Chart[] = [];

  @ViewChild('membrosChart') membrosCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('estruturaChart') estruturaCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('evolucaoChart') evolucaoCanvas?: ElementRef<HTMLCanvasElement>;

  readonly meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  readonly campos: { chave: CampoTotal; titulo: string; icone: string }[] = [
    { chave: 'qtd_senatus', titulo: 'Senatus', icone: 'bi-diagram-3' },
    { chave: 'qtd_regiae', titulo: 'Regiae', icone: 'bi-diagram-3' },
    { chave: 'qtd_comitia', titulo: 'Comitia', icone: 'bi-building' },
    { chave: 'qtd_comitia_juv', titulo: 'Comitia juvenis', icone: 'bi-building' },
    { chave: 'qtd_curiae', titulo: 'Curiae', icone: 'bi-building' },
    { chave: 'qtd_curiae_juv', titulo: 'Curiae juvenis', icone: 'bi-building' },
    { chave: 'qtd_praesidia', titulo: 'Praesidia', icone: 'bi-people' },
    { chave: 'qtd_praesidia_juv', titulo: 'Praesidia juvenis', icone: 'bi-people' },
    { chave: 'qtd_praesidia_total', titulo: 'Praesidia — total informado', icone: 'bi-people-fill' },
    { chave: 'qtd_ativos_com_promessa', titulo: 'Ativos com promessa', icone: 'bi-person-check' },
    { chave: 'qtd_ativos_sem_promessa', titulo: 'Ativos sem promessa', icone: 'bi-person' },
    { chave: 'qtd_auxiliares_permanentes', titulo: 'Auxiliares permanentes', icone: 'bi-heart' },
    { chave: 'qtd_auxiliares_provisorios', titulo: 'Auxiliares provisórios', icone: 'bi-heart' },
    { chave: 'qtd_velites', titulo: 'Velites', icone: 'bi-person-badge' },
    { chave: 'qtd_praticios', titulo: 'Praticios', icone: 'bi-person-badge' },
    { chave: 'qtd_pretorianos', titulo: 'Pretorianos', icone: 'bi-person-badge' },
    { chave: 'qtd_adjutores', titulo: 'Adjutores', icone: 'bi-person-badge' },
    { chave: 'qtd_mescs', titulo: 'MESCs', icone: 'bi-person-workspace' },
    { chave: 'qtd_catequistas', titulo: 'Catequistas', icone: 'bi-book' },
    { chave: 'qtd_coroinhas', titulo: 'Coroinhas', icone: 'bi-person' },
  ];

  itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Dashboard', routerLink: '/dashboard', icone: 'bi-grid-1x2' }
  ];

  resumo: ResumoDashboard | null = null;
  carregando = true;
  erro = '';
  avisoGraficos = '';

  get totalAtivos(): number {
    const t = this.resumo?.totais;
    return t ? t.qtd_ativos_com_promessa + t.qtd_ativos_sem_promessa : 0;
  }
  get totalAuxiliares(): number {
    const t = this.resumo?.totais;
    return t ? t.qtd_auxiliares_permanentes + t.qtd_auxiliares_provisorios : 0;
  }
  get totalMembros(): number { return this.totalAtivos + this.totalAuxiliares; }

  get totalPretorianos(): number { return this.resumo?.totais.qtd_pretorianos ?? 0; }
  get totalAdjutores(): number { return this.resumo?.totais.qtd_adjutores ?? 0; }
  get ativosSemPretorianos(): number { return Math.max(0, this.totalAtivos - this.totalPretorianos); }
  get auxiliaresSemAdjutores(): number { return Math.max(0, this.totalAuxiliares - this.totalAdjutores); }
  get percentualPretorianos(): number {
    return this.totalAtivos > 0 ? 100 * this.totalPretorianos / this.totalAtivos : 0;
  }
  get percentualAdjutores(): number {
    return this.totalAuxiliares > 0 ? 100 * this.totalAdjutores / this.totalAuxiliares : 0;
  }
  /** Percentual de cada fatia sobre o total exibido no doughnut. */
  percentualDoTotal(quantidade: number): number {
    return this.totalMembros > 0 ? 100 * quantidade / this.totalMembros : 0;
  }
  get mediaAtivosPorPraesidium(): number | null {
    const praesidia = this.resumo?.totais.qtd_praesidia_total ?? 0;
    return praesidia > 0 ? this.totalAtivos / praesidia : null;
  }
  get mediaAuxiliaresPorPraesidium(): number | null {
    const praesidia = this.resumo?.totais.qtd_praesidia_total ?? 0;
    return praesidia > 0 ? this.totalAuxiliares / praesidia : null;
  }


  readonly estruturaCategorias = [
    { titulo: 'Senatus', chave: 'qtd_senatus' as const },
    { titulo: 'Regiae', chave: 'qtd_regiae' as const },
    { titulo: 'Comitia (incl. juvenis)', chave: 'qtd_comitia' as const, juvenil: 'qtd_comitia_juv' as const },
    { titulo: 'Curiae (incl. juvenis)', chave: 'qtd_curiae' as const, juvenil: 'qtd_curiae_juv' as const },
    { titulo: 'Praesidia (total informado)', chave: 'qtd_praesidia_total' as const }
  ];

  get estruturaValores(): number[] {
    const totais = this.resumo?.totais;
    return this.estruturaCategorias.map(c => totais
      ? (totais[c.chave] ?? 0) + (c.juvenil ? (totais[c.juvenil] ?? 0) : 0)
      : 0);
  }

  get evolucaoAno(): EvolucaoMensal[] {
    const valores = new Map((this.resumo?.evolucao ?? []).map(item => [Number(item.mes), item.membros]));
    return this.meses.map((_, indice) => ({ mes: indice + 1, membros: valores.get(indice + 1) ?? null }));
  }

  ngOnInit(): void { this.atualizar(); }

  ngOnDestroy(): void {
    this.cancelarDesenho();
    this.destruirGraficos();
  }

  private cancelarDesenho(): void {
    if (this.temporizadorGraficos !== null) {
      clearTimeout(this.temporizadorGraficos);
      this.temporizadorGraficos = null;
    }
  }

  private agendarGraficos(): void {
    this.cancelarDesenho();
    // Aguarda o Angular inserir os canvas do bloco @if(resumo) e calcular o layout.
    this.temporizadorGraficos = setTimeout(() => {
      this.temporizadorGraficos = null;
      if (this.destroyRef.destroyed || !this.resumo || this.carregando) return;
      try {
        this.desenharGraficos();
      } catch (erro) {
        console.error('Falha ao desenhar os gráficos do dashboard:', erro);
        this.avisoGraficos = 'Os valores estão disponíveis abaixo, mas não foi possível desenhar todos os gráficos.';
        this.cdr.markForCheck();
      }
    }, 0);
  }

  atualizar(): void {
    this.carregando = true;
    this.erro = '';
    this.avisoGraficos = '';
    this.cancelarDesenho();
    this.cdr.markForCheck();
    // O backend consolida os quantitativos das unidades vinculadas ao Concilium.
    this.http.get<ResumoDashboard>(
      `${environment.apiUrl}/dashboard/concilium`,
      { withCredentials: true }
    )
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resumo) => {
          this.destruirGraficos();
          if (!resumo || !resumo.totais || !Array.isArray(resumo.evolucao) || !Array.isArray(resumo.unidades)) {
            this.resumo = null;
            this.erro = 'A API retornou um formato inesperado para o dashboard.';
          } else {
            this.resumo = resumo;

          }
          this.carregando = false;
          this.cdr.detectChanges();
          if (this.resumo) this.agendarGraficos();
        },
        error: (erro: unknown) => {
          this.carregando = false;
          this.resumo = null;
          this.cancelarDesenho();
          this.destruirGraficos();
          if (erro instanceof TimeoutError) {
            this.erro = 'A consulta excedeu 15 segundos. Verifique a conexão com a API.';
          } else if (erro instanceof HttpErrorResponse) {
            const mensagem = erro.error && typeof erro.error === 'object' &&
              typeof erro.error.message === 'string' ? erro.error.message : '';
            this.erro = mensagem || `Não foi possível carregar o dashboard (HTTP ${erro.status || 'sem resposta'}).`;
          } else {
            this.erro = 'Não foi possível carregar o dashboard. Verifique o console do navegador.';
          }
          this.cdr.detectChanges();
        }
      });
  }

  private destruirGraficos(): void {
    this.charts.forEach(chart => chart.destroy());
    this.charts.length = 0;
  }

  private desenharGraficos(): void {
    if (!this.resumo) return;
    this.destruirGraficos();
    const novoGrafico = (nome: string, criar: () => Chart): void => {
      try {
        this.charts.push(criar());
      } catch (erro) {
        console.error(`Falha no gráfico ${nome}:`, erro);
        this.avisoGraficos = 'Alguns gráficos não puderam ser desenhados; os valores estão listados abaixo.';
        this.cdr.markForCheck();
      }
    };

    if (this.membrosCanvas) novoGrafico('Membros por categoria', () =>
      new Chart(this.membrosCanvas!.nativeElement, {
        type: 'doughnut',
        data: {
          labels: ['Ativos (demais)', 'Pretorianos', 'Auxiliares (demais)', 'Adjutores'],
          datasets: [{
            data: [this.ativosSemPretorianos, this.totalPretorianos,
              this.auxiliaresSemAdjutores, this.totalAdjutores],
            backgroundColor: ['#14265c', '#5278cb', '#c9a227', '#e4bd57'],
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            tooltip: {
              callbacks: {
                label: (context) => {
                  const quantidade = Number(context.parsed ?? 0);
                  const percentual = this.percentualDoTotal(quantidade);
                  const quantidadeFormatada = quantidade.toLocaleString('pt-BR', {
                    maximumFractionDigits: 0
                  });
                  const percentualFormatado = percentual.toLocaleString('pt-BR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                  });
                  return `${context.label}: ${quantidadeFormatada} membros (${percentualFormatado}% do total)`;
                }
              }
            }
          }
        }
      })
    );

    if (this.estruturaCanvas) novoGrafico('Estrutura organizacional', () =>
      new Chart(this.estruturaCanvas!.nativeElement, {
        type: 'bar',
        data: {
          labels: ['Senatus', 'Regiae', 'Comitia', 'Curiae', 'Praesidia'],
          datasets: [{
            label: 'Quantidade (incluindo juvenis)',
            data: this.estruturaValores,
            backgroundColor: '#14265c'
          }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
        }
      })
    );

    // Um único mês com dados precisa aparecer como ponto, mesmo sem linha ligando meses.
    if (this.evolucaoCanvas) novoGrafico('Evolução de membros', () =>
      new Chart(this.evolucaoCanvas!.nativeElement, {
        type: 'line',
        data: {
          labels: this.meses,
          datasets: [{
            label: `Membros em ${this.resumo!.ano}`,
            data: this.evolucaoAno.map(item => item.membros),
            borderColor: '#14265c',
            backgroundColor: '#14265c',
            tension: 0.3,
            spanGaps: false,
            pointRadius: 7,
            pointHoverRadius: 9,
            pointBackgroundColor: '#c9a227'
          }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
        }
      })
    );
  }

  /**
   * Relatório independente da navegação do Angular, pronto para impressão em
   * A4 horizontal ou para a opção "Salvar como PDF" do navegador.
   * Mantém os dados fornecidos pelo backend e captura os gráficos existentes.
   */
  imprimirDashboard(): void {
    const resumo = this.resumo;
    if (!resumo || this.carregando) return;

    // Abrir diretamente no clique evita o bloqueio de pop-ups pelos navegadores.
    const janela = window.open('about:blank', '_blank');
    if (!janela) {
      this.avisoGraficos = 'O navegador bloqueou a janela de impressão. Permita pop-ups deste site e tente novamente.';
      this.cdr.markForCheck();
      return;
    }

    const escapar = (valor: unknown): string => String(valor ?? '').replace(
      /[&<>"']/g,
      (caractere) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[caractere] ?? caractere)
    );
    const numero = (valor: unknown): string => Number(valor ?? 0).toLocaleString('pt-BR', {
      maximumFractionDigits: 0
    });
    const decimal = (valor: number | null): string => valor === null
      ? '—'
      : valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const dataHora = (valor: string | null): string => {
      if (!valor) return 'Não informada';
      const data = new Date(valor);
      return Number.isNaN(data.getTime())
        ? 'Não informada'
        : data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    };
    const imagemGrafico = (canvas?: ElementRef<HTMLCanvasElement>): string => {
      if (!canvas) return '';
      try {
        const grafico = this.charts.find(item => item.canvas === canvas.nativeElement);
        if (grafico) {
          grafico.stop();
          grafico.update('none');
        }
        return canvas.nativeElement.toDataURL('image/png');
      } catch (erro) {
        console.warn('Não foi possível capturar um gráfico para impressão.', erro);
        return '';
      }
    };
    const membrosImagem = imagemGrafico(this.membrosCanvas);
    const estruturaImagem = imagemGrafico(this.estruturaCanvas);
    const evolucaoImagem = imagemGrafico(this.evolucaoCanvas);
    const graficoHtml = (fonte: string, descricao: string): string => fonte
      ? `<img class="grafico-imagem" src="${fonte}" alt="${escapar(descricao)}">`
      : `<p class="sem-grafico">Gráfico indisponível. Consulte os valores apresentados no relatório.</p>`;

    // Vexillum servido como recurso estatico do Frontend Angular.
    const vexillumSrc = new URL('relatorios/Vexillum_Legionis.jpg', document.baseURI).href;
    const geradoEm = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    const indicadores = this.campos.map(campo => `
      <div class="indicador">
        <span>${escapar(campo.titulo)}</span>
        <strong>${numero(resumo.totais[campo.chave])}</strong>
      </div>`).join('');
    const resumoEstrutura = this.estruturaCategorias.map((campo, index) => `
      <div class="dado-curto"><span>${escapar(campo.titulo)}</span>
      <strong>${numero(this.estruturaValores[index])}</strong></div>`).join('');
    const meses = this.evolucaoAno.map(item => `
      <div class="mes ${item.membros === null ? 'sem-dados' : ''}">
        <span>${escapar(this.meses[item.mes - 1])}</span>
        <strong>${item.membros === null ? '—' : numero(item.membros)}</strong>
      </div>`).join('');
    const linhasUnidades = resumo.unidades.map(unidade => `
      <tr>
        <td>${escapar(unidade.nome)}</td>
        <td>${escapar(unidade.tipo)}</td>
        <td>${escapar(unidade.ultima_atualizacao ? dataHora(unidade.ultima_atualizacao) : 'Sem registros')}</td>
      </tr>`).join('');

    const documento = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>SysLegioMariae - Dashboard Concilium - ${escapar(resumo.ano)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm 11mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; color: #243049; background: #f2f4f8; }
    .barra-acoes { background: #152650; color: white; padding: 12px 20px; display: flex; align-items: center; justify-content: space-between; gap: 15px; }
    .barra-acoes p { margin: 0; font-size: 13px; }
    .barra-acoes button { background: #fff; color: #14265c; border: 0; border-radius: 6px; cursor: pointer; padding: 10px 16px; font-size: 13px; font-weight: 700; }
    .folha { width: 277mm; margin: 14px auto; background: white; padding: 7mm; box-shadow: 0 3px 20px rgba(0,0,0,.09); }
    .relatorio-topo { position:relative; display:flex; justify-content:center; align-items:center; min-height:29mm; text-align:center; border-bottom:2px solid #c9a227; padding:1mm 40mm 9px; margin-bottom:10px; }
    .vexillum-relatorio { position:absolute; left:0; top:0; height:26mm; width:auto; max-width:16mm; object-fit:contain; }
    .cabecalho-centro { width:100%; text-align:center; }
    .marca { color: #14265c; text-transform: uppercase; letter-spacing: 1.1px; font-size: 11px; font-weight: 800; }
    h1 { color: #7a2024; font-size: 20px; margin: 5px 0 4px; }
    h2 { font-size: 12px; color: #14265c; margin: 0 0 8px; }
    .subtitulo { color: #637086; font-size: 10px; margin: 0; }
    .metadados { position:absolute; right:0; top:2mm; width:37mm; text-align:right; line-height:1.65; font-size:10px; color:#546079; }
    .metadados strong { color: #14265c; }
    .destaques { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; margin: 11px 0 13px; }
    .destaque { background: #eef2fa; border-left: 3px solid #14265c; border-radius: 5px; padding: 8px 10px; }
    .destaque span { display:block; font-size: 10px; color:#52617c; }
    .destaque strong { display:block; font-size: 20px; line-height:1.25; color:#14265c; margin-top:3px; }
    .destaque.ouro { background:#fff8df; border-color:#c9a227; }
    .destaque.ouro strong { color:#8c6918; }
    .indicadores { display:grid; grid-template-columns: repeat(5,minmax(0,1fr)); gap: 5px 7px; margin-bottom: 12px; }
    .indicador { display:flex; justify-content:space-between; gap:6px; align-items:center; border: 1px solid #dfe5ef; border-radius:4px; padding: 5px 6px; min-width:0; min-height: 31px; }
    .indicador span { font-size: 9px; color:#526078; }
    .indicador strong { font-size: 12px; color:#14265c; white-space:nowrap; }
    .graficos-linha { display:grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .grafico-cartao { border: 1px solid #dfe5ef; border-radius:6px; padding:8px 10px; min-width:0; }
    .grafico-cartao h2 { margin-bottom: 5px; }
    .grafico-imagem { display:block; width:100%; height: 58mm; object-fit:contain; }
    .sem-grafico { font-size: 11px; color:#858b97; padding:18px 0; text-align:center; }
    .linha-texto { display:flex; flex-wrap:wrap; justify-content:center; gap:8px 18px; margin-top:5px; font-size:9px; }
    .dado-curto { display:flex; gap:4px; white-space:nowrap; }
    .dado-curto strong { color:#14265c; }
    .rodape { border-top: 1px solid #dfe5ef; padding-top:7px; margin-top:10px; display:flex; justify-content:space-between; gap:15px; color:#66758b; font-size:9px; }
    .detalhes { margin-top: 0; }
    .evolucao-grafico { width:100%; height: 72mm; object-fit:contain; display:block; margin: 6px 0; }
    .meses { display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); gap:4px; margin:10px 0 15px; }
    .mes { text-align:center; background:#eef2fa; padding:7px 2px; border-radius:4px; }
    .mes span { display:block; color:#50627e; font-size:9px; }
    .mes strong { display:block; margin-top:3px; color:#14265c; font-size:11px; }
    .mes.sem-dados { background:#f5f5f5; }
    .mes.sem-dados strong { color:#a5a5a5; }
    .observacao { font-size:9px; color:#69778a; margin:5px 0 10px; }
    table { width:100%; border-collapse:collapse; font-size:10px; }
    thead { display:table-header-group; }
    th { background:#eef2fa; color:#14265c; text-align:left; }
    th,td { border-bottom:1px solid #e4e8ef; padding:7px 8px; }
    tr { break-inside:avoid; page-break-inside:avoid; }
    .coluna-tipo { width:21%; } .coluna-data { width:23%; }
    @media print {
      html, body { background:white !important; }
      body { font-size:10px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
      .barra-acoes { display:none !important; }
      .folha { width:auto; box-shadow:none; padding:0; margin:0; }
      .primeira { break-after:page; page-break-after:always; }
      .grafico-cartao, .indicador, .destaque, .mes, .relatorio-topo { break-inside:avoid; page-break-inside:avoid; }
      .detalhes { break-before:page; }
      .grafico-imagem { height:51mm; }
      .evolucao-grafico { height:67mm; }
      h2 { break-after:avoid; page-break-after:avoid; }
      .rodape { break-inside:avoid; }
    }
    @media screen and (max-width:900px) {
      .folha { width:auto; margin:10px; }
      .indicadores { grid-template-columns: repeat(2,1fr); }
      .graficos-linha { grid-template-columns:1fr; }
      .meses { grid-template-columns:repeat(6,1fr); }
    }
  </style>
</head>
<body>
  <div class="barra-acoes">
    <p><strong>Relatório pronto para impressão.</strong> Na impressora, selecione <strong>Salvar como PDF</strong> para gerar o arquivo.</p>
    <button id="botao-imprimir" type="button">Imprimir / Salvar PDF</button>
  </div>
  <main>
    <section class="folha primeira">
      <header class="relatorio-topo">
        <img class="vexillum-relatorio" src="${vexillumSrc}" alt="Vexillum Legionis" decoding="sync">
        <div class="cabecalho-centro"><div class="marca">SysLegioMariae · Legião de Maria</div>
          <h1>Dashboard — Concilium Legionis</h1>
          <p class="subtitulo">Indicadores consolidados das unidades diretamente vinculadas ao Concilium.</p></div>
        <div class="metadados"><div>Ano de referência: <strong>${escapar(resumo.ano)}</strong></div>
          <div>Última atualização: <strong>${escapar(dataHora(resumo.ultima_atualizacao))}</strong></div>
          <div>Emissão: <strong>${escapar(geradoEm)}</strong></div></div>
      </header>
      <section class="destaques" aria-label="Totais de membros">
        <div class="destaque"><span>Total de membros</span><strong>${numero(this.totalMembros)}</strong></div>
        <div class="destaque"><span>Ativos</span><strong>${numero(this.totalAtivos)}</strong></div>
        <div class="destaque ouro"><span>Auxiliares</span><strong>${numero(this.totalAuxiliares)}</strong></div>
      </section>
      <h2>Estrutura e indicadores legionários</h2>
      <section class="indicadores">${indicadores}</section>
      <section class="graficos-linha">
        <article class="grafico-cartao"><h2>Membros por categoria</h2>
          ${graficoHtml(membrosImagem, 'Distribuição de membros por categoria')}
          <div class="linha-texto"><span>Pretorianos: <strong>${numero(this.totalPretorianos)}</strong> (${decimal(this.percentualPretorianos)}% dos ativos)</span>
          <span>Adjutores: <strong>${numero(this.totalAdjutores)}</strong> (${decimal(this.percentualAdjutores)}% dos auxiliares)</span></div>
        </article>
        <article class="grafico-cartao"><h2>Estrutura organizacional</h2>
          ${graficoHtml(estruturaImagem, 'Quantidade por nível hierárquico')}
          <div class="linha-texto">${resumoEstrutura}</div>
        </article>
      </section>
      <footer class="rodape"><span>Fonte: SysLegioMariae · Dados consolidados de unidade_numeros.</span>
        <span>Referência: ${escapar(resumo.ano)} · Gerado em ${escapar(geradoEm)}</span></footer>
    </section>
    <section class="folha detalhes">
      <header class="relatorio-topo"><img class="vexillum-relatorio" src="${vexillumSrc}" alt="Vexillum Legionis" decoding="sync">
        <div class="cabecalho-centro"><div class="marca">SysLegioMariae · Relatório de indicadores</div>
        <h1>Evolução e atualização das unidades</h1>
        <p class="subtitulo">Concilium Legionis — Ano ${escapar(resumo.ano)}</p></div>
        <div class="metadados">Emissão: <strong>${escapar(geradoEm)}</strong></div></header>
      <section class="grafico-cartao"><h2>Evolução mensal de membros — ${escapar(resumo.ano)}</h2>
        ${evolucaoImagem
          ? `<img class="evolucao-grafico" src="${evolucaoImagem}" alt="Evolução mensal de membros">`
          : graficoHtml('', 'Evolução mensal de membros')}
        <p class="observacao">Meses sem registros suficientes permanecem sem valor: não são estimados.</p>
        <div class="meses">${meses}</div>
      </section>
      <h2 style="margin-top:12px">Últimas atualizações por unidade diretamente vinculada</h2>
      <table><thead><tr><th>Unidade</th><th class="coluna-tipo">Tipo</th><th class="coluna-data">Última atualização</th></tr></thead>
        <tbody>${linhasUnidades || '<tr><td colspan="3">Nenhuma unidade com registros disponíveis.</td></tr>'}</tbody>
      </table>
      <footer class="rodape"><span>Relatório gerado a partir das informações exibidas no Dashboard.</span>
        <span>SysLegioMariae · ${escapar(geradoEm)}</span></footer>
    </section>
  </main>
</body>
</html>`;

    try {
      janela.document.open();
      janela.document.write(documento);
      janela.document.close();
      janela.document.getElementById('botao-imprimir')?.addEventListener('click', () => janela.print());
      // As imagens dos gráficos são cópias PNG dos canvas; aguardar o carregamento
      // antes de mostrar a caixa de impressão evita gráficos em branco.
      const imagens = Array.from(janela.document.images);
      Promise.all(imagens.map(imagem => imagem.complete
        ? Promise.resolve()
        : new Promise<void>(resolver => {
            imagem.addEventListener('load', () => resolver(), { once: true });
            imagem.addEventListener('error', () => resolver(), { once: true });
          })
      )).then(() => {
        if (!janela.closed) {
          janela.focus();
          janela.print();
        }
      });
    } catch (erro) {
      console.error('Falha ao montar a impressão do Dashboard:', erro);
      janela.close();
      this.avisoGraficos = 'Não foi possível preparar o relatório de impressão. Tente novamente.';
      this.cdr.markForCheck();
    }
  }

}
