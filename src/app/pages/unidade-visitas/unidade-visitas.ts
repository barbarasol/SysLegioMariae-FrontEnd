import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { forkJoin } from 'rxjs';
import {
  CadastroUnidadeService, TipoUnidadeOpcao, UnidadeEstrutura
} from '../../services/cadastro-unidade.service';
import { UnidadeVisitasService } from '../../services/unidade-visitas.service';
import {
  FormVisita, RegistroVisita, UnidadeFiliadaVisitas, visitaVazia
} from '../../models/unidade-visitas.model';
import { Breadcrumb, ItemBreadcrumb } from '../../components/breadcrumb/breadcrumb';

@Component({
  selector: 'app-unidade-visitas',
  imports: [FormsModule, Breadcrumb],
  templateUrl: './unidade-visitas.html',
  styleUrl: './unidade-visitas.scss'
})
export class UnidadeVisitas implements OnInit {
  readonly anos = Array.from({ length: 12 }, (_, i) => new Date().getFullYear() + 2 - i);
  readonly meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  tipos: TipoUnidadeOpcao[] = [];
  unidades: UnidadeEstrutura[] = [];
  unidadesDoTipo: UnidadeEstrutura[] = [];
  /** Controle exclusivo da impressão: não altera os dados exibidos na tela. */
  exibirOficiaisImpressao: 'SIM' | 'NAO' = 'NAO';
  tipoSelecionado = '';
  /** Unidade SUPERIOR: define quais filiadas serão mostradas e a autorização. */
  unidadeId = '';
  ano = new Date().getFullYear();
  mes = ''; // Opcional: vazio apresenta o histórico anual completo.
  ordemReuniao: 'UTEIS' | 'FIM_SEMANA' | 'SEMANAL' = 'UTEIS';

  /** Filiadas diretas retornadas pelo Backend, com as visitas do ano. */
  filiadas: UnidadeFiliadaVisitas[] = [];
  /** Unidade FILIADA: destino da visita em cadastro ou edição. */
  filiadaId = '';
  form: FormVisita = visitaVazia();
  formAberto = false;
  editandoId: string | null = null;
  podeEditar = false;
  carregandoUnidades = true;
  carregando = false;
  salvando = false;
  erro = '';
  sucesso = '';

  itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Conselhos-Praesidia', routerLink: '/afiliacao', icone: 'bi-diagram-3' },
    { label: 'Visitas', routerLink: '/unidade-visitas', icone: 'bi-calendar-check' }
  ];

  constructor(
    private readonly cadastro: CadastroUnidadeService,
    private readonly service: UnidadeVisitasService,
    private readonly rota: ActivatedRoute,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    forkJoin({
      tipos: this.cadastro.listarTipos(),
      unidades: this.cadastro.listarEstrutura()
    }).subscribe({
      next: ({ tipos, unidades }) => {
        this.tipos = [...tipos].sort((a, b) =>
          (a.ordemHierarquica ?? 999) - (b.ordemHierarquica ?? 999)
        );
        // Seletor: UF, tipo hierárquico e nome, para facilitar localizar o Conselho superior.
        this.unidades = [...unidades].sort((a, b) =>
          this.compararTexto(a.ufSigla, b.ufSigla) ||
          this.ordemTipo(a.tipo) - this.ordemTipo(b.tipo) ||
          this.compararTexto(a.tipoNome || a.tipo, b.tipoNome || b.tipo) ||
          this.compararTexto(a.nome, b.nome) ||
          this.compararTexto(a.id, b.id)
        );
        const unidadeId = this.rota.snapshot.queryParamMap.get('unidadeId');
        const unidade = this.unidades.find(u => u.id === unidadeId);
        if (unidade) {
          this.tipoSelecionado = unidade.tipo;
          this.unidadeId = unidade.id;
        }
        this.atualizarUnidades();
        this.carregandoUnidades = false;
        if (this.unidadeId) this.carregar();
        this.cdr.detectChanges();
      },
      error: (e: HttpErrorResponse) => {
        this.erro = this.mensagem(e, 'Não foi possível carregar as unidades.');
        this.carregandoUnidades = false;
        this.cdr.detectChanges();
      }
    });
  }

  /** Comparação alfabética estável, ignorando diferenças de acentuação e caixa. */
  private readonly comparador = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

  private compararTexto(a: string | null | undefined, b: string | null | undefined): number {
    return this.comparador.compare((a ?? '').trim(), (b ?? '').trim());
  }

  private ordemTipo(tipoCodigo: string): number {
    return this.tipos.find(item => item.codigo === tipoCodigo)?.ordemHierarquica ?? 999;
  }

  /** Dia da reunião: domingo (0) até sábado (6); não informado por último. */
  private ordemDiaReuniao(nome: string | null): number {
    const texto = (nome ?? '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').trim().toLocaleUpperCase('pt-BR');
    if (texto.includes('DOMINGO')) return 0;
    if (texto.includes('SEGUNDA')) return 1;
    if (texto.includes('TERCA')) return 2;
    if (texto.includes('QUARTA')) return 3;
    if (texto.includes('QUINTA')) return 4;
    if (texto.includes('SEXTA')) return 5;
    if (texto.includes('SABADO')) return 6;
    return 7;
  }

  /** Agrupa dias úteis ou fins de semana antes da ordem por ocorrência mensal. */
  private grupoDiaReuniao(nome: string | null): number {
    const dia = this.ordemDiaReuniao(nome);
    if (dia === 7) return 2; // Dia não informado sempre ao final.
    const fimDeSemana = dia === 0 || dia === 6;
    if (this.ordemReuniao === 'FIM_SEMANA') return fimDeSemana ? 0 : 1;
    return fimDeSemana ? 1 : 0;
  }

  /** A ordem cronológica dentro dos grupos vai de segunda a domingo. */
  private chaveDiaReuniao(nome: string | null): number {
    const dia = this.ordemDiaReuniao(nome);
    return dia === 0 ? 7 : dia;
  }

  /**
   * Ocorrência mensal: 1º, 2º, 3º, 4º e 5º; penúltimo e último ficam
   * depois das ocorrências numeradas. "Sábado" sem qualificador vem ao final.
   * Aceita 1º, 1ª, 1°, 1o, primeira/primeiro e variações sem acento.
   */
  private ordemOcorrenciaReuniao(nome: string | null): number {
    const texto = (nome ?? '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim().toLocaleUpperCase('pt-BR');
    if (!texto) return 9;
    if (/\bPENULTIM[OA]\b/.test(texto)) return 6;
    if (/\bULTIM[OA]\b/.test(texto)) return 7;
    const numero = texto.match(/(?:^|\s)([1-5])\s*(?:[ºª°OoAa.]|(?=\s|$))/);
    if (numero) return Number(numero[1]);
    const ordinais: Array<[RegExp, number]> = [
      [/\bPRIMEIR[OA]\b/, 1], [/\bSEGUND[OA]\b/, 2],
      [/\bTERCEIR[OA]\b/, 3], [/\bQUART[OA]\b/, 4],
      [/\bQUINT[OA]\b/, 5]
    ];
    for (const [padrao, ordem] of ordinais) {
      if (padrao.test(texto)) return ordem;
    }
    return 8;
  }

  aoTrocarOrdenacao(): void {
    this.ordenarFiliadas();
    this.cdr.detectChanges();
  }

  private ordenarFiliadas(): void {
    this.filiadas = [...this.filiadas].sort((a, b) =>
      this.compararTexto(a.ufSigla, b.ufSigla) ||
      this.ordemTipo(a.tipo) - this.ordemTipo(b.tipo) ||
      this.compararTexto(a.tipoNome || a.tipo, b.tipoNome || b.tipo) ||
      (this.ordemReuniao === 'SEMANAL' ? 0 :
        this.grupoDiaReuniao(a.diaReuniaoNome) - this.grupoDiaReuniao(b.diaReuniaoNome)) ||
      (this.ordemReuniao === 'SEMANAL' ?
        this.ordemDiaReuniao(a.diaReuniaoNome) - this.ordemDiaReuniao(b.diaReuniaoNome) :
        this.chaveDiaReuniao(a.diaReuniaoNome) - this.chaveDiaReuniao(b.diaReuniaoNome)) ||
      // Primeiro agrupa todos os 1º sábados, depois 2º, 3º, 4º,
      // 5º e último sábado; faz o mesmo para os demais dias.
      this.ordemOcorrenciaReuniao(a.diaReuniaoNome) -
        this.ordemOcorrenciaReuniao(b.diaReuniaoNome) ||
      this.compararHorario(a.horarioInicioReuniao, b.horarioInicioReuniao) ||
      this.compararTexto(a.nome, b.nome) ||
      this.compararTexto(a.id, b.id)
    );
  }

  private compararHorario(a: string | null, b: string | null): number {
    const h1 = (a ?? '').trim().slice(0, 5);
    const h2 = (b ?? '').trim().slice(0, 5);
    if (!h1 && !h2) return 0;
    if (!h1) return 1;
    if (!h2) return -1;
    return h1.localeCompare(h2);
  }

  formatarHorarioReuniao(valor: string | null): string {
    const hora = (valor ?? '').trim().slice(0, 5);
    return /^\d{2}:\d{2}$/.test(hora) ? hora : 'Horário não informado';
  }

  /** Ex.: Praesidium MÃE DA DIVINA MISERICÓRDIA. */
  formatarTipoUnidade(valor: string): string {
    return String(valor ?? '').trim().toLocaleLowerCase('pt-BR')
      .replace(/(^|[\s/-])[^\s/-]/g, parte => parte.toLocaleUpperCase('pt-BR'));
  }

  nomeCompleto(filiada: UnidadeFiliadaVisitas): string {
    return `${this.formatarTipoUnidade(filiada.tipoNome || filiada.tipo)} ${filiada.nome.trim()}`;
  }

  formatarCidade(filiada: UnidadeFiliadaVisitas): string {
    const cidadeComposta = (filiada.cidadeNome ?? '').trim();
    if (cidadeComposta) return cidadeComposta;
    const municipio = (filiada.municipioNome ?? '').trim();
    const subdivisao = (filiada.subdivisaoLocalNome ?? '').trim();
    if (municipio && subdivisao) return `${municipio} — ${subdivisao}`;
    return municipio || subdivisao || '—';
  }

  formatarOficiais(filiada: UnidadeFiliadaVisitas): string {
    const presidente = (filiada.presidenteNome ?? '').trim();
    const vice = (filiada.vicePresidenteNome ?? '').trim();
    if (presidente && vice) return `${presidente} · ${vice}`;
    if (presidente) return presidente;
    if (vice) return vice;
    return 'Não informados';
  }

  get unidadeSuperior(): UnidadeEstrutura | undefined {
    return this.unidades.find(unidade => unidade.id === this.unidadeId);
  }

  get totalVisitas(): number {
    return this.filiadas.reduce((soma, filiada) => soma + filiada.visitas.length, 0);
  }

  get totalFiliadasVisitadas(): number {
    return this.filiadas.filter(filiada => filiada.visitas.length > 0).length;
  }

  atualizarUnidades(): void {
    this.unidadesDoTipo = this.tipoSelecionado
      ? this.unidades.filter(u => u.tipo === this.tipoSelecionado)
      : [...this.unidades];
  }

  aoTrocarTipo(): void {
    this.unidadeId = '';
    this.atualizarUnidades();
    this.limparConsulta();
  }

  aoTrocarUnidade(): void {
    this.limparConsulta();
    if (this.unidadeId) this.carregar();
  }

  aoTrocarPeriodo(): void {
    this.limparConsulta();
    if (this.unidadeId) this.carregar();
  }

  private limparConsulta(): void {
    this.filiadas = [];
    this.podeEditar = false;
    this.formAberto = false;
    this.editandoId = null;
    this.filiadaId = '';
    this.form = visitaVazia();
    this.erro = '';
    this.sucesso = '';
  }

  carregar(): void {
    if (!this.unidadeId) return;
    const unidadeSuperiorId = this.unidadeId;
    const ano = Number(this.ano);
    const mes = this.mes;
    this.carregando = true;
    this.erro = '';
    this.service.listarFiliadas(unidadeSuperiorId, ano, mes ? Number(mes) : null).subscribe({
      next: resultado => {
        if (unidadeSuperiorId !== this.unidadeId || ano !== Number(this.ano) || mes !== this.mes) return;
        // Mantém as filiadas diretas e ordena conforme a preferência da consulta.
        this.filiadas = [...resultado.unidades];
        this.ordenarFiliadas();
        this.podeEditar = resultado.permissoes.editar;
        this.carregando = false;
        this.cdr.detectChanges();
      },
      error: (e: HttpErrorResponse) => {
        if (unidadeSuperiorId !== this.unidadeId || ano !== Number(this.ano) || mes !== this.mes) return;
        this.erro = this.mensagem(e, 'Não foi possível consultar as visitas das unidades filiadas.');
        this.carregando = false;
        this.cdr.detectChanges();
      }
    });
  }

  /** Abre novo cadastro. A unidade deve ser escolhida entre as filiadas retornadas. */
  novo(idFiliada = ''): void {
    if (!this.podeEditar || this.salvando) return;
    this.editandoId = null;
    this.filiadaId = this.filiadas.some(filiada => filiada.id === idFiliada) ? idFiliada : '';
    this.form = visitaVazia();
    this.formAberto = true;
    this.erro = '';
    this.sucesso = '';
    this.rolarAteFormulario();
  }

  editar(visita: RegistroVisita, filiada: UnidadeFiliadaVisitas): void {
    if (!this.podeEditar || this.salvando || !this.filiadas.some(item => item.id === filiada.id)) return;
    this.editandoId = visita.id;
    this.filiadaId = filiada.id;
    this.form = {
      data_visita: visita.data_visita.slice(0, 10),
      visitantes: visita.visitantes,
      observacoes: visita.observacoes ?? ''
    };
    this.formAberto = true;
    this.erro = '';
    this.sucesso = '';
    this.rolarAteFormulario();
  }

  cancelar(): void {
    if (this.salvando) return;
    this.formAberto = false;
    this.editandoId = null;
    this.filiadaId = '';
    this.form = visitaVazia();
    this.erro = '';
  }

  salvar(): void {
    if (!this.unidadeId || !this.podeEditar || this.salvando || this.carregando || !this.formAberto) return;
    if (!this.filiadaId || !this.filiadas.some(filiada => filiada.id === this.filiadaId)) {
      this.erro = 'Selecione a unidade filiada que recebeu a visita.';
      return;
    }
    const [ano, mes] = (this.form.data_visita ?? '').split('-').map(Number);
    if (ano !== Number(this.ano)) {
      this.erro = `A data precisa pertencer ao ano filtrado (${this.ano}).`;
      return;
    }
    if (this.mes && mes !== Number(this.mes)) {
      this.erro = 'A data deve estar no mês selecionado ou retire o filtro de mês.';
      return;
    }
    if (!this.form.visitantes.trim() || this.form.visitantes.trim().length > 200) {
      this.erro = 'Informe os visitantes (até 200 caracteres).';
      return;
    }

    this.salvando = true;
    this.erro = '';
    this.sucesso = '';
    const id = this.editandoId;
    const requisicao = id
      ? this.service.atualizarFiliada(this.unidadeId, this.filiadaId, id, this.form)
      : this.service.criarFiliada(this.unidadeId, this.filiadaId, this.form);
    requisicao.subscribe({
      next: () => {
        this.salvando = false;
        this.cancelar();
        this.sucesso = id ? 'Visita atualizada com sucesso.' : 'Visita registrada com sucesso.';
        this.carregar();
      },
      error: (e: HttpErrorResponse) => {
        this.salvando = false;
        this.erro = this.mensagem(e, 'Erro ao salvar a visita.');
        this.cdr.detectChanges();
      }
    });
  }

  excluir(visita: RegistroVisita, filiada: UnidadeFiliadaVisitas): void {
    if (!this.podeEditar || this.salvando || !this.unidadeId) return;
    if (!window.confirm(
      `Excluir a visita realizada em ${this.formatarData(visita.data_visita)} a ${filiada.nome}? Essa ação será registrada em auditoria.`
    )) return;
    this.salvando = true;
    this.erro = '';
    this.sucesso = '';
    this.service.excluirFiliada(this.unidadeId, filiada.id, visita.id).subscribe({
      next: () => {
        this.salvando = false;
        this.cancelar();
        this.sucesso = 'Visita excluída com sucesso.';
        this.carregar();
      },
      error: (e: HttpErrorResponse) => {
        this.salvando = false;
        this.erro = this.mensagem(e, 'Erro ao excluir a visita.');
        this.cdr.detectChanges();
      }
    });
  }

  formatarData(data: string): string {
    const valor = String(data ?? '').slice(0, 10);
    const partes = valor.split('-');
    return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : valor;
  }

  formatarDistancia(valor: string | null): string {
    if (valor === null || valor === undefined || String(valor).trim() === '') return '';
    const numero = Number(String(valor).replace(',', '.'));
    return Number.isFinite(numero)
      ? `${numero.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`
      : '';
  }

  /** Tempo de viagem em HH:MM h; sem informação, mantém a célula vazia. */
  formatarTempo(valor: string | null): string {
    const texto = String(valor ?? '').trim();
    if (!texto) return '';
    // O PostgreSQL pode retornar TIME/INTERVAL como HH:MM, HH:MM:SS ou HH:MM:SS.ffffff.
    const partes = texto.match(/^(\d+):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:\s*h)?$/i);
    if (!partes) return texto.endsWith(' h') ? texto : `${texto} h`;
    return `${partes[1].padStart(2, '0')}:${partes[2]} h`;
  }

  /** Exibe a mensagem de erro da API, preservando a mensagem padrão como fallback. */
  private mensagem(erro: HttpErrorResponse, padrao: string): string {
    const resposta: unknown = erro.error;
    if (typeof resposta === 'string' && resposta.trim()) return resposta.trim();
    if (resposta && typeof resposta === 'object') {
      const dados = resposta as Record<string, unknown>;
      for (const chave of ['message', 'mensagem', 'error']) {
        const valor = dados[chave];
        if (typeof valor === 'string' && valor.trim()) return valor.trim();
      }
    }
    return erro.status === 0
      ? 'Não foi possível conectar ao servidor. Verifique a conexão e tente novamente.'
      : padrao;
  }

  /** Localiza o formulário de visita após sua abertura, sem afetar a consulta. */
  private rolarAteFormulario(): void {
    this.cdr.detectChanges();
    document.getElementById('formulario-visita')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  /**
   * Relatório da consulta atual em A4 paisagem, com visual mais próximo da
   * escala de visitas: numeração, cidade consolidada (município + RA),
   * paróquia/endereço, oficiais e histórico de visitas.
   */
  imprimir(): void {
    if (!this.unidadeId || this.carregando || this.carregandoUnidades || this.salvando || !this.filiadas.length) return;
    const popup = window.open('', '_blank');
    if (!popup) {
      this.erro = 'O navegador bloqueou a janela de impressão. Permita pop-ups para o SysLegioMariae.';
      return;
    }

    const escapar = (valor: unknown): string => String(valor ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const unidade = this.unidadeSuperior;
    const nomeSuperior = unidade
      ? `${this.formatarTipoUnidade(unidade.tipoNome || unidade.tipo)} ${unidade.nome}`
      : 'Unidade superior não informada';
    const periodo = this.mes ? `${this.meses[Number(this.mes) - 1]} de ${this.ano}` : `Ano de ${this.ano}`;
    const agora = new Date();
    const emissao = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).format(agora);

    // Na impressão, separa visualmente os blocos quando muda a UF.
    // A linha separadora não interfere na numeração das unidades.
    const linhas = this.filiadas.map((filiada, indice) => {
      const ufAnterior = indice > 0 ? (this.filiadas[indice - 1].ufSigla ?? '').trim() : '';
      const ufAtual = (filiada.ufSigla ?? '').trim();
      const separadorUf = indice > 0 && ufAtual !== ufAnterior
        ? `<tr class="separador-uf"><td colspan="${this.exibirOficiaisImpressao === 'SIM' ? 13 : 11}">&nbsp;</td></tr>`
        : '';
      const visitas = filiada.visitas.length
        ? filiada.visitas.map(visita => `<div class="visita"><b>${escapar(this.formatarData(visita.data_visita))}</b> ${escapar(visita.visitantes)}${visita.observacoes ? `<div class="observacao">${escapar(visita.observacoes)}</div>` : ''}</div>`).join('')
        : '<span class="nao-visitado">Não visitado</span>';
      return `${separadorUf}<tr class="linha-unidade${indice % 2 === 1 ? ' faixa-alternada' : ''}">
        <td class="center">${indice + 1}</td>
        <td class="nome">${escapar(this.nomeCompleto(filiada))}</td>
        <td class="center">${escapar(filiada.ufSigla || '—')}</td>
        <td class="center">${escapar(this.formatarDistancia(filiada.distanciaConselho))}</td>
        <td class="center">${escapar(this.formatarTempo(filiada.horasDistanciaConselho))}</td>
        <td>${escapar(this.formatarCidade(filiada))}</td>
        <td>${escapar(filiada.igrejaNome || '—')}</td>
        <td>${escapar(filiada.igrejaEndereco || 'Não informado')}</td>
        <td>${escapar(filiada.diaReuniaoNome || '—')}</td>
        <td class="center">${escapar(this.formatarHorarioReuniao(filiada.horarioInicioReuniao))}</td>
        ${this.exibirOficiaisImpressao === 'SIM' ? `
        <td>${escapar(filiada.presidenteNome || '—')}${filiada.presidenteTelefone?.trim() ? `<div class="telefone-oficial">${escapar(filiada.presidenteTelefone)}</div>` : ''}</td>
        <td>${escapar(filiada.vicePresidenteNome || '—')}${filiada.vicePresidenteTelefone?.trim() ? `<div class="telefone-oficial">${escapar(filiada.vicePresidenteTelefone)}</div>` : ''}</td>` : ''}
        <td>${visitas}</td>
      </tr>`;
    }).join('');

    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Escala de visitas — ${escapar(this.ano)}</title>
      <style>
        @page { size: A3 landscape; margin: 10mm 8mm 15mm; }
        * { box-sizing: border-box; }
        body { margin: 0; font: 9px Arial,Helvetica,sans-serif; color: #1e2730; }
        header { position: relative; min-height: 18mm; text-align: center; border-bottom: 2px solid #81242d; padding: 0 20mm 3mm; }
        header img { position: absolute; top: 0; left: 0; max-height: 17mm; max-width: 14mm; }
        h1 { color: #802329; font-size: 15px; margin: 0 0 3px; }
        h2 { font-size: 12px; margin: 0 0 3px; }
        .contexto { display: flex; gap: 18px; margin: 7px 0 5px; }
        .contexto b { color: #802329; }
        .resumo { font-weight: 700; margin: 0 0 8px; }
        table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 7.5px; }
        thead { display: table-header-group; }
        tr { break-inside: avoid; page-break-inside: avoid; }
        th, td { padding: 3px 3px; border: 1px solid #8c98a2; overflow-wrap: anywhere; vertical-align: top; }
        th { background: #e7ecf0; color: #293440; font-size: 7.2px; text-transform: uppercase; }
        /* A faixa alternada considera apenas unidades; o separador não altera o zebrado. */
        tbody tr.linha-unidade.faixa-alternada { background: #f7f9fb; }
        tbody tr.separador-uf, tbody tr.separador-uf td {
          background: #dfe3e8 !important;
          height: 10px;
          padding: 0 !important;
          line-height: 10px;
          border-left: 1px solid #8c98a2;
          border-right: 1px solid #8c98a2;
        }
        ${this.exibirOficiaisImpressao === 'SIM' ? `
        th:nth-child(1) { width: 2.5%; } th:nth-child(2) { width: 15%; }
        th:nth-child(3) { width: 2.8%; } th:nth-child(4) { width: 4.5%; }
        th:nth-child(5) { width: 5%; } th:nth-child(6) { width: 10.5%; }
        th:nth-child(7) { width: 11%; } th:nth-child(8) { width: 14.5%; }
        th:nth-child(9) { width: 8%; } th:nth-child(10) { width: 4.5%; }
        th:nth-child(11) { width: 7%; } th:nth-child(12) { width: 7%; }
        th:nth-child(13) { width: 7.7%; }` : `
        th:nth-child(1) { width: 3%; } th:nth-child(2) { width: 19%; }
        th:nth-child(3) { width: 3%; } th:nth-child(4) { width: 6%; }
        th:nth-child(5) { width: 6%; } th:nth-child(6) { width: 13%; }
        th:nth-child(7) { width: 13%; } th:nth-child(8) { width: 18%; }
        th:nth-child(9) { width: 8%; } th:nth-child(10) { width: 5%; }
        th:nth-child(11) { width: 6%; }`}
        .telefone-oficial { margin-top: 2px; font-size: 7px; color: #45515c; }
        .center { text-align: center; white-space: nowrap; }
        .nome { color: #802329; font-weight: 700; }
        .visita + .visita { margin-top: 3px; padding-top: 3px; border-top: 1px dotted #aab4be; }
        .observacao { font-size: 7px; color: #48525a; }
        .nao-visitado { color: #902c2c; font-weight: 700; }
        footer { position: fixed; bottom: -11mm; left: 0; right: 0; border-top: 1px solid #bbc2ca;
          text-align: right; padding-top: 3px; color: #46505a; font-size: 8px; }
        @media screen { body { padding: 12px; } footer { position: static; margin-top: 12px; } }
        html, body, th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      </style></head><body>
      <header><img src="${escapar(window.location.origin)}/relatorios/Vexillum_Legionis.jpg" alt="Vexillum Legio Mariae">
        <h1>LEGIÃO DE MARIA</h1><h2>ESCALA DE VISITAS ÀS UNIDADES — ${escapar(this.ano)}</h2>
        <div>Unidades filiadas e histórico de visitas — SysLegioMariae</div>
      </header>
      <div class="contexto"><span><b>Unidade superior:</b> ${escapar(nomeSuperior)}</span>
        <span><b>Período:</b> ${escapar(periodo)}</span></div>
      <div class="resumo">${this.filiadas.length} unidades filiadas · ${this.totalFiliadasVisitadas} visitadas · ${this.totalVisitas} visitas registradas</div>
      <table><thead><tr>
        <th>Nº</th><th>Conselho / Praesidium</th><th>UF</th><th>Km</th><th>Tempo viagem</th>
        <th>Cidade (município + RA)</th><th>Paróquia / Sede</th><th>Endereço</th>
        <th>Dia da reunião</th><th>Hora</th>${this.exibirOficiaisImpressao === 'SIM' ? '<th>Presidente / telefone</th><th>Vice-presidente / telefone</th>' : ''}<th>Visitante / Data</th>
      </tr></thead><tbody>${linhas}</tbody></table>
      <footer>Emitido em ${escapar(emissao)} — SysLegioMariae</footer>
      <script>window.onload = () => { window.focus(); window.print(); };</script>
      </body></html>`;
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
  }

}
