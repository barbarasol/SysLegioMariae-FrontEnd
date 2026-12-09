import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { Breadcrumb, ItemBreadcrumb } from '../../../components/breadcrumb/breadcrumb';
import {
  FrequenciaViceService, type CelulaVice, type ChamadaVice,
  type LinhaVice, type MembroVice, type SituacaoVice, type UnidadeVice, type ResumoChamadaVice
} from '../../../services/frequencia-vice.service';

type GrupoVice = { tipo: string; titulo: string; gruposUf: Array<{ uf: string; linhas: LinhaVice[] }> };

@Component({
  selector: 'app-frequencia-vice-presidente', standalone: true,
  imports: [CommonModule, FormsModule, Breadcrumb],
  templateUrl: './frequencia-vice-presidente.html',
  styleUrl: './frequencia-vice-presidente.scss'
})
export class FrequenciaVicePresidente implements OnInit {
  private readonly api = inject(FrequenciaViceService);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Conselhos-Praesidia', routerLink: '/afiliacao', icone: 'bi-diagram-3' },
    { label: 'Frequência / Vice-presidente', icone: 'bi-clipboard-check' }
  ];

  readonly colunasConselho = [
    { codigo:'DIRETOR_ESPIRITUAL',nome:'D. Esp.' },
    { codigo:'PRESIDENTE',nome:'Pres.' },
    { codigo:'VICE_PRESIDENTE',nome:'V. Pres.' },
    { codigo:'SECRETARIO',nome:'1º Sec.' },
    { codigo:'ASSISTENTE_SECRETARIO',nome:'2º Sec.' },
    { codigo:'TESOUREIRO',nome:'1º Tes.' },
    { codigo:'ASSISTENTE_TESOUREIRO',nome:'2º Tes.' }
  ];
  readonly colunasPraesidium = this.colunasConselho.filter(c =>
    !['ASSISTENTE_SECRETARIO','ASSISTENTE_TESOUREIRO'].includes(c.codigo));

  unidades: UnidadeVice[] = [];
  unidadeId = '';
  dataReuniao = '';
  hoje = this.dataLocal();
  carregandoUnidades = false;
  carregando = false;
  salvando = false;
  erro = '';
  sucesso = '';
  alterado = false;
  chamada: ChamadaVice | null = null;
  readonly anoCorrente = Number(this.hoje.slice(0, 4));
  chamadasAno: ResumoChamadaVice[] = [];
  carregandoHistorico = false;
  erroHistorico = '';
  private aberturaViaHistorico = false;
  /** A data e pedida somente quando o usuario inicia uma nova chamada. */
  novaChamadaAberta = false;
  /** Ignora respostas antigas quando se troca de unidade durante a consulta. */
  private requisicaoHistorico = 0;

  ngOnInit(): void {
    this.carregandoUnidades = true;
    this.api.unidades().pipe(finalize(() => {
      this.carregandoUnidades = false;
      this.cdr.detectChanges();
    })).subscribe({
      next: unidades => { this.unidades = unidades; this.cdr.detectChanges(); },
      error: erro => { this.erro = this.mensagem(erro); this.cdr.detectChanges(); }
    });
  }
  /** Antes de selecionar uma unidade, nenhum historico e exibido. */
  get chamadasVisiveis(): ResumoChamadaVice[] {
    return this.unidadeId
      ? this.chamadasAno.filter(item => item.unidadeId === this.unidadeId)
      : [];
  }

  /** Identifica uma chamada do ano atual com a mesma data da nova chamada. */
  get chamadaNaData(): ResumoChamadaVice | undefined {
    return this.chamadasVisiveis.find(item => item.dataReuniao.slice(0, 10) === this.dataReuniao);
  }

  get podeAbrirNova(): boolean {
    return this.novaChamadaAberta && this.podeAbrir && !this.carregandoHistorico && !this.chamadaNaData;
  }

  /** Consulta o ano corrente somente depois da escolha da unidade. */
  carregarHistorico(): void {
    const unidade = this.unidadeId;
    const requisicao = ++this.requisicaoHistorico;
    this.chamadasAno = [];
    this.erroHistorico = '';
    if (!unidade) {
      this.carregandoHistorico = false;
      this.cdr.detectChanges();
      return;
    }
    this.carregandoHistorico = true;
    this.api.historico(this.anoCorrente)
      .pipe(finalize(() => {
        if (requisicao === this.requisicaoHistorico) {
          this.carregandoHistorico = false;
          this.cdr.detectChanges();
        }
      }))
      .subscribe({
        next: lista => {
          if (requisicao !== this.requisicaoHistorico || this.unidadeId !== unidade) return;
          this.chamadasAno = lista.filter(item => item.unidadeId === unidade);
          this.cdr.detectChanges();
        },
        error: erro => {
          if (requisicao !== this.requisicaoHistorico || this.unidadeId !== unidade) return;
          this.erroHistorico = this.mensagem(erro);
          this.cdr.detectChanges();
        }
      });
  }

  /** Selecionar uma unidade lista suas chamadas, sem abrir a data automaticamente. */
  alterarSelecao(): void {
    if (this.alterado && !window.confirm('Há alterações não salvas. Descartar e trocar de unidade?')) {
      if (this.chamada) {
        this.unidadeId = this.chamada.unidadeId;
        this.dataReuniao = this.chamada.dataReuniao;
      }
      return;
    }
    this.chamada = null;
    this.novaChamadaAberta = false;
    this.dataReuniao = '';
    this.aberturaViaHistorico = false;
    this.alterado = false;
    this.erro = '';
    this.sucesso = '';
    this.carregarHistorico();
    this.cdr.detectChanges();
  }

  /** Botao Nova Chamada: exibe o campo Data da reuniao somente aqui. */
  iniciarNovaChamada(): void {
    if (!this.unidadeId || this.carregando || this.salvando) return;
    if (this.alterado && !window.confirm('Há alterações não salvas. Descartar e iniciar outra chamada?')) return;
    this.chamada = null;
    this.alterado = false;
    this.aberturaViaHistorico = false;
    this.dataReuniao = '';
    this.novaChamadaAberta = true;
    this.erro = '';
    this.sucesso = '';
    this.cdr.detectChanges();
  }

  cancelarNovaChamada(): void {
    if (this.carregando || this.salvando) return;
    this.novaChamadaAberta = false;
    this.dataReuniao = '';
    this.erro = '';
    this.cdr.detectChanges();
  }

  abrirNovaChamada(): void {
    if (!this.podeAbrirNova) return;
    this.aberturaViaHistorico = false;
    this.abrir();
  }

  /** Abre um registro salvo. Concluidas so sao editadas depois da reabertura auditada. */
  editarHistorico(registro: ResumoChamadaVice): void {
    if (this.salvando || this.carregando) return;
    if (this.alterado && !window.confirm('Há alterações não salvas. Descartar e abrir esta chamada?')) return;
    this.unidadeId = registro.unidadeId;
    this.dataReuniao = registro.dataReuniao.slice(0, 10);
    this.chamada = null;
    this.novaChamadaAberta = false;
    this.alterado = false;
    this.aberturaViaHistorico = true;
    this.abrir();
  }

  private dataLocal(): string {
    return new Date().toLocaleDateString('en-CA',{ timeZone:'America/Sao_Paulo' });
  }
  get unidadeSelecionada(): UnidadeVice | undefined { return this.unidades.find(u=>u.id===this.unidadeId); }
  get podeAbrir(): boolean {
    return !!this.unidadeId && /^\d{4}-\d{2}-\d{2}$/.test(this.dataReuniao)
      && this.dataReuniao <= this.hoje && !this.carregando && !this.salvando;
  }
  get edicaoPermitida(): boolean { return !!this.chamada && this.chamada.situacao !== 'CONCLUIDA' && !this.salvando; }
  get propria(): LinhaVice | undefined { return this.chamada?.linhas.find(l=>l.propria); }
  get chamadaNominal(): boolean { return this.chamada?.modo==='MEMBROS'; }
  /** Ordenacao alfabetica em portugues, desconsiderando acentos e diferencas de caixa. */
  private readonly comparadorUnidades = new Intl.Collator('pt-BR', {
    sensitivity: 'base',
    numeric: true
  });

  /**
   * Exibe as filiadas por tipo e UF. Dentro de cada UF, a ordem de chamada
   * e alfabetica pelo NOME DA UNIDADE (nao pelo municipio/RA).
   * A numeracao continua entre as UFs do mesmo grupo e o PDF usa esta mesma ordem.
   */
  get grupos(): GrupoVice[] {
    const linhas = (this.chamada?.linhas ?? []).filter(l => !l.propria);
    const ordem = ['COMITIUM','CURIA','PRAESIDIUM'];
    const tipos = [...new Set(linhas.map(l => l.tipo))].sort((a, b) =>
      (ordem.indexOf(a) < 0 ? 99 : ordem.indexOf(a)) -
      (ordem.indexOf(b) < 0 ? 99 : ordem.indexOf(b)) ||
      this.comparadorUnidades.compare(a, b));

    return tipos.map(tipo => {
      const todas = linhas.filter(l => l.tipo === tipo);
      const ufs = [...new Set(todas.map(l => l.uf || 'UF não informada'))].sort();

      return {
        tipo,
        titulo: tipo === 'COMITIUM' ? 'COMITIA'
          : tipo === 'CURIA' ? 'CURIAE'
          : tipo === 'PRAESIDIUM' ? 'PRAESIDIA' : tipo,
        gruposUf: ufs.map(uf => ({
          uf,
          linhas: todas
            .filter(l => (l.uf || 'UF não informada') === uf)
            .sort((a, b) =>
              this.comparadorUnidades.compare(a.nome.trim(), b.nome.trim()) ||
              a.id.localeCompare(b.id))
        }))
      };
    });
  }
  /** RA quando informada, seguida do municipio e da UF da unidade. */
  localizacaoUnidade(unidade: UnidadeVice): string {
    const ra = unidade.ra?.trim();
    const municipio = unidade.municipio?.trim();
    const uf = unidade.uf?.trim();
    return [ra ? `RA ${ra}` : null, municipio, uf].filter(Boolean).join(' — ') || 'Localização não informada';
  }
  numeroSequencial(grupo:GrupoVice,uf:string,indice:number):number {
    let anterior=0;
    for (const secao of grupo.gruposUf) {
      if (secao.uf===uf) return anterior+indice+1;
      anterior+=secao.linhas.length;
    }
    return indice+1;
  }
  get totais(): {c:number;j:number;v:number;f:number;preenchidos:number;total:number} {
    const celulas = this.chamada?.modo==='MEMBROS'
      ? (this.chamada.membros ?? [])
      : (this.chamada?.linhas ?? []).flatMap(l=>l.celulas);
    return {
      c:celulas.filter(c=>c.situacao==='C').length,
      j:celulas.filter(c=>c.situacao==='J').length,
      v:celulas.filter(c=>c.situacao==='V').length,
      f:celulas.filter(c=>c.situacao==='F').length,
      preenchidos:celulas.filter(c=>c.situacao!==null).length,
      total:celulas.length
    };
  }

  abrir(): void {
    if(!this.podeAbrir) return;
    if(this.alterado && !window.confirm('Descartar alterações não salvas e recarregar?')) return;
    const unidadeId=this.unidadeId, data=this.dataReuniao;
    this.carregando=true;this.erro='';this.sucesso='';
    this.api.chamada(unidadeId,data).pipe(finalize(()=>{
      this.carregando=false;this.cdr.detectChanges();
    })).subscribe({
      next: d=>{ if(this.unidadeId===unidadeId && this.dataReuniao===data) {
        const viaHistorico = this.aberturaViaHistorico;
        this.chamada=d; this.alterado=false; this.novaChamadaAberta=false;
        if (!viaHistorico && d.situacao !== 'NOVA') {
          this.sucesso = 'Já existe uma chamada para esta data. O registro existente foi aberto.';
        }
        if (viaHistorico && d.situacao === 'CONCLUIDA') {
          this.sucesso = 'Chamada concluída: para editar, clique em Reabrir com justificativa, no final da chamada.';
        }
        this.aberturaViaHistorico = false;
        this.cdr.detectChanges();
        // A chamada fica abaixo do historico; leve o usuario ao formulario aberto.
        window.requestAnimationFrame(() =>
          document.getElementById('vp-dados')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }},
      error: e=>{this.aberturaViaHistorico=false;this.erro=this.mensagem(e);this.cdr.detectChanges();}
    });
  }
  definir(c:CelulaVice|MembroVice,valor:string):void {
    if(!this.edicaoPermitida) return;
    c.situacao = (valor === '' ? null : valor) as SituacaoVice;
    this.alterado=true;
  }
  marcarAlterado(): void {this.alterado=true;}
  editarObservacao(c: CelulaVice | MembroVice): void {
    if (!this.edicaoPermitida) return;
    const nome = 'nome' in c ? c.nome : c.cargoNome;
    const texto = window.prompt(`Observação — ${nome}:`, c.observacao);
    if (texto === null) return;
    if (texto.length > 500) { this.erro = 'A observação pode ter no máximo 500 caracteres.'; return; }
    c.observacao = texto.trim(); this.alterado = true;
  }
  private registros():Array<{unidadeId:string;cargoId:string;situacao:SituacaoVice;observacao:string}> {
    return this.chamada?.modo==='CARGOS' ? this.chamada.linhas.flatMap(l=>l.celulas.map(c=>({
      unidadeId:l.id,cargoId:c.cargoId,situacao:c.situacao,observacao:c.observacao
    }))) : [];
  }
  private membros(): Array<{membroId:string;situacao:SituacaoVice;observacao:string}> {
    return this.chamada?.modo==='MEMBROS'
      ? this.chamada.membros.map(m=>({membroId:m.membroId,situacao:m.situacao,observacao:m.observacao}))
      : [];
  }
  salvar(concluir=false):void {
    const d=this.chamada;
    if(!d||!this.edicaoPermitida||this.salvando) return;
    if(!Number.isInteger(Number(d.numeroChamada))||Number(d.numeroChamada)<1){this.erro='Informe o número da chamada.';return;}
    if(d.modo==='MEMBROS' && !d.membros.length) {
      this.erro='Cadastre ao menos um membro ativo vinculado ao Praesidium antes de salvar a chamada.';
      return;
    }
    if(concluir&&!window.confirm(`Concluir a chamada nº ${d.numeroChamada}? Campos vazios continuarão sem informação.`)) return;
    this.salvando=true;this.erro='';this.sucesso='';
    this.api.salvar({unidadeId:d.unidadeId,dataReuniao:d.dataReuniao,
      numeroChamada:Number(d.numeroChamada),versao:d.versao,
      observacao:d.observacao,concluir,registros:this.registros(),membros:this.membros()})
      .pipe(finalize(()=>{this.salvando=false;this.cdr.detectChanges();}))
      .subscribe({
        next:nova=>{this.chamada=nova;this.alterado=false;
          this.sucesso=concluir?'Chamada concluída e registrada.':'Rascunho salvo.';
          this.carregarHistorico();this.cdr.detectChanges();},
        error:e=>{this.erro=this.mensagem(e);this.cdr.detectChanges();}
      });
  }
  reabrir():void {
    const d=this.chamada;
    if(!d || d.situacao!=='CONCLUIDA'||this.salvando) return;
    const justificativa=window.prompt('Justificativa da reabertura (mínimo 10 caracteres):');
    if(justificativa===null) return;
    if(justificativa.trim().length<10){this.erro='Informe uma justificativa com pelo menos 10 caracteres.';return;}
    this.salvando=true;this.erro='';this.sucesso='';
    this.api.reabrir({unidadeId:d.unidadeId,dataReuniao:d.dataReuniao,
      versao:d.versao,justificativa:justificativa.trim()})
      .pipe(finalize(()=>{this.salvando=false;this.cdr.detectChanges();}))
      .subscribe({
        next:nova=>{this.chamada=nova;this.sucesso='Chamada reaberta. A justificativa ficou registrada na auditoria.';
          this.carregarHistorico();this.cdr.detectChanges();},
        error:e=>{this.erro=this.mensagem(e);this.cdr.detectChanges();}
      });
  }
  private mensagem(erro:unknown):string {
    const e=erro as {error?:{message?:string;erro?:string};message?:string};
    return e?.error?.message || e?.error?.erro || e?.message || 'Não foi possível concluir a operação.';
  }
  private esc(v:unknown):string {
    return String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  private dataBr(d:string):string {
    const s=d.slice(0,10); return /^\d{4}-\d{2}-\d{2}$/.test(s)
      ? `${s.slice(8,10)}/${s.slice(5,7)}/${s.slice(0,4)}` : s;
  }
  private tabelaMembrosImpressao(membros: MembroVice[]): string {
    const linhas=membros.map((m,i)=>`<tr><td class="sequencia">${i+1}</td>
      <td>${this.esc(m.nome)}</td><td>${this.esc(m.categoriaNome||'')}</td>
      <td>${this.esc(this.cargoApresentacao(m.cargoCodigo,m.cargoNome))}</td>
      <td class="codigo">${this.esc(m.situacao||'')}</td>
      <td>${this.esc(m.observacao)}</td></tr>`).join('');
    return `<section><table><thead><tr class="categoria"><th colspan="6">MEMBROS ATIVOS DO PRAESIDIUM</th></tr>
      <tr><th class="sequencia">Nº</th><th>Membro</th><th>Categoria</th><th>Ofício</th><th>Sit.</th><th>Observação</th></tr>
      </thead><tbody>${linhas}</tbody></table></section>`;
  }
  cargoApresentacao(codigo:string|null,nome:string|null):string {
    if(codigo==='ASSISTENTE_SECRETARIO') return '2º Secretário';
    if(codigo==='ASSISTENTE_TESOUREIRO') return '2º Tesoureiro';
    return nome||'—';
  }
  private tabelaImpressao(linhas:LinhaVice[], titulo:string, inicio=1):string {
    if(!linhas.length) return '';
    const colunas=(linhas[0].tipo==='PRAESIDIUM' ? this.colunasPraesidium : this.colunasConselho);
    // Larguras reais definidas no COLGROUP: o primeiro THEAD tem colspan,
    // portanto o layout automatico de tabelas deixa todas as colunas iguais
    // (inclusive a do nome) no Firefox ao imprimir.
    const nomePercentual = colunas.length === 7 ? 51 : 64;
    const cargoPercentual = (100 - 3 - nomePercentual) / colunas.length;
    const colunasLargura = `<colgroup><col style="width:3%"><col style="width:${nomePercentual}%">${
      colunas.map(() => `<col style="width:${cargoPercentual.toFixed(5)}%">`).join('')
    }</colgroup>`;
    const th=colunas.map(c=>`<th class="cabecalho-cargo">${this.esc(c.nome)}</th>`).join('');
    const trs=linhas.map((l,i)=>{
      const valores=colunas.map(c=>{
        const cel=l.celulas.find(x=>x.cargoCodigo===c.codigo);
        return `<td class="codigo" title="${this.esc(cel?.nomeOficial)}">${this.esc(cel?.situacao || '')}</td>`;
      }).join('');
      const lugar=this.localizacaoUnidade(l);
      const nomeCompleto=[l.tipo,l.nome].filter(Boolean).join(' ').trim();
      // Diminuicao gradual da fonte somente nos nomes excepcionalmente longos.
      // Permite uma linha sem abreviar ou suprimir a identificacao do conselho.
      const nomeFonte=nomeCompleto.length > 95 ? '6.8px'
        : nomeCompleto.length > 75 ? '7.4px'
        : nomeCompleto.length > 55 ? '8px' : '8.7px';
      return `<tr><td class="sequencia">${inicio+i}</td><td class="identificacao-unidade"><strong class="nome-unidade-impressao" style="font-size:${nomeFonte}">${this.esc(nomeCompleto)}</strong><small>${this.esc(lugar)}</small></td>${valores}</tr>`;
    }).join('');
    return `<section><table class="tabela-conselhos">${colunasLargura}<thead><tr class="categoria"><th colspan="${colunas.length+2}">${this.esc(titulo)}</th></tr>
      <tr><th class="sequencia">Nº</th><th>Unidade</th>${th}</tr></thead><tbody>${trs}</tbody></table></section>`;
  }
  imprimir():void {
    const d=this.chamada;
    if(!d)return;
    if(this.alterado){this.erro='Salve as alterações antes de imprimir.';return;}
    if(d.situacao==='NOVA'){this.erro='Salve a chamada antes de imprimir.';return;}
    const popup=window.open('','_blank','width=1120,height=810');
    if(!popup){this.erro='O navegador bloqueou a janela de impressão. Autorize os pop-ups desta página.';return;}
    const propria=d.linhas.filter(l=>l.propria);
    const seccoes=d.modo==='MEMBROS'
      ? this.tabelaMembrosImpressao(d.membros)
      : this.tabelaImpressao(propria,'OFICIAIS DA UNIDADE');
    const grupos=d.modo==='MEMBROS' ? '' : this.grupos.flatMap(g=>{
      let numero=1;
      return g.gruposUf.map(uf=>{
        const html=this.tabelaImpressao(uf.linhas,`${g.titulo} — ${uf.uf}`,numero);
        numero+=uf.linhas.length; return html;
      });
    }).join('');
    const t=this.totais;
    const unidade=this.unidadeSelecionada;
    const titulo=this.esc([unidade?.tipo,unidade?.nome].filter(Boolean).join(' '));
    const cab=String(d.numeroChamada).padStart(3,'0');
    const hoje=this.dataBr(this.dataLocal());
    // Arquivo estatico do Angular (FrontEnd/public/relatorios).
    const vexillumSrc = new URL('relatorios/Vexillum_Legionis.jpg', document.baseURI).href;
    const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Chamada ${this.esc(cab)} - ${titulo}</title>
      <style>
        @page{size:A4 landscape;margin:11mm 10mm}
        *{box-sizing:border-box}body{font:10px Arial,sans-serif;color:#202a31;margin:0}
        /* Cabeçalho compacto: Vexillum discreto e título centralizado, como no Dashboard. */
        .cab{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:18mm;text-align:center;border-bottom:2px solid #8e333a;padding:1mm 15mm 2mm;margin-bottom:7px;break-inside:avoid}
        .vexillum-relatorio{position:absolute;top:1mm;left:0;height:16mm;width:auto;max-width:11mm;object-fit:contain}
        h1{font-size:14px;margin:0 0 2px;color:#762c32}h2{font-size:11px;margin:0}
        .sub{font-size:9px;margin-top:2px}.provisoria{color:#9a6413;font-weight:bold}
        /* Bordas independentes por celula: Firefox/print pode omitir
           divisoes de linhas quando border-collapse:collapse cruza paginas. */
        table{width:100%;border-collapse:separate;border-spacing:0;
              border-top:.30mm solid #69717a;border-left:.30mm solid #69717a;
              margin:0 0 10px;table-layout:fixed}
        th,td{border:0;border-right:.30mm solid #69717a;
              border-bottom:.30mm solid #69717a;
              padding:4px 5px;vertical-align:middle}
        thead{display:table-header-group}
        thead th{background:#edf1f6;font-weight:700}
        .categoria th{background:#81323a;color:#fff;text-align:left;letter-spacing:.3px}
        tbody tr{break-inside:avoid;page-break-inside:avoid}
        /* Colgroup controla a largura das colunas da matriz, mesmo com colspan. */
        table.tabela-conselhos{margin-bottom:6px}
        .tabela-conselhos th,.tabela-conselhos td{padding:2px 3px;line-height:1.12}
        .tabela-conselhos th.sequencia,.tabela-conselhos td.sequencia{
          width:auto;text-align:center;font-size:8px;padding:1px 0}
        .tabela-conselhos .identificacao-unidade{padding:2px 4px;vertical-align:middle}
        .tabela-conselhos .nome-unidade-impressao{display:block;white-space:nowrap;
          font-weight:700;line-height:1.1;letter-spacing:-.12px}
        .tabela-conselhos .identificacao-unidade small{display:block;font-size:7px;
          line-height:1.08;color:#66717a;margin-top:1px}
        .tabela-conselhos th.cabecalho-cargo{font-size:8px;text-align:center;
          white-space:nowrap;padding:2px 0}
        .tabela-conselhos td.codigo{font-size:9px;font-weight:bold;text-align:center;
          width:auto;padding:1px 0}
        /* Outros relatorios (como o nominal do Praesidium) mantem sua largura. */
        table:not(.tabela-conselhos) th:first-child,
        table:not(.tabela-conselhos) td.sequencia{width:26px}
        table:not(.tabela-conselhos) th:nth-child(2){width:44%}
        table:not(.tabela-conselhos) td.codigo{text-align:center;font-weight:bold;font-size:11px;width:6%}
        table:not(.tabela-conselhos) td small{font-size:8px;color:#66717a;display:block}
        .resumo{margin-top:8px;display:flex;gap:8px;justify-content:space-between;break-inside:avoid}
        .resumo div{flex:1;border:1px solid #bcc7cf;text-align:center;padding:7px 4px;background:#f7f9fb}
        .resumo strong{display:block;font-size:15px;color:#792d33}
        .legenda{margin-top:9px;color:#455560}
        .rodape{margin-top:25px;display:flex;justify-content:space-between;gap:25px;break-inside:avoid}
        .assinatura{width:46%;text-align:center;border-top:1px solid #555;padding-top:5px}
        .botoes{margin-bottom:8px}button{padding:9px 15px;border:0;border-radius:6px;background:#812d35;color:#fff;cursor:pointer}
        @media print{
          .botoes{display:none}
          table,th,td{-webkit-print-color-adjust:exact;print-color-adjust:exact}
          tbody tr td{border-bottom:.30mm solid #69717a !important}
          .tabela-conselhos thead{break-after:avoid-page;page-break-after:avoid}
          .tabela-conselhos tr{break-inside:avoid;page-break-inside:avoid}
        }
      </style></head><body>
      <div class="botoes"><button id="imprimir-vp" type="button">Imprimir / Salvar como PDF</button></div>
      <header class="cab"><img class="vexillum-relatorio" src="${vexillumSrc}" alt="Vexillum Legionis" decoding="sync">
       <h1>LEGIÃO DE MARIA — CHAMADA Nº ${this.esc(cab)}</h1>
       <h2>${titulo}</h2><div class="sub">Reunião de ${this.dataBr(d.dataReuniao)}
       ${d.situacao!=='CONCLUIDA'?'<span class="provisoria"> — RELATÓRIO PROVISÓRIO</span>':''}</div></header>
      ${seccoes}${grupos}
      <div class="resumo"><div><strong>${t.c}</strong>Compareceram (C)</div>
       <div><strong>${t.j}</strong>Justificaram (J)</div>
       <div><strong>${t.v}</strong>Cargos vagos (V)</div>
       <div><strong>${t.f}</strong>Faltaram (F)</div>
       <div><strong>${t.preenchidos}/${t.total}</strong>${d.modo==='MEMBROS'?'Membros informados':'Posições informadas'}</div></div>
      <div class="legenda">Legenda: C — Compareceu; J — Justificou; V — Cargo vago; F — Faltou. Campo em branco: não informado.</div>
      <div class="rodape"><span>Emitido em ${this.esc(hoje)}<br>SysLegioMariae</span>
        <div class="assinatura">Vice-presidente<br>${this.esc(d.vicePresidenteAtivo || '')}</div></div>
      </body></html>`;
    popup.document.open(); popup.document.write(html); popup.document.close();
    // Evita que o vexillum fique em branco se a impressão começar antes da imagem carregar.
    popup.document.getElementById('imprimir-vp')?.addEventListener('click', () => {
      const imagens = Array.from(popup.document.images);
      Promise.all(imagens.map(imagem => imagem.complete
        ? Promise.resolve()
        : new Promise<void>(resolver => {
            imagem.addEventListener('load', () => resolver(), { once: true });
            imagem.addEventListener('error', () => resolver(), { once: true });
          })
      )).then(() => { if (!popup.closed) popup.print(); });
    });
    popup.focus();
  }
}
