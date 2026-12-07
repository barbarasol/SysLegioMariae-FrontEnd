import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit
} from '@angular/core';
import { finalize } from 'rxjs';
import {
  PresencaRegistrada,
  TokenReuniao
} from '../../../models/frequencia.model';
import {
  FrequenciaService, UnidadeRecepcao, FrequenciaMembroHistorico,
  ChamadaHistorica, LancamentoFrequenciaHistorica
} from '../../../services/frequencia.service';
import { ToastService } from '../../../services/toast.service';
import { mensagemDeErro } from '../../../services/usuario.service';
import { QRCodeComponent } from 'angularx-qrcode';
import {
  Breadcrumb,
  ItemBreadcrumb
} from '../../../components/breadcrumb/breadcrumb';
import { DatePipe } from '@angular/common';

interface FrequenciaMembroEdicao extends FrequenciaMembroHistorico {
  chamadaEdicao: ChamadaHistorica | '';
  observacaoEdicao: string;
}

@Component({
  selector: 'app-frequencia-recepcao',
  imports: [DatePipe, QRCodeComponent, Breadcrumb],
  templateUrl: './frequencia-recepcao.html',
  styleUrl: './frequencia-recepcao.scss'
})
export class FrequenciaRecepcao implements OnInit, OnDestroy {

  /** Unidade selecionada para geracao e acompanhamento do QR. */
  unidadeId: string | null = null;
  unidadeNome = '';
  unidadeTipo = '';

  /** Lista retornada pelo Backend com autorizacao validada no banco. */
  unidades: UnidadeRecepcao[] = [];
  platformOwner = false;
  carregandoUnidades = false;
  erroUnidades = '';
  buscaUnidade = '';
  seletorAberto = false;

  /**
   * Data da reuniao escolhida explicitamente apos selecionar a unidade.
   * Nao atribuir hoje automaticamente: o operador deve conferir a data.
   */
  dataReuniao = '';

  /** Presencas manuais: so aparecem quando a reuniao e anterior a hoje. */
  historicoMembros: FrequenciaMembroEdicao[] = [];
  consultandoHistorico = false;
  salvandoHistorico = false;
  erroHistorico = '';
  private versaoHistorico = 0;

  /** Dia corrente em Brasilia, independente do fuso configurado no navegador. */
  get dataHoje(): string {
    const partes = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).formatToParts(new Date());
    const campo = (tipo: string): string => partes.find(p => p.type === tipo)?.value ?? '';
    return `${campo('year')}-${campo('month')}-${campo('day')}`;
  }

  /** Datas civis validas, nunca futuras; evita 31/02 e datas inventadas. */
  get dataReuniaoSelecionavel(): boolean {
    if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(this.dataReuniao)) return false;
    const data = new Date(`${this.dataReuniao}T12:00:00Z`);
    return !Number.isNaN(data.getTime()) &&
      data.toISOString().slice(0, 10) === this.dataReuniao &&
      this.dataReuniao <= this.dataHoje;
  }

  get dataReuniaoEhPassada(): boolean {
    return this.dataReuniaoSelecionavel && this.dataReuniao < this.dataHoje;
  }

  /** O QR continua reservado ao proprio dia da reuniao. */
  get dataReuniaoValida(): boolean {
    return this.dataReuniaoSelecionavel && this.dataReuniao === this.dataHoje;
  }

  get mensagemDataReuniao(): string {
    if (!this.dataReuniao) return 'Informe a data da reuniao para continuar.';
    if (!this.dataReuniaoSelecionavel) {
      return 'Selecione uma data valida, igual ou anterior a hoje.';
    }
    if (this.dataReuniaoEhPassada) {
      return 'Reuniao anterior: a frequencia sera lancada manualmente, sem QR Code.';
    }
    return 'Reuniao de hoje: voce pode gerar o QR Code da chamada.';
  }

  get historicoAlterados(): FrequenciaMembroEdicao[] {
    return this.historicoMembros.filter(m =>
      m.chamadaEdicao !== (m.chamada ?? '') ||
      m.observacaoEdicao.trim() !== (m.observacao ?? '').trim()
    );
  }

  get totalHistoricoMarcados(): number {
    return this.historicoMembros.filter(m => !!m.chamadaEdicao).length;
  }

  atualizarChamadaHistorica(membro: FrequenciaMembroEdicao, chamada: string): void {
    if (this.salvandoHistorico) return;
    if (chamada === '' || ['C', 'J', 'V', 'F'].includes(chamada)) {
      membro.chamadaEdicao = chamada as ChamadaHistorica | '';
    }
  }

  atualizarObservacaoHistorica(membro: FrequenciaMembroEdicao, texto: string): void {
    if (this.salvandoHistorico) return;
    membro.observacaoEdicao = texto.slice(0, 500);
  }

  /** Descarta respostas anteriores ao trocar unidade ou data. */
  private limparHistorico(): void {
    this.versaoHistorico += 1;
    this.historicoMembros = [];
    this.erroHistorico = '';
    this.consultandoHistorico = false;
  }

  consultarHistorico(): void {
    if (!this.unidadeId || !this.dataReuniaoEhPassada) return;
    const unidade = this.unidadeId;
    const data = this.dataReuniao;
    const versao = ++this.versaoHistorico;
    this.consultandoHistorico = true;
    this.erroHistorico = '';
    this.frequenciaService.consultarHistorico(unidade, data)
      .pipe(finalize(() => {
        if (this.versaoHistorico === versao) {
          this.consultandoHistorico = false;
          this.cdr.detectChanges();
        }
      }))
      .subscribe({
        next: resultado => {
          if (versao !== this.versaoHistorico ||
              this.unidadeId !== unidade || this.dataReuniao !== data) return;
          this.historicoMembros = resultado.membros.map(membro => ({
            ...membro,
            chamadaEdicao: membro.chamada ?? '',
            observacaoEdicao: membro.observacao ?? ''
          }));
          this.cdr.detectChanges();
        },
        error: (error: HttpErrorResponse) => {
          if (versao !== this.versaoHistorico) return;
          this.erroHistorico = mensagemDeErro(
            error, 'Nao foi possivel carregar a frequencia anterior.'
          );
          this.cdr.detectChanges();
        }
      });
  }

  salvarFrequenciaAnterior(): void {
    if (!this.unidadeId || !this.dataReuniaoEhPassada ||
        this.salvandoHistorico || this.consultandoHistorico) return;
    const alterados = this.historicoAlterados;
    if (!alterados.length) {
      this.toastService.erro('Nao ha alteracoes para salvar.');
      return;
    }
    if (alterados.some(m => !m.chamadaEdicao)) {
      this.toastService.erro('Selecione uma situacao antes de salvar. Nao e permitido apagar uma frequencia ja registrada.');
      return;
    }
    const unidade = this.unidadeId;
    const data = this.dataReuniao;
    const lancamentos: LancamentoFrequenciaHistorica[] = alterados.map(m => ({
      membroId: m.membroId,
      chamada: m.chamadaEdicao as ChamadaHistorica,
      observacao: m.observacaoEdicao.trim() || null
    }));
    this.salvandoHistorico = true;
    this.frequenciaService.salvarHistorico(unidade, data, lancamentos)
      .pipe(finalize(() => {
        this.salvandoHistorico = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: ({ salvos }) => {
          this.toastService.sucesso(`${salvos} frequencia(s) salva(s) na reuniao selecionada.`);
          this.consultarHistorico();
        },
        error: (error: HttpErrorResponse) => {
          this.toastService.erro(mensagemDeErro(
            error, 'Nao foi possivel salvar a frequencia anterior.'
          ));
        }
      });
  }

  /**
   * Alterar a data nunca preserva QR e presencas de outra reuniao.
   * Se ja houver QR valido para a data, ele sera recuperado da API.
   */
  selecionarDataReuniao(data: string): void {
    if (this.gerando || this.revogando || this.salvandoHistorico) return;

    this.pararAtualizacao();
    this.limparHistorico();
    this.dataReuniao = data;
    this.token = null;
    this.presencas = [];
    this.carregandoPresencas = false;
    this.cdr.detectChanges();

    if (this.unidadeId && this.dataReuniaoValida) {
      this.buscarQrDoDia();
    } else if (this.unidadeId && this.dataReuniaoEhPassada) {
      this.consultarHistorico();
    }
  }

  token: TokenReuniao | null = null;

  presencas: PresencaRegistrada[] = [];

  gerando = false;
  carregandoPresencas = false;
  revogando = false;

  private intervalo: ReturnType<typeof setInterval> | null = null;

  itens: ItemBreadcrumb[] = [
    { label: 'In\u00EDcio', routerLink: '/home', icone: 'bi-house' },
    { label: 'Frequ\u00EAncia', icone: 'bi-people' }
  ];

  constructor(
    private frequenciaService: FrequenciaService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.carregarUnidade();

    document.addEventListener(
      'visibilitychange',
      this.aoMudarVisibilidade
    );
  }

  ngOnDestroy(): void {
    this.pararAtualizacao();

    document.removeEventListener(
      'visibilitychange',
      this.aoMudarVisibilidade
    );
  }

  /**
   * Pausa as consultas quando a aba sai de foco e retoma quando
   * volta, buscando a lista na hora.
   */
  private readonly aoMudarVisibilidade = (): void => {
    if (document.hidden) {
      this.pararAtualizacao();
      return;
    }

    this.carregarPresencas();
    this.iniciarAtualizacao();
  };

  /** URL que o QR Code carrega. Aponta para a pagina publica. */
  get urlPublica(): string {
    if (!this.token) {
      return '';
    }

    return `${window.location.origin}/frequencia/${this.token.token}`;
  }

  /** Total de respostas, separando quem e visitante. */
  get totalPresencas(): number {
    return this.presencas.length;
  }

  get totalVisitantes(): number {
    return this.presencas.filter((p) => p.visitante).length;
  }

  /**
   * Carrega as unidades autorizadas diretamente do Backend.
   * O PLATFORM_OWNER pode escolher qualquer unidade ativa, mas nao
   * selecionamos automaticamente uma unidade arbitraria para ele.
   */
  carregarUnidade(): void {
    this.carregandoUnidades = true;
    this.erroUnidades = '';

    this.frequenciaService.unidadesDaRecepcao()
      .pipe(finalize(() => {
        this.carregandoUnidades = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (resultado) => {
          this.platformOwner = resultado.platformOwner === true;
          this.unidades = resultado.unidades ?? [];
          this.buscaUnidade = '';
          this.seletorAberto = this.platformOwner;

          if (this.platformOwner) {
            // Owner escolhe a unidade explicitamente; nao gera QR por engano.
            return;
          }

          const primeira = this.unidades.at(0);
          if (primeira) {
            this.trocarUnidade(primeira.id);
          } else {
            this.erroUnidades = 'Seu usuario nao esta vinculado a nenhuma unidade.';
          }
        },
        error: (error: HttpErrorResponse) => {
          this.erroUnidades = mensagemDeErro(
            error,
            'Nao foi possivel carregar as unidades autorizadas.'
          );
          this.toastService.erro(this.erroUnidades);
        }
      });
  }

  /** Filtro rapido por nome ou tipo, ignorando acentos. */
  get unidadesFiltradas(): UnidadeRecepcao[] {
    const normalizar = (valor: string) => valor.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR');
    const busca = normalizar(this.buscaUnidade.trim());
    if (!busca) return this.unidades;
    return this.unidades.filter(unidade =>
      normalizar(`${unidade.tipo} ${unidade.nome}`).includes(busca)
    );
  }

  /** Mais de uma unidade: mostra a opcao de trocar. */
  get temMaisDeUmaUnidade(): boolean {
    return this.unidades.length > 1;
  }

  /**
   * Troca a unidade ativa.
   *
   * Zera o QR exibido e busca o do dia da unidade escolhida: cada
   * unidade tem o seu proprio codigo.
   */
  trocarUnidade(unidadeId: string): void {
    if (this.gerando || this.revogando || this.salvandoHistorico) return;
    const unidade = this.unidades.find((u) => u.id === unidadeId);

    if (!unidade) {
      return;
    }

    this.pararAtualizacao();
    this.limparHistorico();

    this.unidadeId = unidade.id;
    this.unidadeNome = unidade.nome;
    this.unidadeTipo = unidade.tipo;

    this.token = null;
    this.presencas = [];
    this.dataReuniao = '';
    this.buscaUnidade = '';
    this.seletorAberto = false;

    this.cdr.detectChanges();

    // A escolha da data e obrigatoria. Nenhuma consulta antes de informa-la.
  }

  /**
   * Procura um QR valido do dia ao abrir a tela.
   *
   * Se existir, exibe o mesmo codigo em vez de gerar outro: a
   * recepcao pode recarregar a pagina ou usar outro computador
   * sem que o QR mude.
   */
  buscarQrDoDia(): void {
    if (!this.unidadeId || !this.dataReuniaoValida) {
      return;
    }

    const unidadeConsultada = this.unidadeId;
    const dataConsultada = this.dataReuniao;
    this.frequenciaService
      .tokenDoDia(unidadeConsultada, dataConsultada)
      .subscribe({
        next: (token) => {
          // Uma resposta atrasada da unidade anterior nunca pode trocar o QR.
          if (this.unidadeId !== unidadeConsultada ||
              this.dataReuniao !== dataConsultada) return;
          if (!token) {
            this.cdr.detectChanges();
            return;
          }

          this.token = token;
          this.carregarPresencas();
          this.iniciarAtualizacao();
          this.cdr.detectChanges();
        },
        error: () => {
          // Sem QR do dia: a tela oferece o botao de gerar.
        }
      });
  }

  /**
   * Revoga o QR atual e emite um novo para o mesmo dia.
   *
   * Util quando o codigo ja circulou e precisa ser invalidado.
   */
  reemitirQr(): void {
    if (!this.unidadeId || this.gerando || !this.dataReuniaoValida) {
      return;
    }

    const confirmado = window.confirm(
      'Reemitir o QR Code? O codigo atual sera invalidado e um ' +
      'novo sera gerado.'
    );

    if (!confirmado) {
      return;
    }

    this.gerando = true;

    this.frequenciaService
      .reemitirToken(this.unidadeId, this.dataReuniao)
      .pipe(
        finalize(() => {
          this.gerando = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (token) => {
          this.token = token;
          this.presencas = [];

          this.toastService.sucesso(
            'Novo QR Code gerado. O anterior nao vale mais.'
          );

          this.carregarPresencas();
          this.iniciarAtualizacao();
        },
        error: (error: HttpErrorResponse) => {
          this.toastService.erro(
            mensagemDeErro(
              error,
              'Nao foi possivel reemitir o QR Code.'
            )
          );
        }
      });
  }

  gerarQr(): void {
    if (!this.unidadeId || this.gerando) return;

    if (!this.dataReuniaoValida) {
      this.toastService.erro(this.mensagemDataReuniao);
      return;
    }

    this.gerando = true;

    this.frequenciaService
      .gerarToken(this.unidadeId, this.dataReuniao)
      .pipe(
        finalize(() => {
          this.gerando = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (token) => {
          this.token = token;

          this.toastService.sucesso(
            'QR Code do dia gerado. Mostre para os membros.'
          );

          this.carregarPresencas();
          this.iniciarAtualizacao();
        },
        error: (error: HttpErrorResponse) => {
          this.toastService.erro(
            mensagemDeErro(
              error,
              'Nao foi possivel gerar o QR Code.'
            )
          );
        }
      });
  }

  /** Atualizacao manual, pelo botao do card de presencas. */
  atualizarAgora(): void {
    this.carregarPresencas();
  }

  carregarPresencas(): void {
    if (!this.token) {
      return;
    }

    const tokenConsultado = this.token.token;
    this.carregandoPresencas = true;

    this.frequenciaService
      .listarPresencas(tokenConsultado)
      .pipe(
        finalize(() => {
          this.carregandoPresencas = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (presencas) => {
          if (this.token?.token !== tokenConsultado) return;
          this.presencas = presencas;
        },
        error: () => {
          // Silencioso: a lista atualiza sozinha em seguida.
        }
      });
  }

  /**
   * Atualiza a lista periodicamente, sem recarregar a pagina.
   *
   * Intervalo de 60s: a recepcao fica aberta o dia inteiro, e um
   * intervalo curto geraria centenas de requisicoes vazias. Para
   * conferir na hora existe o botao "Atualizar".
   */
  private iniciarAtualizacao(): void {
    this.pararAtualizacao();

    // Nao consulta com a aba oculta: a tela pode ficar esquecida
    // aberta em segundo plano.
    if (document.hidden) {
      return;
    }

    this.intervalo = setInterval(() => {
      this.carregarPresencas();
    }, 60000);
  }

  private pararAtualizacao(): void {
    if (this.intervalo !== null) {
      clearInterval(this.intervalo);
      this.intervalo = null;
    }
  }

  revogarQr(): void {
    const token = this.token;

    if (!token || this.revogando) {
      return;
    }

    const confirmado = window.confirm(
      'Revogar este QR Code? Quem ainda nao respondeu precisara ' +
      'de um novo codigo.'
    );

    if (!confirmado) {
      return;
    }

    this.revogando = true;

    this.frequenciaService
      .revogarToken(token.id)
      .pipe(
        finalize(() => {
          this.revogando = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: () => {
          this.toastService.sucesso('QR Code revogado.');

          this.token = null;
          this.presencas = [];
          this.pararAtualizacao();
        },
        error: (error: HttpErrorResponse) => {
          this.toastService.erro(
            mensagemDeErro(
              error,
              'Nao foi possivel revogar o QR Code.'
            )
          );
        }
      });
  }

  copiarLink(): void {
    if (!this.urlPublica) {
      return;
    }

    navigator.clipboard
      .writeText(this.urlPublica)
      .then(() => {
        this.toastService.sucesso('Link copiado.');
      })
      .catch(() => {
        this.toastService.erro(
          'Nao foi possivel copiar. Copie manualmente.'
        );
      });
  }

  rotuloPresenca(presenca: PresencaRegistrada): string {
    switch (presenca.chamada) {
      case 'C': return 'Compareceu';
      case 'J': return 'Justificou';
      case 'F': return 'Faltou';
      default: return presenca.chamada;
    }
  }

  hora(registradoEm: string): string {
    const data = new Date(registradoEm);

    if (Number.isNaN(data.getTime())) {
      return '';
    }

    return data.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }
}
