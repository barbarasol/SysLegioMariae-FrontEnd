import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, finalize } from 'rxjs';
import { CatalogosMembro, MembroListado, MembroEdicao, ResumoMembros, AniversarianteMembro } from '../../models/membro.model';
import { mensagemDeErro } from '../../services/usuario.service';
import { MembroService, type MeuCadastroMembro, type AtualizarMeuCadastroInput, type MembroPendenteValidacao } from '../../services/membro.service';
import { ToastService } from '../../services/toast.service';
import { MensagemAniversarioService, type MensagemAniversarioUnidade, corpoMensagemAniversario, mensagemAssinada, ASSINATURA_ANIVERSARIO } from '../../services/mensagem-aniversario.service';
import { Breadcrumb, ItemBreadcrumb } from '../../components/breadcrumb/breadcrumb';

const ROTULO_STATUS: Record<string, string> = {
  ATIVO: 'Ativo',
  INATIVO: 'Inativo',
  FALECIDO: 'Falecido',
  PENDENTE_VINCULO: 'Aguardando validação pela unidade'
};

function catalogosVazios(): CatalogosMembro {
  return { categorias: [], cargos: [], unidades: [] };
}

@Component({
  imports: [FormsModule, Breadcrumb],
  selector: 'app-membros',
  styleUrl: './membros.scss',
  templateUrl: './membros.html'
})
export class Membros implements OnInit, OnDestroy {
  membros: MembroListado[] = [];
  abaAtual: 'MEMBROS'|'ANIVERSARIANTES' = 'MEMBROS';
  /** Dentro de Aniversariantes: a listagem mantém filtros próprios; o WhatsApp consulta o mês inteiro. */
  subabaAniversariantes: 'LISTAGEM' | 'WHATSAPP' = 'LISTAGEM';
  aniversariantesWhatsApp: AniversarianteMembro[] = [];
  carregandoWhatsApp = false;
  pesquisaWhatsAppRealizada = false;
  erroWhatsApp = '';
  private requisicaoWhatsApp?: Subscription;
  
  readonly mensagemPadraoAniversario =
    'Feliz aniversário, {nome}! 🎉\n\n' +
    'Em nome de toda a família legionária da unidade {unidade}, ' +
    'desejamos a você um dia abençoado e um novo ano de graças.\n\n' +
    'Que Nossa Senhora o(a) acompanhe sempre.\n\n' +
    'Com carinho, Salve Maria!\n\n' +
    'SysLegiomariae - Sistema da Legião de Maria';
  mensagemAniversarioWhatsApp = corpoMensagemAniversario(this.mensagemPadraoAniversario);
  editandoMensagemWhatsApp = false;
  readonly assinaturaObrigatoriaWhatsApp = ASSINATURA_ANIVERSARIO;
  modelosWhatsApp: Record<string, MensagemAniversarioUnidade> = {};
  unidadeModeloWhatsAppId = '';
  carregandoModelosWhatsApp = false;
  private versaoModelosWhatsApp = 0;
  salvandoMensagemWhatsApp = false;

  get unidadesComAniversarioWhatsApp(): Array<{ id: string; nome: string; tipo: string }> {
    const unidades = new Map<string, { id: string; nome: string; tipo: string }>();
    for (const pessoa of this.aniversariantesWhatsApp) {
      if (pessoa.unidadeId && !unidades.has(pessoa.unidadeId)) unidades.set(pessoa.unidadeId, {
        id: pessoa.unidadeId, nome: pessoa.unidadeNome, tipo: pessoa.unidadeTipo
      });
    }
    return [...unidades.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  get modeloWhatsAppSelecionado(): string {
    return this.modelosWhatsApp[this.unidadeModeloWhatsAppId]?.mensagem || this.mensagemPadraoAniversario;
  }

  get podeEditarModeloWhatsApp(): boolean {
    return !this.carregandoModelosWhatsApp && this.modelosWhatsApp[this.unidadeModeloWhatsAppId]?.podeEditar === true;
  }

  get pessoaPreviaWhatsApp(): AniversarianteMembro | null {
    const pessoas = this.aniversariantesWhatsApp.filter(p => p.unidadeId === this.unidadeModeloWhatsAppId);
    return pessoas.find(p => this.ehAniversarioHojeWhatsApp(p)) || pessoas[0] || null;
  }

  selecionarUnidadeModeloWhatsApp(unidadeId: string): void {
    if (this.salvandoMensagemWhatsApp) return;
    this.unidadeModeloWhatsAppId = unidadeId;
    this.editandoMensagemWhatsApp = false;
    this.mensagemAniversarioWhatsApp = corpoMensagemAniversario(this.modeloWhatsAppSelecionado);
  }

  private carregarModelosWhatsApp(): void {
    const versao = ++this.versaoModelosWhatsApp;
    const ids = this.unidadesComAniversarioWhatsApp.map(u => u.id);
    const anterior = this.unidadeModeloWhatsAppId;
    this.unidadeModeloWhatsAppId = ids.includes(anterior) ? anterior : (ids[0] || '');
    this.modelosWhatsApp = {};
    this.editandoMensagemWhatsApp = false;
    this.mensagemAniversarioWhatsApp = corpoMensagemAniversario(this.mensagemPadraoAniversario);
    if (!ids.length) { this.carregandoModelosWhatsApp = false; return; }
    this.carregandoModelosWhatsApp = true;
    this.mensagemAniversarioService.listar(ids).subscribe({
      next: modelos => {
        if (versao !== this.versaoModelosWhatsApp) return;
        this.modelosWhatsApp = Object.fromEntries(modelos.map(x => [x.unidadeId, x]));
        this.mensagemAniversarioWhatsApp = corpoMensagemAniversario(this.modeloWhatsAppSelecionado);
        this.carregandoModelosWhatsApp = false;
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        if (versao !== this.versaoModelosWhatsApp) return;
        this.carregandoModelosWhatsApp = false;
        this.toastService.erro(mensagemDeErro(erro, 'Falha ao consultar as mensagens das unidades.'));
        this.cdr.detectChanges();
      }
    });
  }
  readonly variaveisMensagemWhatsApp = ['{nome}', '{nomeCompleto}', '{cargo}', '{unidade}', '{idade}', '{ano}'];
  
  unidadeAniversarioId = '';
  mesAniversario = Number(new Date().toLocaleDateString('en-US',{timeZone:'America/Sao_Paulo',month:'numeric'}));
  diaAniversario = '';
  modoFiltroAniversario: 'MES' | 'DIA' | 'PERIODO' = 'MES';
  diaInicioAniversario = '01';
  diaFimAniversario = '07';
  readonly diasAniversario = Array.from({length:31},(_,i)=>i+1);
  readonly mesesAniversario = [
    'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
    'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'
  ];
  aniversariantes: AniversarianteMembro[] = [];
  carregandoAniversariantes = false;
  pesquisaAniversariosRealizada = false;
  erroAniversariantes = '';
  selecionadosAniversariantes = new Set<string>();
  private requisicaoAniversariantes?: Subscription;

  get unidadesConsulta(): CatalogosMembro['unidades'] {
    return this.catalogos.unidadesFiltro ?? this.catalogos.unidades;
  }

  get unidadesLista(): CatalogosMembro['unidades'] {
    // Conselhos podem ser filtrados na listagem geral apenas pelo PLATFORM_OWNER.
    // Para os demais usuários, a edição de membros continua limitada a Praesidia autorizados.
    return this.platformOwner ? this.unidadesConsulta : this.catalogos.unidades;
  }

  abrirAba(aba:'MEMBROS'|'ANIVERSARIANTES'):void {
    this.abaAtual=aba;
    if(aba==='ANIVERSARIANTES') {
      if(this.filtros.unidadeId) this.unidadeAniversarioId=this.filtros.unidadeId;
      else if(!this.unidadeAniversarioId && this.unidadesConsulta.length===1)
        this.unidadeAniversarioId=this.unidadesConsulta[0].id;
      if (this.subabaAniversariantes === 'WHATSAPP' && this.unidadeAniversarioId && !this.pesquisaWhatsAppRealizada) {
        this.consultarWhatsApp();
      }
    }
    this.cdr.detectChanges();
  }

  alterarUnidadeAniversario():void {
    this.requisicaoAniversariantes?.unsubscribe();
    this.aniversariantes=[];
    this.selecionadosAniversariantes.clear();
    this.pesquisaAniversariosRealizada=false;
    this.carregandoAniversariantes=false;
    this.requisicaoWhatsApp?.unsubscribe();
    this.aniversariantesWhatsApp = [];
    ++this.versaoModelosWhatsApp;
    this.modelosWhatsApp = {};
    this.unidadeModeloWhatsAppId = '';
    this.carregandoWhatsApp = false;
    this.pesquisaWhatsAppRealizada = false;
    this.erroWhatsApp = '';
    if (this.subabaAniversariantes === 'WHATSAPP' && this.unidadeAniversarioId) {
      this.consultarWhatsApp();
    }
  }

  /** Os aniversários de 29/02 também precisam ser consultáveis. */
  get ultimoDiaDoMesAniversario(): number {
    return new Date(2024, Number(this.mesAniversario), 0).getDate();
  }

  get diasValidosAniversario(): number[] {
    return this.diasAniversario.filter(dia => dia <= this.ultimoDiaDoMesAniversario);
  }

  get exibirColunaDiaAniversario(): boolean {
    return this.modoFiltroAniversario === 'PERIODO';
  }

  alterarMesAniversario(): void {
    const ultimoDia = this.ultimoDiaDoMesAniversario;
    if (this.diaAniversario && Number(this.diaAniversario) > ultimoDia) {
      this.diaAniversario = '';
    }
    if (Number(this.diaInicioAniversario) > ultimoDia) {
      this.diaInicioAniversario = String(ultimoDia);
    }
    if (Number(this.diaFimAniversario) > ultimoDia) {
      this.diaFimAniversario = String(ultimoDia);
    }
    this.alterarUnidadeAniversario();
  }

  alterarModoAniversario(): void {
    if (this.modoFiltroAniversario === 'PERIODO') {
      const hoje = new Date();
      const mesAtual = Number(hoje.toLocaleDateString('en-US', {
        timeZone: 'America/Sao_Paulo', month: 'numeric'
      }));
      const diaAtual = Number(hoje.toLocaleDateString('en-US', {
        timeZone: 'America/Sao_Paulo', day: 'numeric'
      }));
      const inicio = mesAtual === Number(this.mesAniversario) ? diaAtual : 1;
      this.diaInicioAniversario = String(inicio);
      this.diaFimAniversario = String(Math.min(inicio + 6, this.ultimoDiaDoMesAniversario));
    }
    if (this.modoFiltroAniversario === 'DIA' && !this.diaAniversario) {
      const hoje = new Date();
      const dia = Number(hoje.toLocaleDateString('en-US', {
        timeZone: 'America/Sao_Paulo', day: 'numeric'
      }));
      this.diaAniversario = String(Math.min(dia, this.ultimoDiaDoMesAniversario));
    }
    this.alterarUnidadeAniversario();
  }

  private formatoDiaMesAniversario(dia: number): string {
    const nomeMes = this.mesesAniversario[Number(this.mesAniversario) - 1] ?? '';
    return `${String(dia).padStart(2, '0')}/${nomeMes.toLocaleLowerCase('pt-BR')}`;
  }

  consultarAniversariantes(): void {
    const unidadeId = this.unidadeAniversarioId;
    const mes = Number(this.mesAniversario);
    const modo = this.modoFiltroAniversario;
    const limite = this.ultimoDiaDoMesAniversario;
    const dia = modo === 'DIA' && this.diaAniversario ? Number(this.diaAniversario) : null;
    const diaInicio = modo === 'PERIODO' ? Number(this.diaInicioAniversario) : null;
    const diaFim = modo === 'PERIODO' ? Number(this.diaFimAniversario) : null;

    if (!unidadeId) {
      this.erroAniversariantes = 'Selecione uma unidade para consultar.';
      return;
    }
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
      this.erroAniversariantes = 'Informe um mês válido.';
      return;
    }
    if (modo === 'DIA' && (dia === null || !Number.isInteger(dia) || dia < 1 || dia > limite)) {
      this.erroAniversariantes = 'Selecione um dia válido do mês.';
      return;
    }
    if (modo === 'PERIODO' && (
      diaInicio === null || diaFim === null ||
      !Number.isInteger(diaInicio) || !Number.isInteger(diaFim) ||
      diaInicio < 1 || diaFim > limite || diaInicio > diaFim
    )) {
      this.erroAniversariantes = 'Informe um período válido dentro do mesmo mês. O dia inicial deve ser menor ou igual ao final.';
      return;
    }

    this.requisicaoAniversariantes?.unsubscribe();
    this.carregandoAniversariantes = true;
    this.erroAniversariantes = '';
    this.aniversariantes = [];
    this.selecionadosAniversariantes.clear();
    this.pesquisaAniversariosRealizada = false;

    this.requisicaoAniversariantes = this.membroService
      .aniversariantes(unidadeId, mes, dia, diaInicio, diaFim)
      .subscribe({
        next: (itens: AniversarianteMembro[]) => {
          // Uma resposta antiga não deve substituir a consulta atual.
          if (this.unidadeAniversarioId !== unidadeId || Number(this.mesAniversario) !== mes ||
              this.modoFiltroAniversario !== modo ||
              (modo === 'DIA' && Number(this.diaAniversario) !== dia) ||
              (modo === 'PERIODO' &&
                (Number(this.diaInicioAniversario) !== diaInicio || Number(this.diaFimAniversario) !== diaFim))) {
            return;
          }
          this.aniversariantes = itens;
          this.pesquisaAniversariosRealizada = true;
          this.carregandoAniversariantes = false;
          this.cdr.detectChanges();
        },
        error: (erro: HttpErrorResponse) => {
          this.carregandoAniversariantes = false;
          this.pesquisaAniversariosRealizada = false;
          this.erroAniversariantes = mensagemDeErro(erro, 'Não foi possível consultar os aniversariantes.');
          this.cdr.detectChanges();
        }
      });
  }

  selecionarAniversariante(id:string,checked:boolean):void {
    if(checked)this.selecionadosAniversariantes.add(id);
    else this.selecionadosAniversariantes.delete(id);
  }
  get todosAniversariantesSelecionados():boolean {
    return this.aniversariantes.length>0 &&
      this.aniversariantes.every(x=>this.selecionadosAniversariantes.has(x.membroId));
  }
  selecionarTodosAniversariantes(checked:boolean):void {
    this.selecionadosAniversariantes=new Set(checked?this.aniversariantes.map(x=>x.membroId):[]);
  }
  get aniversariantesSelecionados():AniversarianteMembro[] {
    return this.aniversariantes.filter(x=>this.selecionadosAniversariantes.has(x.membroId));
  }
  linkWhatsApp(celular:string|null):string|null {
    const d=String(celular??'').replace(/\D/g,'');
    if(!d) return null;
    const numero=d.startsWith('55')&&[12,13].includes(d.length)?d:
      [10,11].includes(d.length)?`55${d}`:'';
    return numero?`https://wa.me/${numero}`:null;
  }
  async copiarAniversariantes():Promise<void> {
    const itens=this.aniversariantesSelecionados;
    if(!itens.length) return;
    const texto=itens.map((m,i)=>
      `${i+1}. ${m.nome} — ${m.cargoNome||'Sem cargo'} — ${m.unidadeTipo} ${m.unidadeNome}` +
      (this.exibirColunaDiaAniversario ? ` — ${this.formatoDiaMesAniversario(m.nascimentoDia)}` : '')
    ).join('\n');
    try {
      if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(texto);}
      else {
        const area=document.createElement('textarea');area.value=texto;
        area.style.position='fixed';area.style.left='-9999px';
        document.body.appendChild(area);area.select();
        const sucesso=document.execCommand('copy');area.remove();
        if(!sucesso)throw new Error('Cópia não permitida');
      }
      this.toastService.sucesso(`${itens.length} aniversariante(s) copiado(s), sem contatos e idade.`);
    }catch{this.toastService.erro('Não foi possível copiar. Confira as permissões do navegador.');}
  }

  private escaparHtml(v:unknown):string {
    return String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  imprimirAniversariantes():void {
    // A nomenclatura do cargo muda apenas no relatório de aniversariantes.
    const cargoParaImpressao = (nome: string | null | undefined): string => {
      const original = nome?.trim() || '—';
      const normalizado = original.normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase().replace(/\s+/g, ' ').trim();
      if (/^ASSISTENTE\s+(?:DE|DO|DA)\s+SECRETARI[OA]$/.test(normalizado)) return '2º Secretário';
      if (/^ASSISTENTE\s+(?:DE|DO|DA)\s+(?:TESOURARI[AO]|TESOUREIR[OA])$/.test(normalizado)) return '2º Tesoureiro';
      return original;
    };
    const selecionados=this.aniversariantesSelecionados;
    if(!selecionados.length)return;
    const popup=window.open('','_blank','width=1000,height=800');
    if(!popup){this.toastService.erro('Permita janelas de impressão no navegador.');return;}
    const unidade=this.unidadesConsulta.find(u=>u.id===this.unidadeAniversarioId);
    const descricao=[unidade?.tipo,unidade?.nome].filter(Boolean).join(' ');
    const nomeMes = this.mesesAniversario[Number(this.mesAniversario) - 1] ?? '';
    const mesMinusculo = nomeMes.toLocaleLowerCase('pt-BR');
    const modo = this.modoFiltroAniversario;
    const diasSelecionados = [...new Set(
      selecionados.map(item => Number(item.nascimentoDia))
        .filter(dia => Number.isInteger(dia) && dia >= 1 && dia <= 31)
    )];
    const periodo = modo === 'PERIODO'
      ? `Período: ${String(this.diaInicioAniversario).padStart(2,'0')} a ${String(this.diaFimAniversario).padStart(2,'0')}/${mesMinusculo}`
      : modo === 'DIA'
        ? `${String(this.diaAniversario).padStart(2,'0')}/${mesMinusculo}`
        : diasSelecionados.length === 1
          ? `${String(diasSelecionados[0]).padStart(2,'0')}/${mesMinusculo}`
          : nomeMes;
    const instanteEmissao = new Date();
    const dataEmissao = instanteEmissao.toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric'
    });
    const horaEmissao = instanteEmissao.toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit',
      second: '2-digit', hour12: false
    });
    const linhas=selecionados.map((m,i)=>`<tr><td>${i+1}</td>
      <td>${this.escaparHtml(this.formatoDiaMesAniversario(m.nascimentoDia))}</td>
      <td>${this.escaparHtml(m.nome)}</td>
      <td>${this.escaparHtml(cargoParaImpressao(m.cargoNome))}</td>
      <td>${this.escaparHtml(`${m.unidadeTipo} ${m.unidadeNome}`)}</td>
      </tr>`).join('');
    const gerarHtml = (mensagemCadastrada: string | null): string => {
    // A mensagem cadastrada é individual; na impressão coletiva, a saudação
    // refere-se aos legionários aniversariantes e a unidade emissora do relatório.
    // Não altera o texto salvo nem a mensagem usada no WhatsApp.
    const mensagemParaRelatorio = (mensagemCadastrada ?? '').trim()
      .replace(/\{nome\}/gi, 'irmão(ã) legionário(a)')
      .replace(
        /Em nome de toda a família legionária da unidade\s*\{unidade\},\s*desejamos/giu,
        'Em nome de toda a família legionária da unidade {unidade}, desejamos'
      )
      .replace(/\{unidade\}/gi, descricao || 'unidade selecionada');
    const mensagemRodape = mensagemParaRelatorio
      ? `<section class="mensagem-unidade"><h2>Mensagem da unidade</h2><div>${this.escaparHtml(mensagemParaRelatorio)}</div></section>`
      : '';
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Aniversariantes - ${this.escaparHtml(descricao)}</title><style>
      @page{size:A4 landscape;margin:12mm 12mm 19mm}*{box-sizing:border-box}
      body{font:11px Arial,sans-serif;color:#26343e;margin:0}
      header{min-height:76px;position:relative;border-bottom:2px solid #843238;
        text-align:center;padding:8px 75px 14px;margin-bottom:15px}
      header img{position:absolute;left:0;top:0;height:65px;max-width:65px;object-fit:contain}
      h1{font-size:17px;color:#7b2832;margin:5px 0}p{margin:3px 0}
      table{width:100%;border-collapse:collapse}th,td{border:1px solid #89959c;padding:7px;text-align:left}
      th{background:#e9edf2}thead{display:table-header-group}tr{break-inside:avoid}
      .botoes{margin:10px 0}button{padding:8px;background:#7b2832;color:white;border:0;border-radius:5px;cursor:pointer}
      .mensagem-unidade{margin-top:20px;break-inside:avoid;page-break-inside:avoid;}
      .mensagem-unidade h2{font-size:12px;color:#7b2832;margin:0 0 8px;}
      .mensagem-unidade div{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;}
      footer{margin-top:16px;border-top:1px solid #bec7cc;padding-top:5px;
        text-align:right;color:#57636c;font-size:9px}
      @media print{
        .botoes{display:none}
        footer{position:fixed;left:0;right:0;bottom:-11mm;margin:0}
      }
      </style></head><body>
      <div class="botoes"><button onclick="window.print()">Imprimir / Salvar PDF</button></div>
      <header><img src="${location.origin}/relatorios/Vexillum_Legionis.jpg" alt="Vexillum da Legião de Maria">
      <h1>LEGIÃO DE MARIA — ANIVERSARIANTES</h1>
      <p>${this.escaparHtml(descricao)}</p><p>${this.escaparHtml(periodo)}</p></header>
      <table><thead><tr><th>Nº</th><th>Aniversário</th><th>Nome</th><th>Cargo</th><th>Unidade</th></tr></thead>
      <tbody>${linhas}</tbody></table>
      ${mensagemRodape}
      <footer>Relatório gerado pelo SysLegioMariae em ${this.escaparHtml(dataEmissao)} às ${this.escaparHtml(horaEmissao)}h</footer>
      </body></html>`;
    };
    const preencherImpressao = (mensagem: string | null): void => {
      if (popup.closed) return;
      popup.document.open();
      popup.document.write(gerarHtml(mensagem));
      popup.document.close();
      popup.focus();
    };

    // A mensagem é específica da unidade selecionada, e não das unidades
    // individuais de cada aniversariante abrangido pelo relatório.
    // Buscar o texto mais recente antes de preencher a prévia de impressão.
    popup.document.open();
    popup.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Preparando relatório</title></head><body><p>Carregando a mensagem da unidade para a impressão...</p></body></html>');
    popup.document.close();
    this.mensagemAniversarioService.listar([this.unidadeAniversarioId]).subscribe({
      next: modelos => {
        const cadastrado = modelos.find(modelo => modelo.unidadeId === this.unidadeAniversarioId);
        preencherImpressao(cadastrado?.mensagem ?? null);
      },
      error: (erro: HttpErrorResponse) => {
        this.toastService.erro(mensagemDeErro(erro, 'Não foi possível consultar a mensagem cadastrada da unidade.'));
        preencherImpressao(null);
      }
    });
  }

    /** Muda a apresentação sem alterar os filtros e resultados da listagem. */
    abrirSubabaAniversario(aba: 'LISTAGEM' | 'WHATSAPP'): void {
      this.subabaAniversariantes = aba;
      if (aba === 'WHATSAPP' && this.unidadeAniversarioId && !this.pesquisaWhatsAppRealizada && !this.carregandoWhatsApp) {
        this.consultarWhatsApp();
      }
      this.cdr.detectChanges();
    }

    /** Consulta todos os aniversariantes do mês; não herda o filtro dia/período da Listagem. */
    consultarWhatsApp(): void {
      const unidadeId = this.unidadeAniversarioId;
      const mes = Number(this.mesAniversario);
      this.requisicaoWhatsApp?.unsubscribe();
      this.aniversariantesWhatsApp = [];
      this.pesquisaWhatsAppRealizada = false;
      this.erroWhatsApp = '';
      if (!unidadeId) {
        this.erroWhatsApp = 'Selecione a unidade para consultar os aniversariantes.';
        this.carregandoWhatsApp = false;
        return;
      }
      if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
        this.erroWhatsApp = 'Selecione um mês válido.';
        this.carregandoWhatsApp = false;
        return;
      }
      this.carregandoWhatsApp = true;
      this.requisicaoWhatsApp = this.membroService.aniversariantes(unidadeId, mes).subscribe({
        next: (itens: AniversarianteMembro[]) => {
          if (this.unidadeAniversarioId !== unidadeId || Number(this.mesAniversario) !== mes) return;
          this.aniversariantesWhatsApp = Array.isArray(itens) ? itens : [];
          this.carregarModelosWhatsApp();
          this.pesquisaWhatsAppRealizada = true;
          this.carregandoWhatsApp = false;
          this.cdr.detectChanges();
        },
        error: (erro: HttpErrorResponse) => {
          if (this.unidadeAniversarioId !== unidadeId || Number(this.mesAniversario) !== mes) return;
          this.erroWhatsApp = mensagemDeErro(erro, 'Não foi possível consultar o calendário de aniversariantes.');
          this.carregandoWhatsApp = false;
          this.cdr.detectChanges();
        }
      });
    }

    private get hojeSaoPaulo(): { dia: number; mes: number; ano: number } {
      const formato = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Sao_Paulo', year: 'numeric', month: 'numeric', day: 'numeric'
      });
      const partes = formato.formatToParts(new Date());
      const numero = (tipo: string) => Number(partes.find(p => p.type === tipo)?.value ?? 0);
      return { dia: numero('day'), mes: numero('month'), ano: numero('year') };
    }

    get nomeMesWhatsApp(): string {
      return this.mesesAniversario[Number(this.mesAniversario) - 1] ?? '';
    }

    get gradeMesWhatsApp(): Array<Array<number | null>> {
      const mes = Number(this.mesAniversario);
      if (!Number.isInteger(mes) || mes < 1 || mes > 12) return [];
      const ano = this.hojeSaoPaulo.ano;
      const inicio = new Date(ano, mes - 1, 1).getDay();
      const dias = new Date(ano, mes, 0).getDate();
      const celulas: Array<number | null> = [
        ...Array.from({ length: inicio }, () => null),
        ...Array.from({ length: dias }, (_, i) => i + 1)
      ];
      while (celulas.length % 7 !== 0) celulas.push(null);
      const semanas: Array<Array<number | null>> = [];
      for (let i = 0; i < celulas.length; i += 7) semanas.push(celulas.slice(i, i + 7));
      return semanas;
    }

    get diasComAniversarioWhatsApp(): Set<number> {
      return new Set(this.aniversariantesWhatsApp.map(p => p.nascimentoDia));
    }

    get gruposAniversarioWhatsApp(): Array<{ dia: number; pessoas: AniversarianteMembro[] }> {
      const grupos = new Map<number, AniversarianteMembro[]>();
      for (const pessoa of this.aniversariantesWhatsApp) {
        const grupo = grupos.get(pessoa.nascimentoDia) ?? [];
        grupo.push(pessoa);
        grupos.set(pessoa.nascimentoDia, grupo);
      }
      return [...grupos.entries()].sort((a, b) => a[0] - b[0])
        .map(([dia, pessoas]) => ({ dia, pessoas }));
    }

    ehHojeWhatsApp(dia: number): boolean {
      const hoje = this.hojeSaoPaulo;
      return hoje.dia === dia && hoje.mes === Number(this.mesAniversario);
    }

    ehAniversarioHojeWhatsApp(pessoa: AniversarianteMembro): boolean {
      return this.ehHojeWhatsApp(pessoa.nascimentoDia) &&
        pessoa.nascimentoMes === Number(this.mesAniversario);
    }

    get aniversarianteHojeWhatsApp(): AniversarianteMembro | null {
      return this.aniversariantesWhatsApp.find(p => this.ehAniversarioHojeWhatsApp(p)) ?? null;
    }

    /** Mantém a liberação para envio somente no aniversário, como na página Oficiais. */
    motivoBloqueioWhatsApp(pessoa: AniversarianteMembro): string {
      if (this.ehAniversarioHojeWhatsApp(pessoa)) return '';
      const hoje = this.hojeSaoPaulo;
      if (pessoa.nascimentoMes !== hoje.mes) return 'Aniversário fora do mês atual';
      return pessoa.nascimentoDia > hoje.dia ? 'Aniversário ainda não chegou' : 'A data já passou';
    }

    /** A URL wa.me exige apenas dígitos, já com DDI. */
    numeroWhatsAppMembro(contato: string | null | undefined): string {
      const bruto = String(contato ?? '').trim();
      const digitos = bruto.replace(/\D/g, '');
      if (!digitos) return '';
      const numero = bruto.startsWith('+') ||
        (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13))
        ? digitos
        : ([10, 11].includes(digitos.length) ? `55${digitos}` : '');
      return /^[1-9]\d{7,14}$/.test(numero) ? numero : '';
    }

    telefoneContatoWhatsApp(pessoa: AniversarianteMembro): string {
      return this.numeroWhatsAppMembro(pessoa.celular) || this.numeroWhatsAppMembro(pessoa.telefone);
    }

    /** Mesma apresentação de contato utilizada no calendário dos Oficiais. */
    formatarContatoMembro(contato: string | null | undefined): string {
      const bruto = String(contato ?? '').trim();
      if (!bruto) return '';
      const numero = this.numeroWhatsAppMembro(bruto);
      if (numero.startsWith('55') && (numero.length === 12 || numero.length === 13)) {
        const ddd = numero.slice(2, 4);
        const nacional = numero.slice(4);
        const separacao = nacional.length === 9 ? 5 : 4;
        return `+55 (${ddd}) ${nacional.slice(0, separacao)}-${nacional.slice(separacao)}`;
      }
      return numero ? `+${numero}` : bruto;
    }

    mensagemPersonalizadaWhatsApp(pessoa: AniversarianteMembro | null): string {
      if (!pessoa) return mensagemAssinada(this.modeloWhatsAppSelecionado);
      const tipo = (pessoa.unidadeTipo ?? '').trim();
      const nomeUnidade = (pessoa.unidadeNome ?? '').trim();
      const unidade = tipo && !nomeUnidade.toLocaleUpperCase('pt-BR').startsWith(`${tipo.toLocaleUpperCase('pt-BR')} `)
        ? `${tipo} ${nomeUnidade}` : nomeUnidade || tipo;
      const substituir: Record<string, string> = {
        '{nome}': pessoa.nomePreferido || pessoa.nome,
        '{nomeCompleto}': pessoa.nome,
        '{cargo}': pessoa.cargoNome || 'Legionário(a)',
        '{unidade}': unidade,
        '{idade}': String(pessoa.idade),
        '{ano}': String(this.hojeSaoPaulo.ano)
      };
      const modelo = this.modelosWhatsApp[pessoa.unidadeId]?.mensagem || this.mensagemPadraoAniversario;
      return mensagemAssinada(modelo).replace(/\{nomeCompleto\}|\{nome\}|\{cargo\}|\{unidade\}|\{idade\}|\{ano\}/g,
        chave => substituir[chave] ?? chave);
    }

    editarMensagemAniversarioWhatsApp(): void {
      if (!this.podeEditarModeloWhatsApp) return;
      this.mensagemAniversarioWhatsApp = corpoMensagemAniversario(this.modeloWhatsAppSelecionado);
      this.editandoMensagemWhatsApp = true;
    }

    salvarMensagemAniversarioWhatsApp(): void {
      if (!this.podeEditarModeloWhatsApp || !this.unidadeModeloWhatsAppId || this.salvandoMensagemWhatsApp) return;
      if (!this.mensagemAniversarioWhatsApp.trim()) {
        this.toastService.erro('Informe o texto da mensagem antes de salvar.');
        return;
      }
      const unidadeId = this.unidadeModeloWhatsAppId;
      this.salvandoMensagemWhatsApp = true;
      this.mensagemAniversarioService.salvar(unidadeId, this.mensagemAniversarioWhatsApp).subscribe({
        next: modelo => {
          this.modelosWhatsApp[modelo.unidadeId] = modelo;
          this.editandoMensagemWhatsApp = false;
          this.salvandoMensagemWhatsApp = false;
          this.toastService.sucesso('Mensagem compartilhada da unidade salva com sucesso.');
          this.cdr.detectChanges();
        },
        error: (erro: HttpErrorResponse) => {
          this.salvandoMensagemWhatsApp = false;
          this.toastService.erro(mensagemDeErro(erro, 'Não foi possível salvar a mensagem da unidade.'));
          this.cdr.detectChanges();
        }
      });
    }

    restaurarMensagemAniversarioWhatsApp(): void {
      // Apenas altera o rascunho. Clique em Salvar para persistir por unidade.
      this.mensagemAniversarioWhatsApp = corpoMensagemAniversario(this.mensagemPadraoAniversario);
    }

    inserirVariavelMensagemWhatsApp(variavel: string): void {
      this.mensagemAniversarioWhatsApp += ` ${variavel}`;
    }

    enviarParabensWhatsApp(pessoa: AniversarianteMembro): void {
      if (!this.ehAniversarioHojeWhatsApp(pessoa)) {
        this.toastService.erro('O envio de parabéns fica disponível somente no dia do aniversário.');
        return;
      }
      const numero = this.telefoneContatoWhatsApp(pessoa);
      if (!numero) {
        this.toastService.erro('O legionário não possui telefone válido para WhatsApp.');
        return;
      }
      const mensagem = this.mensagemPersonalizadaWhatsApp(pessoa);
      window.open(`https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`, '_blank', 'noopener,noreferrer');
    }

  resumo: ResumoMembros = {
    total: 0,
    ativos: 0,
    inativos: 0,
    falecidos: 0,
    oficiaisAtivos: 0,
    auxiliares: 0
  };

  catalogos: CatalogosMembro = catalogosVazios();

  filtros = {
    busca: '',
    status: '',
    unidadeId: '',
    categoriaCodigo: ''
  };

  carregando = true;
  acessoNegado = false;
  platformOwner = false;
  somenteMeuCadastro = false;
  meuCadastro: MeuCadastroMembro | null = null;
  edicaoPropria: AtualizarMeuCadastroInput | null = null;
  salvandoMeuCadastro = false;
  carregandoMeuCadastro = false;

  mostrandoPendentes = false;
  carregandoPendentes = false;
  pendentes: MembroPendenteValidacao[] = [];
  categoriasPendentesSelecionadas: Record<string, string> = {};
  validandoPendenteId: string | null = null;
  erroPendentes = '';

  membroExcluindo: MembroListado | null = null;
  excluindoCadastro = false;
  membroEmEdicao: MembroEdicao | null = null;
  carregandoEdicao = false;
  salvandoEdicao = false;
  erroEdicao = '';
  private requisicaoEdicao?: Subscription;


  private requisicaoMembros?: Subscription;
  private requisicaoResumo?: Subscription;
  private requisicaoCatalogos?: Subscription;
  private requisicaoMeuCadastro?: Subscription;
  private requisicaoPendentes?: Subscription;

  itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Membros', routerLink: '/membros', icone: 'bi-people' }
  ];

  constructor(
    private membroService: MembroService,
    private mensagemAniversarioService: MensagemAniversarioService,
    private toastService: ToastService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    // A lista deve aparecer assim que seu endpoint responder.
    // Resumo e catálogos são independentes: não bloqueiam a tabela.
    this.carregarCatalogos();
  }

  ngOnDestroy(): void {
    this.requisicaoMembros?.unsubscribe();
    this.requisicaoResumo?.unsubscribe();
    this.requisicaoCatalogos?.unsubscribe();
    this.requisicaoMeuCadastro?.unsubscribe();
    this.requisicaoPendentes?.unsubscribe();
    this.requisicaoEdicao?.unsubscribe();
    this.requisicaoAniversariantes?.unsubscribe();
    this.requisicaoWhatsApp?.unsubscribe();
  }

  rotulo(status: string): string {
    return ROTULO_STATUS[status] ?? status;
  }

  /** As funções legionárias marcadas, para exibir na linha. */
  funcoes(membro: MembroListado): string[] {
    const lista: string[] = [];

    if (membro.pretoriano) { lista.push('Pretoriano'); }
    if (membro.adjutor) { lista.push('Adjutor'); }
    if (membro.mesc) { lista.push('MESC'); }
    if (membro.catequista) { lista.push('Catequista'); }
    if (membro.coroinha) { lista.push('Coroinha'); }

    return lista;
  }

  private processarErro(erro: HttpErrorResponse, mensagem: string): void {
    if (erro.status === 401 || erro.status === 403) {
      this.acessoNegado = true;
      this.membros = [];
      this.catalogos = catalogosVazios();
      this.platformOwner = false;
      this.somenteMeuCadastro = false;
      this.resumo = { total: 0, ativos: 0, inativos: 0, falecidos: 0, oficiaisAtivos: 0, auxiliares: 0 };
      this.carregando = false;
      this.cdr.detectChanges();
      return;
    }

    this.toastService.erro(mensagemDeErro(erro, mensagem));
    this.cdr.detectChanges();
  }

  /** Carrega os registros sem esperar o resumo e os catálogos. */
  carregar(): void {
    if (this.acessoNegado || this.somenteMeuCadastro) return;

    // Filtragem rápida: cancela a requisição anterior para não
    // sobrescrever resultados recentes com respostas antigas.
    this.requisicaoMembros?.unsubscribe();
    this.carregando = true;
    this.cdr.markForCheck();

    this.requisicaoMembros = this.membroService.listar({ ...this.filtros })
      .subscribe({
        next: (membros) => {
          if (!this.acessoNegado) this.membros = membros;
          this.carregando = false;
          this.cdr.detectChanges();
        },
        error: (erro: HttpErrorResponse) => {
          this.membros = [];
          this.carregando = false;
          this.processarErro(erro, 'Não foi possível carregar os membros.');
        }
      });
  }

  /** Contadores não devem atrasar a consulta da lista. */
  private carregarResumo(): void {
    this.requisicaoResumo = this.membroService.resumo().subscribe({
      next: (resumo) => {
        if (!this.acessoNegado) this.resumo = resumo;
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        this.processarErro(erro, 'Não foi possível carregar o resumo dos membros.');
      }
    });
  }

  /** Catálogos não devem atrasar a consulta da lista. */
  private carregarCatalogos(): void {
    this.requisicaoCatalogos = this.membroService.catalogos().subscribe({
      next: (catalogos) => {
        if (!this.acessoNegado) {
          this.catalogos = catalogos;
          const escopo = catalogos as CatalogosMembro & {
            platformOwner?: boolean;
            somenteMeuCadastro?: boolean;
          };
          this.platformOwner = escopo.platformOwner === true;
          this.somenteMeuCadastro = escopo.somenteMeuCadastro === true;
          if (!this.platformOwner && catalogos.unidades.length===0 &&
              (catalogos.unidadesFiltro?.length??0)>0) {
            this.abaAtual='ANIVERSARIANTES';
            this.unidadeAniversarioId=catalogos.unidadesFiltro![0].id;
            if (this.subabaAniversariantes === 'WHATSAPP') this.consultarWhatsApp();
          }
          if (!this.platformOwner && catalogos.unidades.length === 1) {
            this.filtros.unidadeId = catalogos.unidades[0].id;
          }
          if (this.somenteMeuCadastro) {
            this.carregando = false;
            this.carregarMeuCadastro();
          } else {
            this.carregar();
            this.carregarResumo();
            if (catalogos.unidades.length>0) this.carregarPendentes();
          }

          // Um único Praesidium autorizado: seleção automática do filtro.
          // A consulta sem filtro já é restrita no backend, portanto não
          // é necessário buscá-la novamente ao preencher esse campo.
        }
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        this.processarErro(erro, 'Não foi possível carregar as unidades autorizadas.');
      }
    });
  }

  /** Catálogo real do banco; o responsável escolhe uma categoria Ativo/Auxiliar. */
  get categoriasValidacao(): CatalogosMembro['categorias'] {
    return this.catalogos.categorias.filter(categoria => {
      const descricao = `${categoria.codigo} ${categoria.nome}`
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
      return /(^|[^A-Z])(ATIV[OA]S?|AUXILIAR(?:ES)?)(?=[^A-Z]|$)/.test(descricao);
    });
  }

  alternarPendentes(): void {
    if (this.acessoNegado || this.somenteMeuCadastro) return;
    this.mostrandoPendentes = !this.mostrandoPendentes;
    if (this.mostrandoPendentes) this.carregarPendentes();
  }

  carregarPendentes(): void {
    if (this.acessoNegado || this.somenteMeuCadastro) return;
    this.requisicaoPendentes?.unsubscribe();
    this.carregandoPendentes = true;
    this.erroPendentes = '';
    this.requisicaoPendentes = this.membroService.listarPendentes().subscribe({
      next: pendentes => {
        this.pendentes = Array.isArray(pendentes) ? pendentes : [];
        this.carregandoPendentes = false;
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        this.carregandoPendentes = false;
        this.erroPendentes = mensagemDeErro(erro, 'Não foi possível consultar membros pendentes.');
        this.cdr.detectChanges();
      }
    });
  }

  validarPendente(pendente: MembroPendenteValidacao): void {
    if (this.validandoPendenteId || this.carregandoPendentes || this.somenteMeuCadastro) return;
    const categoriaCodigo = this.categoriasPendentesSelecionadas[pendente.usuarioId] ?? '';
    const categoria = this.categoriasValidacao.find(c => c.codigo === categoriaCodigo);
    if (!categoria) {
      this.erroPendentes = 'Selecione uma categoria Ativo ou Auxiliar para validar o membro.';
      return;
    }
    const confirmado = window.confirm(
      `Confirmar ${pendente.nome} como ${categoria.nome} no Praesidium ${pendente.unidadeNome}?`
    );
    if (!confirmado) return;
    this.erroPendentes = '';
    this.validandoPendenteId = pendente.usuarioId;
    this.membroService.validarPendente(pendente.usuarioId, categoriaCodigo).subscribe({
      next: () => {
        this.validandoPendenteId = null;
        delete this.categoriasPendentesSelecionadas[pendente.usuarioId];
        this.toastService.sucesso(`Vínculo de ${pendente.nome} validado com sucesso.`);
        this.carregarPendentes();
        this.carregar();
        this.carregarResumo();
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        this.validandoPendenteId = null;
        this.erroPendentes = mensagemDeErro(erro, 'Não foi possível validar o membro.');
        this.cdr.detectChanges();
      }
    });
  }

  filtrar(): void {
    if (!this.somenteMeuCadastro) this.carregar();
  }

  limparFiltros(): void {
    this.filtros = {
      busca: '',
      status: '',
      unidadeId: '',
      categoriaCodigo: ''
    };

    if (!this.platformOwner && this.catalogos.unidades.length === 1) {
      this.filtros.unidadeId = this.catalogos.unidades[0].id;
    }

    this.carregar();
  }

  novoMembro(): void {
    if (this.acessoNegado || this.somenteMeuCadastro || this.catalogos.unidades.length === 0) return;
    this.router.navigate(['cadastro-membro']);
  }


  /** Só apresenta a ação para vínculo de Praesidium explicitamente autorizado. */
  podeExcluirMembro(membro: MembroListado): boolean {
    return !!membro.unidadeId && membro.unidadeTipo === 'PRAESIDIUM' &&
      !this.somenteMeuCadastro &&
      (this.platformOwner || this.catalogos.unidades.some(u => u.id === membro.unidadeId));
  }

  abrirExclusaoMembro(membro: MembroListado): void {
    if (!this.podeExcluirMembro(membro) || this.excluindoCadastro) return;
    this.membroExcluindo = membro;
    this.cdr.detectChanges();
  }

  cancelarExclusaoMembro(): void {
    if (this.excluindoCadastro) return;
    this.membroExcluindo = null;
    this.cdr.detectChanges();
  }

  confirmarExclusaoMembro(): void {
    const membro = this.membroExcluindo;
    if (!membro?.unidadeId || this.excluindoCadastro) return;
    this.excluindoCadastro = true;
    this.membroService.excluirCadastro(membro.id, membro.unidadeId)
      .pipe(finalize(() => { this.excluindoCadastro = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: () => {
          this.membroExcluindo = null;
          if (this.membroEmEdicao?.id === membro.id) this.cancelarEdicao();
          this.toastService.sucesso('Cadastro excluído logicamente. Pessoa e histórico preservados.');
          this.carregar();
          this.carregarResumo();
        },
        error: (erro: HttpErrorResponse) => {
          this.toastService.erro(mensagemDeErro(erro, 'Não foi possível excluir o cadastro.'));
        }
      });
  }

  editarMembro(membro: MembroListado): void {
    if (this.acessoNegado || this.somenteMeuCadastro || this.carregandoEdicao || this.salvandoEdicao) return;
    this.requisicaoEdicao?.unsubscribe();
    this.membroEmEdicao = null;
    this.erroEdicao = '';
    this.carregandoEdicao = true;
    this.requisicaoEdicao = this.membroService.obterParaEdicao(membro.id, membro.unidadeId).subscribe({
      next: cadastro => {
        this.membroEmEdicao = cadastro;
        if(cadastro.somenteDadosPessoais) this.toastService.sucesso('Cadastro de oficial sem vínculo Praesidium: edição restrita aos dados pessoais.');
        this.carregandoEdicao = false;
        this.cdr.detectChanges();
        document.getElementById('formulario-edicao-membro')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      error: (erro: HttpErrorResponse) => {
        this.carregandoEdicao = false;
        this.erroEdicao = mensagemDeErro(erro, 'Não foi possível carregar os dados completos do membro.');
        this.toastService.erro(this.erroEdicao);
        this.cdr.detectChanges();
      }
    });
  }

  cancelarEdicao(): void {
    if (this.salvandoEdicao) return;
    this.requisicaoEdicao?.unsubscribe();
    this.membroEmEdicao = null;
    this.carregandoEdicao = false;
    this.erroEdicao = '';
    this.cdr.detectChanges();
  }

  salvarEdicao(): void {
    const cadastro = this.membroEmEdicao;
    if (!cadastro || this.salvandoEdicao || !cadastro.nome.trim() ||
       (!cadastro.somenteDadosPessoais && (!cadastro.categoriaCodigo || !cadastro.unidadeId))) return;
    this.salvandoEdicao = true;
    this.erroEdicao = '';
    this.membroService.atualizarMembro(cadastro.id, cadastro).subscribe({
      next: () => {
        this.salvandoEdicao = false;
        this.membroEmEdicao = null;
        this.toastService.sucesso('Cadastro do membro atualizado com sucesso.');
        this.carregar();
        this.carregarResumo();
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        this.salvandoEdicao = false;
        this.erroEdicao = mensagemDeErro(erro, 'Não foi possível atualizar o membro.');
        this.toastService.erro(this.erroEdicao);
        this.cdr.detectChanges();
      }
    });
  }

  /** O perfil MEMBRO consulta e altera somente o cadastro vinculado à sua própria pessoa. */
  carregarMeuCadastro(): void {
    this.requisicaoMeuCadastro?.unsubscribe();
    this.carregandoMeuCadastro = true;
    this.requisicaoMeuCadastro = this.membroService.meuCadastro().subscribe({
      next: (cadastro) => {
        this.meuCadastro = cadastro;
        this.edicaoPropria = this.paraEdicao(cadastro);
        this.carregandoMeuCadastro = false;
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        this.carregandoMeuCadastro = false;
        // Um usuário pode ter acesso MEMBRO ativo e ainda não ter cadastro na tabela membro.
        if (erro.status === 404) {
          this.meuCadastro = null;
          this.edicaoPropria = null;
          this.toastService.erro('Não foi possível localizar seu cadastro pessoal.');
          this.cdr.detectChanges();
          return;
        }
        this.processarErro(erro, 'Não foi possível consultar o seu cadastro.');
      }
    });
  }

  private paraEdicao(cadastro: MeuCadastroMembro): AtualizarMeuCadastroInput {
    return {
      nome: cadastro.nome,
      nomePreferido: cadastro.nomePreferido,
      rg: cadastro.rg,
      dataNascimento: cadastro.dataNascimento,
      email: cadastro.email,
      celular: cadastro.celular,
      telefone: cadastro.telefone,
      formacaoEscolar: cadastro.formacaoEscolar,
      aposentado: cadastro.aposentado
    };
  }

  salvarMeuCadastro(): void {
    const dados = this.edicaoPropria;
    if (!dados || this.salvandoMeuCadastro || !dados.nome.trim()) return;
    this.salvandoMeuCadastro = true;
    this.membroService.atualizarMeuCadastro({ ...dados }).subscribe({
      next: (atualizado) => {
        this.meuCadastro = atualizado;
        this.edicaoPropria = this.paraEdicao(atualizado);
        this.salvandoMeuCadastro = false;
        this.toastService.sucesso('Seus dados foram atualizados com sucesso.');
        this.cdr.detectChanges();
      },
      error: (erro: HttpErrorResponse) => {
        this.salvandoMeuCadastro = false;
        this.processarErro(erro, 'Não foi possível atualizar os seus dados.');
      }
    });
  }
}
