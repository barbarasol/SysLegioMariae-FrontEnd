import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { IgrejaOpcao } from '../../services/cadastro-unidade.service';
import { EstruturaEclesiastica } from '../../models/estrutura-eclesiastica.model';

type IgrejaComEstrutura = IgrejaOpcao & { estruturaEclesiasticaId?: string | null };
type Estatistica = { nome: string; quantidade: number; percentual: number };
type LinhaDiocese = { id: string; nome: string; uf: string; quantidade: number };
type ResultadoDashboard = {
  total: number;
  dioceses: number;
  subdivisoes: number;
  categorias: Estatistica[];
  porUfSede: Estatistica[];
  porUfFisica: Estatistica[];
  porDiocese: LinhaDiocese[];
  semEstrutura: number;
  comUnidade: number;
  semUnidade: number;
  semContagem: number;
  percentualSemUnidade: number;
};

@Component({
  selector: 'app-igrejas-sedes-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './igrejas-sedes-dashboard.html',
  styleUrl: './igrejas-sedes-dashboard.scss'
})
export class IgrejasSedesDashboard {
  @Input() igrejas: IgrejaOpcao[] = [];
  @Input() estruturas: EstruturaEclesiastica[] = [];
  @Input() filtroDescricao = 'Todas as igrejas';


  /**
   * Imprime um documento independente, contendo somente o dashboard
   * e os dados já filtrados da consulta. Não depende de bibliotecas externas.
   */
  imprimirDashboard(): void {
    const resumo = this.resultado;
    const janela = window.open('', '_blank');
    if (!janela) {
      window.alert('O navegador bloqueou a janela de impressão. Permita pop-ups para este site e tente novamente.');
      return;
    }

    const escapar = (valor: unknown): string => String(valor ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    const numero = (valor: number): string => valor.toLocaleString('pt-BR');
    const percentual = (valor: number): string =>
      `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

    const linhasCategorias = resumo.categorias.map(item =>
      `<tr><td>${escapar(item.nome)}</td><td class="num">${numero(item.quantidade)}</td><td class="num">${percentual(item.percentual)}</td></tr>`
    ).join('');

    const barras = (itens: Estatistica[], classe: string): string => itens.map(item =>
      `<div class="barra-item"><div class="barra-rotulo"><span>${escapar(item.nome)}</span><b>${numero(item.quantidade)}</b></div>` +
      `<div class="barra"><div class="barra-valor ${classe}" style="width:${Math.max(0, Math.min(100, item.percentual))}%"></div></div></div>`
    ).join('') || '<p>Sem informações para os filtros selecionados.</p>';

    const linhasDioceses = resumo.porDiocese.map(item =>
      `<tr><td>${escapar(item.nome)}</td><td>${escapar(item.uf)}</td><td class="num">${numero(item.quantidade)}</td></tr>`
    ).join('');

    const dataEmissao = new Date().toLocaleString('pt-BR');
    const conhecido = resumo.comUnidade + resumo.semUnidade;
    // Reutiliza o Vexillum oficial já utilizado nos relatórios (public/relatorios/Vexillum_Legionis.jpg).
    // URL absoluta, pois a impressão é aberta em uma nova janela about:blank.
    const vexillumUrl = new URL('relatorios/Vexillum_Legionis.jpg', document.baseURI).href;

    const pagina = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Dashboard — Igrejas, Paróquias e Sedes</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing:border-box; }
  body { margin:0; font: 10pt Arial, Helvetica, sans-serif; color:#292929; background:#fff; }
  header { border-bottom:2px solid #7e2528; padding-bottom:10px; margin-bottom:15px; }
  .cabecalho-marca { display:flex; gap:14px; align-items:center; margin-bottom:8px; }
  .vexillum { max-width:52px; max-height:72px; width:auto; height:auto; object-fit:contain; }
  .cabecalho-titulo { flex:1; }
  .logotipo-ausente { display:none; color:#9a2828; font-size:8pt; }
  @media print { .cabecalho-marca { break-inside:avoid; } }
  h1 { margin:0 0 6px; font-size:18pt; color:#7e2528; }
  h2 { font-size:11pt; margin:0 0 10px; color:#64232a; }
  p { margin:5px 0; }
  .muted { color:#555; font-size:9pt; }
  .indicadores { display:grid; grid-template-columns:repeat(4,1fr); gap:7px; margin:14px 0; }
  .indicador { border:1px solid #d7d7d7; padding:10px 7px; border-radius:5px; }
  .indicador strong { display:block; color:#7e2528; font-size:19pt; margin-bottom:5px; }
  .indicador span { font-size:8pt; }
  .grade { display:grid; grid-template-columns:1fr 1fr; gap:12px; align-items:start; }
  section { border:1px solid #e1e1e1; padding:10px; border-radius:6px; margin:0 0 12px; break-inside:avoid; }
  table { width:100%; border-collapse:collapse; font-size:9pt; }
  th, td { padding:5px; border-bottom:1px solid #ddd; text-align:left; vertical-align:top; }
  thead th, tfoot th { background:#f2eeee; }
  .num { text-align:right; white-space:nowrap; }
  .barra-item { margin-bottom:8px; }
  .barra-rotulo { display:flex; justify-content:space-between; gap:10px; margin-bottom:3px; }
  .barra { height:9px; border-radius:5px; background:#eaeaea; overflow:hidden; }
  .barra-valor { height:100%; background:#8c2930; }
  .barra-valor.fisica { background:#4e7486; }
  .vinculos { display:flex; gap:18px; flex-wrap:wrap; }
  .nota { font-size:8pt; color:#666; margin-top:8px; }
  .toolbar { display:flex; justify-content:end; padding:10px; border-bottom:1px solid #ddd; }
  button { cursor:pointer; padding:8px 15px; border:0; border-radius:4px; background:#7e2528; color:white; font-size:11pt; }
  @media print {
    .toolbar { display:none !important; }
    header, section, .indicador, .barra-item, tr { break-inside:avoid; }
    .barra-valor { print-color-adjust:exact; -webkit-print-color-adjust:exact; }
  }
  @media (max-width:600px) { .grade { grid-template-columns:1fr; } .indicadores { grid-template-columns:repeat(2,1fr); } }
</style></head><body>
<div class="toolbar"><button onclick="window.print()">Imprimir / Salvar como PDF</button></div>
<header><div class="cabecalho-marca">
  <img class="vexillum" src="${escapar(vexillumUrl)}" alt="Vexillum oficial da Legião de Maria"
    onerror="this.style.display='none';document.getElementById('logo-ausente').style.display='block'">
  <div class="cabecalho-titulo"><h1>Dashboard — Igrejas / Paróquias / Sedes</h1>
  <p><strong>Filtros aplicados:</strong> ${escapar(this.filtroDescricao)}</p>
  <p class="muted">Emitido em ${escapar(dataEmissao)} · SysLegioMariae</p></div>
</div><div id="logo-ausente" class="logotipo-ausente">Vexillum não localizado em public/relatorios/Vexillum_Legionis.jpg.</div></header>
<div class="indicadores">
  <div class="indicador"><strong>${numero(resumo.total)}</strong><span>Estabelecimentos</span></div>
  <div class="indicador"><strong>${numero(resumo.dioceses)}</strong><span>Dioceses / Arquidioceses representadas</span></div>
  <div class="indicador"><strong>${numero(resumo.subdivisoes)}</strong><span>Subdivisões com estabelecimentos</span></div>
  <div class="indicador"><strong>${numero(resumo.semEstrutura)}</strong><span>Sem hierarquia identificada</span></div>
</div>
<div class="grade">
  <section><h2>Estabelecimentos por categoria</h2>
    <table><thead><tr><th>Categoria</th><th class="num">Quantidade</th><th class="num">%</th></tr></thead>
      <tbody>${linhasCategorias}</tbody>
      <tfoot><tr><th>Total</th><th class="num">${numero(resumo.total)}</th><th class="num">${resumo.total ? '100%' : '0%'}</th></tr></tfoot>
    </table>
  </section>
  <section><h2>Distribuição por UF da sede eclesiástica</h2>${barras(resumo.porUfSede, '')}
    <h2 style="margin-top:14px">UF física dos estabelecimentos</h2>${barras(resumo.porUfFisica, 'fisica')}
  </section>
</div>
<section><h2>Quantitativo por Diocese / Arquidiocese</h2>
  <table><thead><tr><th>Diocese / Arquidiocese</th><th>UF da sede</th><th class="num">Estabelecimentos</th></tr></thead>
    <tbody>${linhasDioceses}</tbody>
    <tfoot><tr><th colspan="2">Total com diocese identificada</th><th class="num">${numero(resumo.total - resumo.semEstrutura)}</th></tr></tfoot>
  </table>
</section>
<section><h2>Vínculo com unidades legionárias</h2>
  <div class="vinculos">
    <span>Com unidade: <b>${numero(resumo.comUnidade)}</b></span>
    <span>Sem unidade: <b>${numero(resumo.semUnidade)}</b> (<b>${percentual(resumo.percentualSemUnidade)}</b>)</span>
    <span>Sem contagem informada: <b>${numero(resumo.semContagem)}</b></span>
  </div>
  ${resumo.semContagem ? `<p class="nota">Percentual calculado sobre ${numero(conhecido)} estabelecimentos com contagem conhecida.</p>` : ''}
</section>
<p class="nota">Categorias estimadas pela denominação do estabelecimento. Subdivisões contabilizadas somente se presentes na hierarquia de algum estabelecimento da pesquisa. Os resultados refletem os registros retornados pela API e podem estar sujeitos ao limite da consulta.</p>
</body></html>`;

    janela.document.open();
    janela.document.write(pagina);
    janela.document.close();
    janela.focus();
    // O botão na janela impressa permanece disponível mesmo se a impressão automática for bloqueada.
    janela.addEventListener('load', () => {
      const marca = janela.document.querySelector<HTMLImageElement>('img.vexillum');
      if (!marca) return;
      const imprimirSeDisponivel = () => {
        if (marca.complete && marca.naturalWidth > 0) janela.print();
      };
      if (marca.complete) imprimirSeDisponivel();
      else marca.addEventListener('load', imprimirSeDisponivel, { once: true });
    }, { once: true });
  }

  private normalizar(valor: string): string {
    return (valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  }

  private categoria(nome: string): string {
    const n = this.normalizar(nome);
    if (/SANTUARIO/.test(n)) return 'Santuários';
    if (/CATEDRAL/.test(n)) return 'Catedrais';
    if (/QUASE[ -]?PAROQUIA/.test(n)) return 'Quase-paróquias';
    if (/PAROQUIA/.test(n)) return 'Paróquias';
    if (/AREA (PASTORAL|MISSIONARIA)/.test(n)) return 'Áreas pastorais/missionárias';
    if (/SEDE/.test(n)) return 'Sedes';
    if (/IGREJA/.test(n)) return 'Igrejas';
    return 'Outros estabelecimentos';
  }

  private totalUnidades(igreja: IgrejaOpcao): number | null {
    const i = igreja as IgrejaOpcao & {
      total_conselhos?: string | number | null;
      total_praesidia?: string | number | null;
    };
    const c = i.totalConselhos ?? i.total_conselhos;
    const p = i.totalPraesidia ?? i.total_praesidia;
    if (c === undefined || c === null || c === '' || p === undefined || p === null || p === '') return null;
    const a = Number(c), b = Number(p);
    return Number.isFinite(a) && Number.isFinite(b) ? a + b : null;
  }

  get resultado(): ResultadoDashboard {
    const porId = new Map(this.estruturas.map(e => [String(e.id), e]));
    const dioceses = new Map<string, LinhaDiocese>();
    const subdivisoes = new Set<string>();
    const categorias = new Map<string, number>();
    const ufSede = new Map<string, number>();
    const ufFisica = new Map<string, number>();
    let semEstrutura = 0;
    let comUnidade = 0;
    let semUnidade = 0;
    let semContagem = 0;

    for (const igreja of this.igrejas as IgrejaComEstrutura[]) {
      const categoria = this.categoria(igreja.nome);
      categorias.set(categoria, (categorias.get(categoria) || 0) + 1);
      const ufIgreja = (igreja.ufSigla || 'Não informada').toUpperCase();
      ufFisica.set(ufIgreja, (ufFisica.get(ufIgreja) || 0) + 1);

      const totalUnidades = this.totalUnidades(igreja);
      if (totalUnidades === null) semContagem++;
      else if (totalUnidades > 0) comUnidade++;
      else semUnidade++;

      let id = igreja.estruturaEclesiasticaId ? String(igreja.estruturaEclesiasticaId) : '';
      const visitados = new Set<string>();
      let principal: EstruturaEclesiastica | undefined;
      while (id && !visitados.has(id)) {
        visitados.add(id);
        const e = porId.get(id);
        if (!e) break;
        if (e.tipoCodigo === 'DIOCESE' || e.tipoCodigo === 'ARQUIDIOCESE' || e.tipoCodigo === 'ORDINARIADO_MILITAR') {
          principal = e;
          break;
        }
        subdivisoes.add(id);
        id = e.estruturaSuperiorId ? String(e.estruturaSuperiorId) : '';
      }
      if (!principal) {
        semEstrutura++;
        continue;
      }
      const chave = String(principal.id);
      const atual = dioceses.get(chave);
      if (atual) atual.quantidade++;
      else dioceses.set(chave, {
        id: chave,
        nome: principal.nome,
        uf: principal.ufSigla || 'Não informada',
        quantidade: 1
      });
      const uf = (principal.ufSigla || 'Não informada').toUpperCase();
      ufSede.set(uf, (ufSede.get(uf) || 0) + 1);
    }
    const total = this.igrejas.length;
    const mapear = (dados: Map<string, number>): Estatistica[] =>
      [...dados].map(([nome, quantidade]) => ({
        nome, quantidade, percentual: total ? (quantidade * 100 / total) : 0
      })).sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR'));

    return {
      total,
      dioceses: dioceses.size,
      subdivisoes: subdivisoes.size,
      categorias: mapear(categorias),
      porUfSede: mapear(ufSede),
      porUfFisica: mapear(ufFisica),
      porDiocese: [...dioceses.values()].sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR')),
      semEstrutura, comUnidade, semUnidade, semContagem,
      percentualSemUnidade: (comUnidade + semUnidade) > 0
        ? (semUnidade * 100) / (comUnidade + semUnidade) : 0
    };
  }
}
