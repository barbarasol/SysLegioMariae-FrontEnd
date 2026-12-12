import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { forkJoin } from 'rxjs';
import { RouterLink } from '@angular/router';
import { Breadcrumb, ItemBreadcrumb } from '../../components/breadcrumb/breadcrumb';
import { EstruturaEclesiasticaService, type PendenciasPlatformOwner }  from '../../services/estrutura-eclesiastica.service';
import { EstruturaEclesiastica, EstruturaFormulario, TipoEstruturaEclesiastica, estruturaVazia } from '../../models/estrutura-eclesiastica.model';

@Component({
  selector: 'app-estrutura-eclesiastica',
  standalone: true,
  imports: [FormsModule, Breadcrumb, RouterLink, DatePipe],
  templateUrl: './estrutura-eclesiastica.html',
  styleUrl: './estrutura-eclesiastica.scss'
})
export class EstruturaEclesiasticaPage implements OnInit {
  readonly itens: ItemBreadcrumb[] = [
    { label: 'Início', routerLink: '/home', icone: 'bi-house' },
    { label: 'Estrutura Eclesiástica', routerLink: '/estrutura-eclesiastica', icone: 'bi-diagram-3' }
  ];
  pendencias: PendenciasPlatformOwner | null = null;
  carregandoPendencias = false;
  erroPendencias = '';
  tipos: TipoEstruturaEclesiastica[] = [];
  estruturas: EstruturaEclesiastica[] = [];
  filtro = '';
  tipoFiltro = '';
  carregando = false;
  salvando = false;
  erro = '';
  sucesso = '';
  formularioAberto = false;
  editarId: string | null = null;
  form: EstruturaFormulario = estruturaVazia();
  /** Liberar após integrar a permissão real de administração no Backend. */
  cadastroHabilitado = false;

  constructor(private readonly service: EstruturaEclesiasticaService,
    private readonly cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.carregar(); }
  carregar(): void {
    this.carregando = true;
    this.erro = '';
    forkJoin({ tipos: this.service.listarTipos(), estruturas: this.service.listar(), permissoes: this.service.permissoes() }).subscribe({
      next: ({ tipos, estruturas, permissoes }) => {
        this.cadastroHabilitado = permissoes.editar;
        if (permissoes.editar) this.carregarPendencias();
        else this.pendencias = null;
        this.tipos = tipos;
        this.estruturas = estruturas;
        this.carregando = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.carregando = false;
        this.erro = 'Não foi possível carregar a estrutura. Confirme a migração SQL e o registro das rotas.';
        this.cdr.detectChanges();
      }
    });
  }
  /** Recarrega somente a caixa de entrada, sem descartar a edição em curso. */
  carregarPendencias(): void {
    if (!this.cadastroHabilitado) return;
    this.carregandoPendencias = true;
    this.erroPendencias = '';
    this.service.pendenciasPlatformOwner().subscribe({
      next: dados => { this.pendencias = dados; this.carregandoPendencias = false; this.cdr.detectChanges(); },
      error: () => { this.carregandoPendencias = false;
        this.erroPendencias = 'Não foi possível consultar as pendências administrativas.';
        this.cdr.detectChanges(); }
    });
  }
  enderecoPendente(item: PendenciasPlatformOwner['igrejasPendentes'][number]): string {
    const endereco = [item.logradouro, item.numeroLogradouro, item.bairro]
      .filter(Boolean).join(', ');
    return endereco || 'Endereço não informado';
  }
  get filtradas(): EstruturaEclesiastica[] {
    const busca = this.filtro.trim().toLocaleLowerCase('pt-BR');
    return this.estruturas.filter(e =>
      (!this.tipoFiltro || e.tipoCodigo === this.tipoFiltro) &&
      (!busca || [e.nome, e.tipoNome, e.municipioNome, e.ufSigla].some(v =>
        (v ?? '').toLocaleLowerCase('pt-BR').includes(busca)))
    ).sort((a,b) => a.tipoNome.localeCompare(b.tipoNome,'pt-BR') || a.nome.localeCompare(b.nome,'pt-BR'));
  }
  superiorNome(id: string | null): string {
    return id ? this.estruturas.find(item => item.id === id)?.nome ?? 'Não encontrada' : '—';
  }
  nova(): void {
    if (!this.cadastroHabilitado) return;
    this.form = estruturaVazia(); this.editarId = null; this.formularioAberto = true;
  }
  editar(item: EstruturaEclesiastica): void {
    if (!this.cadastroHabilitado) return;
    const { id, tipoNome, ...form } = item;
    this.form = { ...form }; this.editarId = id; this.formularioAberto = true;
  }
  cancelar(): void { this.formularioAberto = false; this.editarId = null; }
  salvar(): void {
    if (!this.cadastroHabilitado || this.salvando || !this.form.nome.trim() || !this.form.tipoCodigo) return;
    this.salvando = true; this.erro = ''; this.sucesso = '';
    const req = this.editarId ? this.service.atualizar(this.editarId, this.form) : this.service.criar(this.form);
    req.subscribe({
      next: () => { this.salvando = false; this.cancelar(); this.sucesso = 'Registro salvo.'; this.carregar(); },
      error: () => { this.salvando = false; this.erro = 'Não foi possível salvar. Verifique a permissão e os vínculos.'; this.cdr.detectChanges(); }
    });
  }
}
