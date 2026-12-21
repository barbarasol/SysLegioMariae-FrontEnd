import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { Router } from '@angular/router';
import { AgendaDetalhe, AgendaGravar, AgendaReuniaoService, AgendaResumo, ItemAgenda, UnidadeAgenda, SugestaoAgenda } from '../../services/agenda-reuniao.service';
import { imprimirAgendaReuniao } from './agenda-impressao';

@Component({
  selector: 'app-agendas', standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './agendas.html', styleUrl: './agendas.scss'
})
export class Agendas implements OnInit, OnDestroy {
  unidades: UnidadeAgenda[]=[];
  unidadeId=''; agendas:AgendaResumo[]=[]; agenda:AgendaDetalhe|null=null;
  carregando=false; carregandoUnidades=false; unidadesCarregadas=false; salvando=false; erro=''; aviso='';
  dataNova=''; horaNova='14:00'; mesReferencia=''; sugestaoAtual:SugestaoAgenda|null=null;
  numeroInicialEditavel=false;
  private readonly cd=inject(ChangeDetectorRef);
  private sub=new Subscription();
  private consultaUnidades?: Subscription;
  constructor(private api:AgendaReuniaoService,private router:Router) {}
  ngOnInit():void { this.carregarUnidades(); }
  /** Busca apenas a lista de unidades. Nada relacionado a agendas ou datas é consultado aqui. */
  carregarUnidades():void {
    this.consultaUnidades?.unsubscribe();
    this.carregandoUnidades=true;
    this.unidadesCarregadas=false;
    this.erro='';
    this.aviso='';
    this.unidades=[];
    this.unidadeId='';
    this.agendas=[];
    this.agenda=null;
    this.sugestaoAtual=null;
    this.cd.markForCheck();
    this.consultaUnidades=this.api.unidades().subscribe({
      next:unidades=>{
        this.carregandoUnidades=false;
        this.unidadesCarregadas=true;
        this.unidades=unidades;
        if(!unidades.length){
          this.unidadeId='';
          this.agendas=[];
          this.agenda=null;
          this.aviso='Nenhuma unidade disponível para consulta de agendas.';
          this.cd.markForCheck();
          return;
        }
        // Não selecionar automaticamente: o usuário decide qual unidade abrir.
        if(!unidades.some(u=>u.id===this.unidadeId)) this.unidadeId='';
        this.cd.markForCheck();
        // A consulta de agendas e da próxima data ocorre APENAS em selecionarUnidade().
      },
      error:e=>{
        this.carregandoUnidades=false;
        this.unidadesCarregadas=false;
        this.erro=`Não foi possível carregar as unidades. ${this.mensagem(e)}`;
        this.cd.markForCheck();
      }
    });
    this.sub.add(this.consultaUnidades);
  }
  ngOnDestroy():void{this.sub.unsubscribe();}
  get unidadeAtual():UnidadeAgenda|undefined{return this.unidades.find(u=>u.id===this.unidadeId);}
  get podeEditar():boolean{return !!this.unidadeAtual?.podeEditar && this.agenda?.situacao==='RASCUNHO';}
  get podeCriar():boolean{return !!this.unidadeAtual?.podeEditar;}
  get nomeUnidade():string{return this.unidades.find(u=>u.id===this.agenda?.idUnidade)?.nome??this.unidadeAtual?.nome??'';}
  nomeCompletoUnidade(u:UnidadeAgenda):string {
    const prefixo=(u.tipoNome||u.tipo).trim().toUpperCase();
    const nome=u.nome.trim().toUpperCase();
    const base=nome.startsWith(prefixo+' ') ? nome : `${prefixo} ${nome}`;
    const municipio=[u.municipioNome,u.ufSigla].filter(Boolean).join('-');
    return [base,u.subdivisaoLocalNome,municipio].filter(Boolean).join(' - ');
  }
  selecionarUnidade():void{
    this.agenda=null;
    this.agendas=[];
    this.sugestaoAtual=null;
    this.dataNova='';
    this.horaNova='14:00';
    this.numeroInicialEditavel=false;
    this.erro='';
    this.aviso='';
    // O usuário selecionou uma unidade; agora podemos buscar sua agenda e a sugestão.
    if (!this.unidadeId) return;
    this.carregar();
    this.carregarSugestao();
  }
  carregarSugestao():void{
    if(!this.unidadeId||!this.podeCriar)return;
    const id=this.unidadeId;
    this.sub.add(this.api.sugestao(id,this.mesReferencia||undefined).subscribe({
      next:s=>{if(id!==this.unidadeId)return;this.sugestaoAtual=s;this.numeroInicialEditavel=s.podeEditarNumeroInicial;
        if(s.dataReuniao)this.dataNova=s.dataReuniao;
        if(s.horaReuniao)this.horaNova=s.horaReuniao;
        if(s.aviso)this.aviso=s.aviso;
        this.cd.markForCheck();
      },error:e=>{this.erro=this.mensagem(e);this.cd.markForCheck();}
    }));
  }

  carregar():void {
    if(!this.unidadeId)return;
    this.carregando=true;this.erro='';this.agenda=null;
    const id=this.unidadeId;
    this.sub.add(this.api.listar(id).subscribe({
      next: dados=>{if(this.unidadeId!==id)return;this.agendas=dados;this.carregando=false;this.cd.markForCheck();},
      error:e=>{if(this.unidadeId!==id)return;this.erro=this.mensagem(e);this.carregando=false;this.cd.markForCheck();}
    }));
  }
  abrir(id:string):void{this.erro='';this.sub.add(this.api.obter(id).subscribe({next:a=>{this.agenda=a;this.numeroInicialEditavel=a.situacao==='RASCUNHO' && this.agendas.length===1 && this.agendas[0]?.id===a.id;this.aviso='';this.cd.markForCheck();},error:e=>{this.erro=this.mensagem(e);this.cd.markForCheck();}}));}
  nova():void{
    if(!this.podeCriar)return;
    if(!this.dataNova){this.erro='Informe ou confirme a data da reunião.';return;}
    this.erro='';
    this.numeroInicialEditavel=!!this.sugestaoAtual?.podeEditarNumeroInicial;
    this.sub.add(this.api.modelo(this.unidadeId).subscribe({
      next:itens=>{this.agenda={id:'',idUnidade:this.unidadeId,numeroAgenda:this.sugestaoAtual?.numeroAgenda??1,
        dataReuniao:this.dataNova,horaReuniao:this.horaNova,
        situacao:'RASCUNHO',versao:0,observacao:null,itens:itens.map(i=>({...i}))};this.cd.markForCheck();},
      error:e=>{this.erro=this.mensagem(e);this.cd.markForCheck();}
    }));
  }
  copiar(id:string):void{
    if(!this.podeCriar)return;
    if(!this.dataNova){this.erro='Informe a data da nova reunião antes de copiar.';return;}
    this.sub.add(this.api.duplicar(id,this.dataNova,this.horaNova||null).subscribe({
      next:r=>{this.carregar();this.carregarSugestao();this.abrir(r.id);this.aviso=`Agenda nº ${r.numeroAgenda} criada como rascunho.`;this.cd.markForCheck();},
      error:e=>{this.erro=this.mensagem(e);this.cd.markForCheck();}
    }));
  }
  adicionar(i:number,secao:'PAUTA'|'ANEXO'):void{
    if(!this.podeEditar||!this.agenda)return;
    const novo:ItemAgenda={secao,titulo:secao==='ANEXO'?'RESUMO DO RELATÓRIO':'NOVO ASSUNTO',conteudoHtml:'',obrigatorio:false,exibirNumero:secao==='PAUTA',quebraPaginaAntes:false};
    const itens=this.agenda.itens;
    let pos:number;
    if(i>=0) pos=i+1;
    else if(secao==='PAUTA'){
      const primeiroAnexo=itens.findIndex(item=>item.secao==='ANEXO');
      pos=primeiroAnexo>=0?primeiroAnexo:itens.length;
    }else pos=itens.length;
    itens.splice(pos,0,novo);this.renumerar();
  }
  /** Acrescenta o verso padrão em agendas antigas ainda em rascunho. */
  adicionarVerso():void {
    if(!this.podeEditar||!this.agenda)return;
    if(this.agenda.itens.some(item=>item.secao==='ANEXO'))return;
    this.agenda.itens.push({secao:'ANEXO',titulo:'RELATÓRIOS QUE SERÃO AVALIADOS',
      conteudoHtml:'',obrigatorio:false,exibirNumero:false,quebraPaginaAntes:true});
    this.renumerar();
  }
  get temVerso():boolean{return !!this.agenda?.itens.some(item=>item.secao==='ANEXO');}
  remover(i:number):void{if(!this.podeEditar||!this.agenda)return;this.agenda.itens.splice(i,1);this.renumerar();}
  mover(i:number,delta:number):void{
    if(!this.podeEditar||!this.agenda)return;
    const j=i+delta, a=this.agenda.itens;
    if(j<0||j>=a.length||a[i].secao!==a[j].secao)return;
    [a[i],a[j]]=[a[j],a[i]];this.renumerar();
  }
  renumerar():void{
    if(!this.agenda)return;const ordens={PAUTA:0,ANEXO:0};
    for(const item of this.agenda.itens)item.ordem=++ordens[item.secao];
  }
  /** Toolbar simples nativa sem dependência de terceiros. */
  formatar(comando:'bold'|'italic'|'underline'|'insertUnorderedList'|'insertOrderedList'):void{
    if(!this.podeEditar)return;
    document.execCommand(comando,false);
  }
  atualizarHtml(i:number,evento:Event):void{
    if(!this.podeEditar||!this.agenda)return;
    this.agenda.itens[i].conteudoHtml=(evento.target as HTMLElement).innerHTML;
  }
  gravar():void{
    if(!this.podeEditar||!this.agenda||this.salvando)return;
    this.salvando=true;this.erro='';this.renumerar();
    const a=this.agenda;
    const payload:AgendaGravar={idUnidade:a.idUnidade,dataReuniao:a.dataReuniao,
      horaReuniao:a.horaReuniao,numeroAgenda:a.numeroAgenda,observacao:a.observacao,versao:a.versao,itens:a.itens};
    const req=a.id?this.api.atualizar(a.id,payload):this.api.criar(payload);
    this.sub.add(req.subscribe({
      next:r=>{this.salvando=false;this.carregar();this.carregarSugestao();this.abrir(r.id);this.aviso='Agenda salva com sucesso.';this.cd.markForCheck();},
      error:e=>{this.salvando=false;this.erro=this.mensagem(e);this.cd.markForCheck();}
    }));
  }
  fechar():void{
    if(!this.podeEditar||!this.agenda?.id)return;
    if(!window.confirm('Fechar a agenda? Depois de fechada não poderá ser editada.'))return;
    const id=this.agenda.id;
    this.sub.add(this.api.fechar(id,this.agenda.versao).subscribe({
      next:()=>{this.carregar();this.carregarSugestao();this.abrir(id);this.aviso='Agenda fechada e liberada para consulta pelas unidades subordinadas.';this.cd.markForCheck();},
      error:e=>{this.erro=this.mensagem(e);this.cd.markForCheck();}
    }));
  }
  /** Abre a nova ata ligada a uma agenda já salva, preservando o número original. */
  abrirAta():void {
    if(!this.agenda?.id)return;
    this.router.navigate(['/atas-reuniao'],{queryParams:{
      agendaId:this.agenda.id,unidadeId:this.agenda.idUnidade,numeroAta:this.agenda.numeroAgenda
    }});
  }
  /** Imprime também o rascunho ainda não salvo, incluindo a edição atual. Não altera o banco. */
  imprimir():void{
    if(!this.agenda)return;
    this.renumerar();
    if(!imprimirAgendaReuniao(this.agenda,this.unidadeAtual,this.nomeUnidade)){
      this.erro='O navegador bloqueou a janela de impressão. Permita pop-ups para este endereço e tente novamente.';
      this.cd.markForCheck();
    }
  }
  private mensagem(error:unknown):string{
    const e=error as {status?:number;error?:{message?:string;error?:string}};
    const texto=e.error?.message??e.error?.error;
    if(texto)return texto;
    if(e.status===401)return 'Sessão expirada. Entre novamente no sistema.';
    if(e.status===403)return 'Você não possui permissão para salvar esta agenda.';
    if(e.status===409)return 'Conflito de numeração ou versão. Recarregue a agenda e confira os dados.';
    return `Operação não concluída${e.status ? ` (HTTP ${e.status})` : ''}. Confira a conexão ou o log do Backend.`;
  }
}
