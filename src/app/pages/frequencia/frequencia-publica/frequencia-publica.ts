import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { debounceTime, finalize, Subject, switchMap } from 'rxjs';
import {
  CHAMADAS_QR,
  CodigoChamada,
  MembroSugerido,
  TokenReuniao
} from '../../../models/frequencia.model';
import { FrequenciaService } from '../../../services/frequencia.service';

type Passo = 'carregando' | 'identificar' | 'confirmado' | 'erro';

@Component({
  selector: 'app-frequencia-publica',
  imports: [FormsModule],
  templateUrl: './frequencia-publica.html',
  styleUrl: './frequencia-publica.scss'
})
export class FrequenciaPublica implements OnInit {

  private token = '';

  passo: Passo = 'carregando';
  mensagemErro = '';

  reuniao: TokenReuniao | null = null;

  readonly chamadas = CHAMADAS_QR;
  chamadaEscolhida: CodigoChamada = 'C';

  termoBusca = '';
  buscando = false;
  sugestoes: MembroSugerido[] = [];
  membroEscolhido: MembroSugerido | null = null;

  /** Nome livre, quando a pessoa nao esta na lista. */
  modoVisitante = false;
  nomeVisitante = '';

  enviando = false;
  nomeConfirmado = '';

  private readonly busca$ = new Subject<string>();

  constructor(
    private frequenciaService: FrequenciaService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.token = this.lerTokenDaUrl();

    if (!this.token) {
      this.mensagemErro =
        'QR Code sem c\u00F3digo. Procure a recep\u00E7\u00E3o.';
      this.passo = 'erro';
      return;
    }

    this.carregarReuniao();

    this.busca$
      .pipe(
        debounceTime(400),
        switchMap((termo) => {
          this.buscando = true;

          return this.frequenciaService
            .sugerirMembros(this.token, termo)
            .pipe(
              finalize(() => {
                this.buscando = false;
                this.cdr.detectChanges();
              })
            );
        })
      )
      .subscribe({
        next: (sugestoes) => {
          this.sugestoes = sugestoes;
        },
        error: () => {
          this.sugestoes = [];
        }
      });
  }

  get dataFormatada(): string {
    const data = this.reuniao?.dataReuniao;

    if (!data) {
      return '';
    }

    const partes = data.slice(0, 10).split('-');

    return partes.length === 3
      ? `${partes[2]}/${partes[1]}/${partes[0]}`
      : data;
  }

  get podeConfirmar(): boolean {
    if (this.enviando) {
      return false;
    }

    return this.modoVisitante
      ? this.nomeVisitante.trim().length >= 3
      : this.membroEscolhido !== null;
  }

  /**
   * Le o token direto da URL.
   *
   * Mais confiavel que o paramMap neste caso: nao depende de o
   * router ter resolvido a rota antes do componente carregar.
   */
  private lerTokenDaUrl(): string {
    const partes = window.location.pathname
      .split('/')
      .filter((p) => p !== '');

    const ultimo = partes[partes.length - 1] ?? '';

    // Ignora valores literais de rota, se houver.
    if (ultimo === ':token' || ultimo === 'frequencia') {
      return '';
    }

    return ultimo;
  }

  carregarReuniao(): void {
    this.passo = 'carregando';

    this.frequenciaService
      .buscarToken(this.token)
      .subscribe({
        next: (reuniao) => {
          this.reuniao = reuniao;
          this.passo = 'identificar';
          this.cdr.detectChanges();
        },
        error: (error: HttpErrorResponse) => {
          this.mensagemErro =
            error.error?.message ??
            'QR Code inv\u00E1lido ou expirado.';

          this.passo = 'erro';
          this.cdr.detectChanges();
        }
      });
  }

  aoDigitar(): void {
    const termo = this.termoBusca.trim();

    this.membroEscolhido = null;

    if (termo.length < 3) {
      this.sugestoes = [];
      return;
    }

    this.busca$.next(termo);
  }

  escolher(membro: MembroSugerido): void {
    if (membro.jaRegistrado) {
      return;
    }

    this.membroEscolhido = membro;
    this.sugestoes = [];
    this.termoBusca = membro.nomePreferido || membro.nome;
  }

  limparEscolha(): void {
    this.membroEscolhido = null;
    this.termoBusca = '';
    this.sugestoes = [];
  }

  ativarVisitante(): void {
    this.modoVisitante = true;
    this.membroEscolhido = null;
    this.sugestoes = [];
    this.termoBusca = '';
  }

  voltarParaLista(): void {
    this.modoVisitante = false;
    this.nomeVisitante = '';
  }

  escolherChamada(codigo: CodigoChamada): void {
    this.chamadaEscolhida = codigo;
  }

  confirmar(): void {
    if (!this.podeConfirmar) {
      return;
    }

    this.enviando = true;

    const dados = this.modoVisitante
      ? { nome: this.nomeVisitante.trim(), chamada: this.chamadaEscolhida }
      : { membroId: this.membroEscolhido?.membroId, chamada: this.chamadaEscolhida };

    this.frequenciaService
      .registrarPresenca(this.token, dados)
      .pipe(
        finalize(() => {
          this.enviando = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (presenca) => {
          this.nomeConfirmado = presenca.nome;
          this.passo = 'confirmado';
        },
        error: (error: HttpErrorResponse) => {
          this.mensagemErro =
            error.error?.message ??
            'N\u00E3o foi poss\u00EDvel registrar sua presen\u00E7a.';

          this.passo = 'erro';
        }
      });
  }
}
