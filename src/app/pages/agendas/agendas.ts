import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AgendaDetalhe, AgendaGravar, AgendaReuniaoService, AgendaResumo, ItemAgenda, UnidadeAgenda, SugestaoAgenda } from '../../services/agenda-reuniao.service';

@Component({
  selector: 'app-agendas', standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './agendas.html', styleUrl: './agendas.scss'
})
export class Agendas implements OnInit, OnDestroy {
  unidades: UnidadeAgenda[]=[];
  unidadeId=''; agendas:AgendaResumo[]=[]; agenda:AgendaDetalhe|null=null;
  carregando=false; salvando=false; erro=''; aviso='';
  dataNova=''; horaNova='14:00'; mesReferencia=''; sugestaoAtual:SugestaoAgenda|null=null;
  numeroInicialEditavel=false;
  private sub=new Subscription();
  constructor(private api:AgendaReuniaoService) {}
  ngOnInit():void {
    this.sub.add(this.api.unidades().subscribe({
      next: unidades=>{this.unidades=unidades; if(unidades.length){this.unidadeId=unidades[0].id;this.carregar();this.carregarSugestao();}else this.aviso='Nenhuma unidade disponível para consulta de agendas.';},
      error: e=>this.erro=this.mensagem(e)
    }));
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
  selecionarUnidade():void{this.agenda=null;this.sugestaoAtual=null;this.carregar();this.carregarSugestao();}
  carregarSugestao():void{
    if(!this.unidadeId||!this.podeCriar)return;
    const id=this.unidadeId;
    this.sub.add(this.api.sugestao(id,this.mesReferencia||undefined).subscribe({
      next:s=>{if(id!==this.unidadeId)return;this.sugestaoAtual=s;this.numeroInicialEditavel=s.podeEditarNumeroInicial;
        if(s.dataReuniao)this.dataNova=s.dataReuniao;
        if(s.horaReuniao)this.horaNova=s.horaReuniao;
        if(s.aviso)this.aviso=s.aviso;
      },error:e=>this.erro=this.mensagem(e)
    }));
  }

  carregar():void {
    if(!this.unidadeId)return;
    this.carregando=true;this.erro='';this.agenda=null;
    this.sub.add(this.api.listar(this.unidadeId).subscribe({
      next: dados=>{this.agendas=dados;this.carregando=false;},
      error:e=>{this.erro=this.mensagem(e);this.carregando=false;}
    }));
  }
  abrir(id:string):void{this.erro='';this.sub.add(this.api.obter(id).subscribe({next:a=>{this.agenda=a;this.numeroInicialEditavel=a.situacao==='RASCUNHO' && this.agendas.length===1 && this.agendas[0]?.id===a.id;this.aviso='';},error:e=>this.erro=this.mensagem(e)}));}
  nova():void{
    if(!this.podeCriar)return;
    if(!this.dataNova){this.erro='Informe ou confirme a data da reunião.';return;}
    this.erro='';
    this.numeroInicialEditavel=!!this.sugestaoAtual?.podeEditarNumeroInicial;
    this.sub.add(this.api.modelo(this.unidadeId).subscribe({
      next:itens=>this.agenda={id:'',idUnidade:this.unidadeId,numeroAgenda:this.sugestaoAtual?.numeroAgenda??1,
        dataReuniao:this.dataNova,horaReuniao:this.horaNova,
        situacao:'RASCUNHO',versao:0,observacao:null,itens:itens.map(i=>({...i}))},
      error:e=>this.erro=this.mensagem(e)
    }));
  }
  copiar(id:string):void{
    if(!this.podeCriar)return;
    if(!this.dataNova){this.erro='Informe a data da nova reunião antes de copiar.';return;}
    this.sub.add(this.api.duplicar(id,this.dataNova,this.horaNova||null).subscribe({
      next:r=>{this.carregar();this.carregarSugestao();this.abrir(r.id);this.aviso=`Agenda nº ${r.numeroAgenda} criada como rascunho.`;},
      error:e=>this.erro=this.mensagem(e)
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
      next:r=>{this.salvando=false;this.carregar();this.carregarSugestao();this.abrir(r.id);this.aviso='Agenda salva com sucesso.';},
      error:e=>{this.salvando=false;this.erro=this.mensagem(e);}
    }));
  }
  fechar():void{
    if(!this.podeEditar||!this.agenda?.id)return;
    if(!window.confirm('Fechar a agenda? Depois de fechada não poderá ser editada.'))return;
    const id=this.agenda.id;
    this.sub.add(this.api.fechar(id,this.agenda.versao).subscribe({
      next:()=>{this.carregar();this.carregarSugestao();this.abrir(id);this.aviso='Agenda fechada e liberada para consulta pelas unidades subordinadas.';},
      error:e=>this.erro=this.mensagem(e)
    }));
  }
  imprimir():void{if(this.agenda?.id)window.print();}
  private mensagem(error:unknown):string{
    const e=error as {status?:number;error?:{message?:string;error?:string}};
    const texto=e.error?.message??e.error?.error;
    if(texto)return texto;
    if(e.status===401)return 'Sessão expirada. Entre novamente no sistema.';
    if(e.status===403)return 'Você não possui permissão para salvar esta agenda.';
    if(e.status===409)return 'Conflito de numeração ou versão. Recarregue a agenda e confira os dados.';
    return `Não foi possível salvar a agenda${e.status ? ` (HTTP ${e.status})` : ''}. Confira o log do Backend.`;
  }
}
