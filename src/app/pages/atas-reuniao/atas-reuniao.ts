import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { finalize } from 'rxjs';
import { AtaDetalhe, AtaResumo, AtaReuniaoService, ChamadaAta } from '../../services/ata-reuniao.service';
import { AgendaReuniaoService, AgendaResumo, UnidadeAgenda } from '../../services/agenda-reuniao.service';
import { imprimirAtaReuniao } from './ata-impressao';

@Component({
 selector:'app-atas-reuniao',standalone:true,imports:[CommonModule,FormsModule],
 templateUrl:'./atas-reuniao.html',styleUrl:'./atas-reuniao.scss'
})
export class AtasReuniao implements OnInit {
 private readonly api=inject(AtaReuniaoService);
 private readonly agendaApi=inject(AgendaReuniaoService);
 private readonly route=inject(ActivatedRoute);
 private readonly cdr=inject(ChangeDetectorRef);
 @ViewChild('cabecalhoEditor') cabecalhoEditor?:ElementRef<HTMLElement>;
 @ViewChild('fimEditor') fimEditor?:ElementRef<HTMLElement>;
 unidadeId='';agendaId='';numeroAta:number|null=null;
 unidades:UnidadeAgenda[]=[];
 agendas:AgendaResumo[]=[];
 dataPesquisa='';
 carregandoUnidades=false;
 carregandoAgendas=false;
 private requisicaoAgendas=0;
 private readonly agendaIdDaRota:string=this.route.snapshot.queryParamMap.get('agendaId')??'';
 atas:AtaResumo[]=[];ata:AtaDetalhe|null=null;
 carregando=false;salvando=false;sobrepondo=false;erro='';aviso='';alterado=false;
 editorAtivo:'cabecalho'|'fim'='cabecalho';
 ngOnInit():void {
  this.unidadeId=this.route.snapshot.queryParamMap.get('unidadeId')??'';
  this.agendaId=this.route.snapshot.queryParamMap.get('agendaId')??'';
  const n=this.route.snapshot.queryParamMap.get('numeroAta');
  this.numeroAta=n&&/^\d+$/.test(n)?Number(n):null;
  this.carregarUnidades();
  const id=this.route.snapshot.queryParamMap.get('ataId');if(id)this.abrir(id);
 }
 get unidadeAtual():UnidadeAgenda|undefined {
  return this.unidades.find(u=>u.id===this.unidadeId);
 }
 get agendasFiltradas():AgendaResumo[] {
  return this.dataPesquisa
   ? this.agendas.filter(a=>a.dataReuniao.slice(0,10)===this.dataPesquisa)
   : this.agendas;
 }
 get agendaSelecionada():AgendaResumo|undefined {
  return this.agendas.find(a=>a.id===this.agendaId);
 }
 get podeGerar():boolean {
  return !!this.unidadeId && !!this.agendaSelecionada && !!this.unidadeAtual?.podeEditar
    && !this.carregando && !this.carregandoAgendas;
 }
 nomeCompletoUnidade(u:UnidadeAgenda):string {
  const tipo=(u.tipoNome||u.tipo||'').trim().toUpperCase();
  const nome=(u.nome||'').trim().toUpperCase();
  const completo=tipo&& !nome.startsWith(tipo+' ')?`${tipo} ${nome}`:nome;
  const municipio=[u.municipioNome,u.ufSigla].filter(Boolean).join('-');
  return [completo,u.subdivisaoLocalNome,municipio].filter(Boolean).join(' — ');
 }
 carregarUnidades():void {
  this.carregandoUnidades=true;
  this.agendaApi.unidades().pipe(finalize(()=>{
   this.carregandoUnidades=false;
   this.cdr.detectChanges();
  })).subscribe({
   next:lista=>{
    this.unidades=lista;
    if(this.unidadeId && lista.some(u=>u.id===this.unidadeId)){
     this.carregarAgendas();
     this.listar();
    }else{
     this.unidadeId='';
     this.agendaId='';
     this.agendas=[];
    }
    this.cdr.detectChanges();
   },
   error:e=>this.falha(e)
  });
 }
 selecionarUnidade():void {
  if(this.alterado && !window.confirm('Há alterações não salvas. Descartar e trocar de unidade?')){
   this.unidadeId=this.ata?.unidadeId??'';
   return;
  }
  this.ata=null;
  this.alterado=false;
  this.agendaId='';
  this.numeroAta=null;
  this.dataPesquisa='';
  this.agendas=[];
  this.atas=[];
  this.erro='';
  this.aviso='';
  ++this.requisicaoAgendas;
  if(this.unidadeId){
   this.carregarAgendas();
   this.listar();
  }
 }
 alterarDataPesquisa():void {
  if(this.agendaId && !this.agendasFiltradas.some(a=>a.id===this.agendaId)){
   this.agendaId='';
   this.numeroAta=null;
  }
  if(this.agendasFiltradas.length===1 && !this.agendaId){
   this.agendaId=this.agendasFiltradas[0].id;
   this.selecionarAgenda();
  }
 }
 carregarAgendas():void {
  const unidade=this.unidadeId;
  if(!unidade)return;
  const requisicao=++this.requisicaoAgendas;
  this.carregandoAgendas=true;
  this.agendaApi.listar(unidade).pipe(finalize(()=>{
   if(requisicao===this.requisicaoAgendas){
    this.carregandoAgendas=false;
    this.cdr.detectChanges();
   }
  })).subscribe({
   next:lista=>{
    if(requisicao!==this.requisicaoAgendas || unidade!==this.unidadeId)return;
    this.agendas=lista;
    const idRota=this.agendaIdDaRota;
    if(idRota && lista.some(a=>a.id===idRota)){
     this.agendaId=idRota;
     this.selecionarAgenda();
    }else{
     this.alterarDataPesquisa();
    }
    this.cdr.detectChanges();
   },
   error:e=>{
    if(requisicao!==this.requisicaoAgendas)return;
    this.falha(e);
   }
  });
 }
 selecionarAgenda():void {
  const agenda=this.agendaSelecionada;
  if(!agenda){
   this.numeroAta=null;
   return;
  }
  this.dataPesquisa=agenda.dataReuniao.slice(0,10);
  this.numeroAta=agenda.numeroAgenda;
  this.erro='';
 }
 /** Atualiza somente a frase padronizada da chamada, preservando o restante da ata. */
 private atualizarFraseFrequencia():boolean {
  const ata=this.ata;
  if(!ata || ata.situacao!=='RASCUNHO' || !ata.podeEditar)return false;
  const chamada=ata.chamada;
  // Sem chamada registrada, não exibir totais inventados nem apagar o texto.
  if(!chamada?.id)return false;
  const numeros=[chamada.totalPresencas,chamada.totalJustificadas,chamada.totalFaltas,
    chamada.totalVagos,chamada.totalNaoInformados];
  if(numeros.some(n=>!Number.isFinite(n) || n<0))return false;
  const ressalva=chamada.situacao==='CONCLUIDA'?'':' (dados provisórios)';
  const tipoUnidade=(this.unidades.find(u=>u.id===ata.unidadeId)?.tipo||'').toUpperCase();
  const publico=tipoUnidade==='PRAESIDIUM'?'dos oficiais e demais membros':'dos oficiais';
  const novaFrase=`Na sequência, passou-se à chamada ${publico}, registrando-se ${numeros[0]} comparecimentos (C), ${numeros[1]} justificativas (J), ${numeros[2]} faltas (F), ${numeros[3]} cargos vagos (V) e ${numeros[4]} não informados${ressalva}, conforme o quadro de frequência.`;
  // Atualiza apenas o texto padrão gerado pelo sistema (antigo ou atual).
  // Não altera frases personalizadas pelo secretário.
  const trecho=/Na sequência, passou-se à chamada dos oficiais(?: e (?:representantes|demais membros))?(?:, com \d+ presenças? registradas?(?:, até o momento)?|, registrando-se \d+ comparecimentos \(C\), \d+ justificativas \(J\), \d+ faltas \(F\), \d+ cargos vagos \(V\) e \d+ não informados(?: \(dados provisórios\))?)?, conforme o quadro de frequência\./g;
  const atualizado=ata.textoCabecalho.replace(trecho,novaFrase);
  if(atualizado===ata.textoCabecalho)return false;
  ata.textoCabecalho=atualizado;
  this.alterado=true; // O novo resumo precisa ser salvo para persistir na ata.
  // O editor usa contenteditable. Sincronize a visualização com o modelo.
  if(this.cabecalhoEditor?.nativeElement){
   this.cabecalhoEditor.nativeElement.innerHTML=atualizado;
  }
  return true;
 }
 /** Atualiza a lista e os totais da chamada na ata aberta, sem descartar a edição. */
 atualizar():void {
  if(this.carregando || this.salvando || this.sobrepondo)return;
  this.listar();
  if(!this.ata)return;
  const idAtual=this.ata.id;
  this.carregando=true;this.erro='';this.aviso='';
  this.api.obter(idAtual).pipe(finalize(()=>{
   this.carregando=false;this.cdr.detectChanges();
  })).subscribe({
   next:nova=>{
    if(this.ata?.id!==idAtual)return;
    if(this.alterado){
     // Não perder textos, números ou horários digitados e ainda não salvos.
     // Se outra sessão alterou a versão, o usuário precisa resolver o conflito.
     if(nova.versao!==this.ata.versao){
      this.erro='A ata foi modificada por outro usuário. Salve uma cópia do texto antes de recarregar a ata.';
      return;
     }
     this.ata.chamada=nova.chamada;
    }else{
     this.ata=nova;
    }
    const modificou=this.atualizarFraseFrequencia();
    this.aviso=modificou
     ? 'Totais da frequência atualizados no texto da ata (C, J, F, V e não informados). Clique em Salvar rascunho para gravar a alteração.'
     : this.ata?.chamada?.id
       ? 'Dados da frequência recarregados. O texto permanece inalterado se a frase tiver sido personalizada ou já estiver atualizada.'
       : 'Frequência ainda não cadastrada; não há totais para apresentar.';
    this.cdr.detectChanges();
   },
   error:e=>this.falha(e)
  });
 }
 get podeEditar():boolean{return !!this.ata?.podeEditar&&this.ata.situacao==='RASCUNHO';}
 listar():void {
  if(!this.unidadeId)return;
  this.api.listar(this.unidadeId).subscribe({next:r=>{this.atas=r;this.cdr.detectChanges();},error:e=>this.falha(e)});
 }
 abrir(id:string):void {
  if(this.alterado&&!window.confirm('Descartar alterações não salvas?'))return;
  this.carregando=true;this.erro='';
  this.api.obter(id).pipe(finalize(()=>{this.carregando=false;this.cdr.detectChanges();})).subscribe({
   next:ata=>{this.ata=ata;this.unidadeId=ata.unidadeId;this.agendaId=ata.agendaId;this.numeroAta=ata.numeroAta;this.dataPesquisa=ata.dataReuniao.slice(0,10);this.alterado=false;this.atualizarFraseFrequencia();this.carregarAgendas();this.listar();this.cdr.detectChanges();},
   error:e=>this.falha(e)
  });
 }
 gerar():void {
  if(!this.podeGerar)return;
  if(this.alterado&&!window.confirm('Descartar alterações não salvas?'))return;
  this.carregando=true;this.erro='';this.aviso='';
  this.api.gerar(String(this.agendaId),this.numeroAta??undefined).pipe(finalize(()=>{this.carregando=false;this.cdr.detectChanges();})).subscribe({
   next:ata=>{this.ata=ata;this.unidadeId=ata.unidadeId;this.numeroAta=ata.numeroAta;this.dataPesquisa=ata.dataReuniao.slice(0,10);this.alterado=false;const atualizado=this.atualizarFraseFrequencia();this.aviso=atualizado?`Ata nº ${ata.numeroAta} aberta com totais atualizados. Salve o rascunho.`:`Ata nº ${ata.numeroAta} disponível como ${ata.situacao}.`;this.listar();this.cdr.detectChanges();},
   error:e=>this.falha(e)
  });
 }
 /** Substitui os textos salvos pelo novo texto da agenda, após confirmação explícita. */
 sobreporAgenda():void {
  if(!this.ata||!this.podeEditar||this.salvando||this.sobrepondo)return;
  const mensagem='ATENÇÃO: os textos da abertura e da continuação/encerramento serão SUBSTITUÍDOS pelo conteúdo atual da agenda.\n\nAs correções feitas nesses textos, inclusive as ainda não salvas, serão perdidas. Os horários, o número da ata e a chamada serão preservados.\n\nDeseja realmente sobrepor os textos da ata?';
  if(!window.confirm(mensagem))return;
  this.sobrepondo=true;this.erro='';this.aviso='';
  this.api.sobreporAgenda(this.ata).pipe(finalize(()=>{
   this.sobrepondo=false;this.cdr.detectChanges();
  })).subscribe({
   next:a=>{this.ata=a;this.alterado=false;this.aviso='Textos da ata atualizados a partir da agenda. Confira a redação antes de concluir.';this.listar();this.cdr.detectChanges();},
   error:e=>this.falha(e)
  });
 }
 atualizarHtml(parte:'cabecalho'|'fim',evento:Event):void {
  if(!this.ata||!this.podeEditar)return;
  const html=(evento.target as HTMLElement).innerHTML;
  if(parte==='cabecalho')this.ata.textoCabecalho=html;else this.ata.textoFim=html;
  this.editorAtivo=parte;this.alterado=true;
 }
 selecionarEditor(parte:'cabecalho'|'fim'):void{this.editorAtivo=parte;}
 formatar(comando:'bold'|'italic'|'underline'|'insertUnorderedList'|'insertOrderedList'):void {
  if(!this.podeEditar)return;
  const editor=this.editorAtivo==='cabecalho'?this.cabecalhoEditor:this.fimEditor;
  editor?.nativeElement.focus();document.execCommand(comando,false);
  if(editor)this.atualizarHtml(this.editorAtivo,{target:editor.nativeElement} as unknown as Event);
 }
 salvar(concluir=false):void {
  if(!this.ata||!this.podeEditar||this.salvando||this.sobrepondo)return;
  if(!this.ata.horaInicio){this.erro='Informe a hora em que a reunião começou.';return;}
  if(concluir&&!this.ata.horaFim){this.erro='Informe a hora em que a reunião terminou antes de concluir a ata.';return;}
  if(concluir&&!window.confirm('Concluir a ata? Após a conclusão, ela não poderá mais ser editada.'))return;
  this.salvando=true;this.erro='';
  this.api.salvar(this.ata,concluir).pipe(finalize(()=>{this.salvando=false;this.cdr.detectChanges();})).subscribe({
   next:a=>{this.ata=a;this.alterado=false;this.aviso=concluir?'Ata concluída e chamada preservada.':'Rascunho salvo.';this.listar();this.cdr.detectChanges();},
   error:e=>this.falha(e)
  });
 }
 chamadaExibida():ChamadaAta|null{
  if(!this.ata)return null;
  if(this.ata.situacao==='CONCLUIDA'&&this.ata.chamadaHtmlFechamento){
   try{return JSON.parse(this.ata.chamadaHtmlFechamento) as ChamadaAta;}catch{return this.ata.chamada;}
  }
  return this.ata.chamada;
 }
 /** Prévia visual do rascunho, mesmo sem chamada. Não conclui nem grava a ata. */
 imprimirPrevia():void {
  if(!this.ata)return;
  imprimirAtaReuniao(this.ata,this.chamadaExibida(),true,this.unidades.find(u=>u.id===this.ata?.unidadeId)?.tipo);
 }
 imprimir():void{
  if(!this.ata)return;
  if(this.ata.situacao!=='CONCLUIDA' || this.chamadaExibida()?.situacao!=='CONCLUIDA'){
   this.erro='Para imprimir a ata definitiva, conclua primeiro a chamada da frequência e a própria ata.';
   return;
  }
  imprimirAtaReuniao(this.ata,this.chamadaExibida(),false,this.unidades.find(u=>u.id===this.ata?.unidadeId)?.tipo);
 }
 private falha(e:unknown):void{const x=e as {error?:{message?:string};message?:string};this.erro=x?.error?.message??x?.message??'Não foi possível concluir a operação.';this.cdr.detectChanges();}
}
