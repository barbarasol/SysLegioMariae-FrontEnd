import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AtualizarCepsService, PessoaCep, SugestaoCep } from '../../../services/atualizar-ceps.service';

@Component({
  selector: 'app-atualizar-ceps', standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './atualizar-ceps.html',
  styleUrl: './atualizar-ceps.scss'
})
export class AtualizarCepsPagina implements OnInit {
  pessoas: PessoaCep[] = [];
  pagina = 1; total = 0;
  pesquisa = ''; somenteSemCep = true;
  carregando = false; pesquisandoId: string | null = null;
  salvando = false; erro = ''; sucesso = '';
  pessoaSelecionada: PessoaCep | null = null;
  candidatos: SugestaoCep[] = []; candidato: SugestaoCep | null = null;
  raSelecionada = '';
  cadastrarVinculo = false;
  cepManual = '';
  aviso: string | null = null;
  constructor(private readonly service: AtualizarCepsService, private readonly cdr: ChangeDetectorRef) {}
  ngOnInit() { this.listar(); }
  private mensagem(e: HttpErrorResponse, padrao: string) {
    if (e.status === 403) return 'Operação exclusiva do Platform Owner.';
    return e.error?.message || padrao;
  }
  listar() {
    this.carregando = true; this.erro = '';
    this.service.listar(this.pagina, this.pesquisa, this.somenteSemCep)
      .pipe(finalize(() => { this.carregando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: x => { this.pessoas = x.pessoas; this.total = x.total; this.cdr.detectChanges(); },
        error: e => { this.erro = this.mensagem(e, 'Falha ao listar pessoas.'); this.cdr.detectChanges(); }
      });
  }
  filtrar() { this.pagina = 1; this.fechar(); this.listar(); }
  paginaAnterior() { if (this.pagina > 1) { this.pagina--; this.listar(); } }
  proximaPagina() { if (this.pagina * 25 < this.total) { this.pagina++; this.listar(); } }
  pesquisarEndereco(pessoa: PessoaCep, cepManual = '') {
    this.fechar(); this.erro = ''; this.sucesso = ''; this.pesquisandoId = pessoa.id;
    this.service.pesquisar(pessoa.id, cepManual)
      .pipe(finalize(() => { this.pesquisandoId = null; this.cdr.detectChanges(); }))
      .subscribe({
        next: x => {
          this.pessoaSelecionada = x.pessoa;
          this.candidatos = x.candidatos;
          this.aviso = x.aviso;
          // Um CEP consultado manualmente retorna no máximo um candidato.
          // A confirmação de gravação fica disponível imediatamente, sem clique adicional.
          if (x.candidatos.length === 1) this.escolher(x.candidatos[0]);
          this.cdr.detectChanges();
        },
        error: e => { this.erro = this.mensagem(e, 'Não foi possível pesquisar o endereço.'); this.cdr.detectChanges(); }
      });
  }
  escolher(c: SugestaoCep) { this.candidato = c; this.raSelecionada = c.ras.length === 1 ? c.ras[0].id : '';
    this.cadastrarVinculo = false; }
  confirmar() {
    if (!this.pessoaSelecionada || !this.candidato || this.salvando) return;
    const c = this.candidato;
    if (c.ras.length > 1 && !this.raSelecionada) {
      this.erro = 'Escolha a Região Administrativa antes de salvar.'; return;
    }
    if (this.cadastrarVinculo && (!this.raSelecionada ||
      c.ras.length !== 0 || c.rasSugeridas.length !== 1 ||
      c.rasSugeridas[0].id !== this.raSelecionada)) {
      this.erro = 'Confirme uma sugestão única de RA antes de cadastrar o vínculo do CEP.'; return;
    }
    this.salvando = true; this.erro = ''; this.sucesso = '';
    this.service.aplicar(this.pessoaSelecionada.id, c.cep, this.raSelecionada || null, this.cadastrarVinculo)
      .pipe(finalize(() => { this.salvando = false; this.cdr.detectChanges(); }))
      .subscribe({
        next: () => { this.sucesso = 'CEP e localização atualizados com sucesso.'; this.fechar(); this.listar(); },
        error: e => { this.erro = this.mensagem(e, 'Não foi possível atualizar o CEP.'); this.cdr.detectChanges(); }
      });
  }
  pesquisarCepManual() {
    if (!this.pessoaSelecionada) return;
    if (!/^\d{5}-?\d{3}$/.test(this.cepManual.trim())) { this.erro = 'Informe um CEP de 8 dígitos.'; return; }
    this.pesquisarEndereco(this.pessoaSelecionada, this.cepManual.trim());
  }
  fechar() { this.pessoaSelecionada = null; this.candidatos = []; this.candidato = null; this.raSelecionada = ''; this.cadastrarVinculo = false; this.aviso = null; this.cepManual = ''; }
  recusarAtualizacao() { this.candidato = null; this.raSelecionada = ''; this.cadastrarVinculo = false; this.sucesso = 'Atualização cancelada. Nenhum dado foi alterado.'; }
}
