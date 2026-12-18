import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import {
  UsuarioAtualService,
  UsuarioAutenticado
} from '../../services/usuario-atual.service';

@Component({
  imports: [RouterLink],
  selector: 'app-home',
  styleUrl: './home.scss',
  templateUrl: './home.html'
})
export class Home implements OnInit {
  usuario: UsuarioAutenticado | null = null;
  nomeAbreviado = '';
  perfilGlobal = '';
  carregando = true;
  erro = '';
  totalPendentes: number | null = null;
  carregandoPendencias = false;
  erroPendencias = '';
  podeGerenciarUsuarios = false;

  constructor(
    private usuarioAtualService: UsuarioAtualService,
    private http: HttpClient,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.carregarUsuarioAtual();
  }

  carregarUsuarioAtual(): void {
    this.carregando = true;
    this.erro = '';
    this.usuario = null;
    this.nomeAbreviado = '';
    this.perfilGlobal = '';
    this.totalPendentes = null;
    this.podeGerenciarUsuarios = false;
    this.erroPendencias = '';

    this.usuarioAtualService.obter()
      .pipe(finalize(() => {
        this.carregando = false;
        this.cdr.detectChanges();
      }))
      .subscribe({
        next: (contexto) => {
          this.usuario = contexto;
          this.nomeAbreviado = this.usuarioAtualService.nomeAbreviado(contexto);
          this.perfilGlobal = this.usuarioAtualService.nomePerfisGlobais(contexto);
          this.podeGerenciarUsuarios = (contexto.perfisGlobais ?? []).some(
            codigo => codigo === 'PLATFORM_OWNER' || codigo === 'PLATFORM_ADMIN'
          );
          if (this.podeGerenciarUsuarios) this.carregarPendencias();
          this.cdr.detectChanges();
        },
        error: (erro) => {
          console.error('Falha ao consultar usuário autenticado:', erro);
          this.erro = 'Não foi possível carregar os dados do usuário autenticado.';
          this.cdr.detectChanges();
        }
      });
  }

  /** Disponível somente a quem já pode acessar a gestão de usuários. */
  carregarPendencias(): void {
    if (!this.podeGerenciarUsuarios || this.carregandoPendencias) return;
    this.carregandoPendencias = true;
    this.erroPendencias = '';
    this.http.get<{ total: number }>(
      `${environment.apiUrl}/usuarios/pendencias-cadastro/total`,
      { withCredentials: true }
    ).pipe(finalize(() => {
      this.carregandoPendencias = false;
      this.cdr.detectChanges();
    })).subscribe({
      next: resultado => {
        this.totalPendentes = Number(resultado?.total ?? 0);
        this.cdr.detectChanges();
      },
      error: () => {
        this.totalPendentes = null;
        this.erroPendencias = 'Não foi possível consultar as solicitações pendentes.';
        this.cdr.detectChanges();
      }
    });
  }
}
