import {CommonModule} from '@angular/common';
import {ChangeDetectorRef,Component,OnInit,inject} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {forkJoin} from 'rxjs';
import {TesourariaService,CatalogosTesouraria,UnidadeTesouraria,ReuniaoTesouraria,LancamentoTesouraria,SaldoImplantacaoTesouraria,FonteTesouraria,FornecedorTesouraria} from '../../services/tesouraria.service';

const hoje=()=>new Date().toLocaleDateString('en-CA');
@Component({selector:'app-tesouraria',standalone:true,imports:[CommonModule,FormsModule],templateUrl:'./tesouraria.html',styleUrl:'./tesouraria.scss'})
export class Tesouraria implements OnInit {
  private api=inject(TesourariaService);
  private cd=inject(ChangeDetectorRef);
  unidades:UnidadeTesouraria[]=[];
  unidadeId='';
  reunioes:ReuniaoTesouraria[]=[]; reuniaoId=''; lancamentos:LancamentoTesouraria[]=[];
  catalogos:CatalogosTesouraria={contas:[],categorias:[],contrapartes:[],unidades:[]};
  carregando=false; salvando=false; imprimindo=false; erro=''; aviso='';
  mostrarReuniao=false; mostrarLancamento=false; mostrarConta=false; mostrarSaldoImplantacao=false;
  mostrarFonte=false; fontes:FonteTesouraria[]=[]; salvandoFonte=false;
  fonteEditandoId=''; fonteNome=''; erroFonte='';
  fornecedores:FornecedorTesouraria[]=[];
  mostrarFornecedor=false; salvandoFornecedor=false; erroFornecedor=''; fornecedorEditandoId='';
  fornecedorSelecionadoId='';
  fornecedorForm={nome:'',nomeFantasia:'',cpfCnpj:'',tipo:'EMPRESA',categoriaServico:'',telefone:'',email:'',observacao:''};
  saldoImplantacao:SaldoImplantacaoTesouraria|null=null;
  carregandoSaldoImplantacao=false;
  erroSaldoImplantacao='';
  formSaldoImplantacao={dataReferencia:'',saldoAnterior:'',observacao:''};
  dataReuniao=hoje(); observacaoReuniao='';
  conta={nome:'Caixa',tipo:'CAIXA',dataSaldoInicial:hoje(),saldoInicial:'0',bancoNome:'',agencia:'',contaNumero:''};
  form={dataLancamento:hoje(),tipo:'RECEITA',contaId:'',categoriaId:'',contraparteId:'',origem:'CADASTRADA',unidadeRelacionadaId:'',nomeExterno:'',valor:'',finalidade:'',formaPagamento:'DINHEIRO',observacao:''};
  lancamentoEditandoId = '';
  contraparteEdicaoNome = '';
  get emEdicaoLancamento(): boolean { return !!this.lancamentoEditandoId; }
  editarLancamento(item: LancamentoTesouraria): void {
    if (!this.podeSalvarLancamento || this.salvando) return;
    this.lancamentoEditandoId = item.id;
    this.contraparteEdicaoNome = item.contraparte;
    this.form.dataLancamento = String(item.data).slice(0, 10);
    this.form.tipo = item.tipo;
    this.form.contaId = item.contaId;
    this.form.categoriaId = item.categoriaId;
    this.form.valor = String(item.valor).replace('.', ',');
    this.form.finalidade = item.finalidade;
    this.form.formaPagamento = item.formaPagamento ?? 'DINHEIRO';
    this.form.observacao = item.observacao ?? '';
    this.finalidadeAutomaticaAnterior = '';
    this.mostrarLancamento = true;
    this.erro = '';
    this.cd.markForCheck();
  }
  cancelarEdicaoLancamento(): void {
    this.lancamentoEditandoId = '';
    this.contraparteEdicaoNome = '';
    this.mostrarLancamento = false;
    this.erro = '';
  }
  excluirLancamento(item: LancamentoTesouraria): void {
    if (!this.podeSalvarLancamento || this.salvando) return;
    const motivo = prompt(`Informe o motivo do cancelamento do lançamento ${item.id} (${this.moeda(item.valor)}):`);
    if (motivo === null) return;
    if (!motivo.trim()) { this.erro = 'Informe o motivo do cancelamento.'; this.cd.markForCheck(); return; }
    if (!confirm(`Cancelar o lançamento ${item.id}? O valor será retirado dos totais da reunião e o histórico será preservado.`)) return;
    const unidadeId = this.unidadeId;
    const reuniaoId = this.reuniaoId;
    this.salvando = true;
    this.erro = '';
    this.api.cancelarLancamento(item.id, { unidadeId, reuniaoId, motivo: motivo.trim() }).subscribe({
      next: () => {
        this.salvando = false;
        this.aviso = 'Lançamento cancelado; os totais serão recalculados.';
        if (this.lancamentoEditandoId === item.id) this.cancelarEdicaoLancamento();
        this.carregarReunioes();
        this.cd.markForCheck();
      },
      error: e => { this.salvando = false; this.falha(e); }
    });
  }

  get podeCadastrarSaldoInicial(){
    return this.gestor && !!this.saldoImplantacao && !this.saldoImplantacao.registro &&
      !this.saldoImplantacao.possuiReuniaoFechada && Number(this.saldoImplantacao.saldoInicialContas)===0;
  }
  get motivoBloqueioSaldo():string {
    if(!this.gestor)return 'Somente usuários com perfil GESTOR podem cadastrar o saldo anterior.';
    if(!this.saldoImplantacao)return '';
    if(this.saldoImplantacao.possuiReuniaoFechada)return 'Já existem reuniões fechadas. O saldo de partida não pode ser alterado diretamente; solicite regularização administrativa auditada.';
    if(Number(this.saldoImplantacao.saldoInicialContas)!==0)return 'Já existe saldo inicial registrado nas contas financeiras desta unidade. Não é possível somar outro saldo anterior, pois isso duplicaria o valor.';
    return '';
  }
  get unidade(){return this.unidades.find(u=>u.id===this.unidadeId);}
  get podeLancar(){return ['LANCAMENTO','GESTOR'].includes(this.unidade?.perfil??'');}
  get gestor(){return this.unidade?.perfil==='GESTOR';}
  get reuniao(){return this.reunioes.find(r=>r.id===this.reuniaoId);}
  get categorias(){return this.catalogos.categorias.filter(x=>x.tipo===this.form.tipo);}
  /** Último preenchimento automático, para preservar o que foi editado manualmente. */
  private finalidadeAutomaticaAnterior = '';

  /**
   * A fonte já cadastrada tem prioridade sobre a categoria na sugestão da
   * finalidade. Para as outras origens, mantém o comportamento anterior.
   */
  private sugestaoFinalidade(): string {
    if (!this.emEdicaoLancamento && this.form.origem === 'CADASTRADA' && this.form.contraparteId) {
      const fonte = this.catalogos.contrapartes.find(item => item.id === this.form.contraparteId);
      if (fonte?.nome?.trim()) return fonte.nome.trim();
    }
    const categoria = this.categorias.find(item => item.id === this.form.categoriaId);
    return categoria?.nome?.trim() ?? '';
  }

  private atualizarFinalidadeAutomatica(forcar = false): void {
    const finalidadeAtual = this.form.finalidade.trim();
    if (forcar || !finalidadeAtual || finalidadeAtual === this.finalidadeAutomaticaAnterior) {
      const sugestao = this.sugestaoFinalidade();
      this.form.finalidade = sugestao;
      this.finalidadeAutomaticaAnterior = sugestao;
    }
  }

  aoTrocarCategoria(): void {
    this.atualizarFinalidadeAutomatica();
  }

  /** Copia o nome da fonte selecionada para Finalidade, sem impedir edição posterior. */
  aoTrocarFonteCadastrada(): void {
    this.atualizarFinalidadeAutomatica(true);
  }

  aoTrocarOrigem(): void {
    this.atualizarFinalidadeAutomatica();
  }

  aoTrocarTipoLancamento(): void {
    this.form.categoriaId = '';
    this.aoTrocarCategoria();
  }

  /**
   * Entrada monetária brasileira deliberadamente sem ponto de milhar:
   * 1800,00 é válido; 1.800,00, 1.800 e valores zerados são recusados.
   * O Backend recebe exclusivamente o decimal canônico 1800.00.
   */
  get valorLancamentoValido(): boolean {
    const valor = String(this.form.valor ?? '').trim();
    return /^\d{1,13}(?:,\d{1,2})?$/.test(valor) &&
      Number(valor.replace(',', '.')) > 0;
  }

  get valorLancamentoNormalizado(): string {
    return String(this.form.valor ?? '').trim().replace(',', '.');
  }

  get finalidadeLancamentoValida(): boolean {
    const finalidade = this.form.finalidade.trim();
    return finalidade.length > 0 && finalidade.length <= 3000;
  }
  get podeSalvarLancamento(){return this.podeLancar && this.reuniao?.status==='ABERTA';}
  // Data do movimento pode ser de qualquer mes anterior; somente a data da reuniao e o limite superior.
  get dataMaximaLancamento(): string { return this.reuniao?.dataReuniao?.slice(0,10) ?? ''; }
  get dataLancamentoValida(): boolean {
    const dia = this.form.dataLancamento;
    return !!this.reuniao && /^\d{4}-\d{2}-\d{2}$/.test(dia) &&
      dia <= this.dataMaximaLancamento;
  }
  selecionarReuniao(reuniaoId: string): void {
    if (this.reuniaoId !== reuniaoId) {
      this.reuniaoId = reuniaoId;
      this.mostrarLancamento = false;
      this.lancamentoEditandoId = '';
      this.contraparteEdicaoNome = '';
      this.erro = '';
    }
    this.form.dataLancamento = this.dataMaximaLancamento;
    this.carregarLancamentos();
  }
  alternarFormularioLancamento(): void {
    if (!this.podeSalvarLancamento) return;
    this.mostrarLancamento = !this.mostrarLancamento;
    this.lancamentoEditandoId = '';
    this.contraparteEdicaoNome = '';
    if (this.mostrarLancamento) {
      this.form.dataLancamento = this.dataMaximaLancamento;
      this.erro = '';
    }
  }
  moeda(v:string|number|null|undefined){return (Number(v)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});}
  private falha(e:unknown){const er=e as {error?:{message?:string};message?:string};this.erro=er?.error?.message||er?.message||'Falha ao consultar dados da Tesouraria.';this.cd.markForCheck();}
  ngOnInit(){this.carregando=true;this.api.unidades().subscribe({next:ls=>{this.unidades=ls;this.carregando=false; if(ls.length){this.unidadeId=ls[0].id;this.trocarUnidade();}this.cd.markForCheck();},error:e=>{this.carregando=false;this.falha(e);}});}
  trocarUnidade(){this.erro='';this.aviso='';this.reuniaoId='';this.reunioes=[];this.lancamentos=[];this.saldoImplantacao=null;this.mostrarSaldoImplantacao=false;this.erroSaldoImplantacao='';this.carregandoSaldoImplantacao=false;this.mostrarFonte=false;this.fonteEditandoId='';this.fonteNome='';this.fontes=[];this.fornecedores=[];this.fornecedorSelecionadoId='';this.mostrarFornecedor=false;this.fornecedorEditandoId='';this.erroFornecedor='';if(!this.unidadeId)return;
    this.carregarFontes();
    this.carregarFornecedores();
    this.carregarSaldoImplantacao();
    this.api.catalogos(this.unidadeId).subscribe({next:c=>{this.catalogos=c;this.cd.markForCheck();},error:e=>this.falha(e)});
    this.carregarReunioes();
  }
  carregarFontes(): void {
    const unidade=this.unidadeId;
    if(!unidade)return;
    this.api.fontes(unidade).subscribe({
      next:ls=>{if(unidade===this.unidadeId){this.fontes=ls;this.cd.markForCheck();}},
      error:e=>{if(unidade===this.unidadeId){const er=e as {error?:{message?:string}};this.erroFonte=er.error?.message||'Não foi possível consultar as fontes cadastradas.';this.cd.markForCheck();}}
    });
  }
  abrirCadastroFonte(): void {
    if(!this.podeLancar)return;
    this.fonteEditandoId='';this.fonteNome='';this.erroFonte='';
    this.mostrarFonte=!this.mostrarFonte;
  }
  editarFonte(fonte:FonteTesouraria): void {
    if(!this.podeLancar)return;
    this.fonteEditandoId=fonte.id;this.fonteNome=fonte.nome;
    this.erroFonte='';this.mostrarFonte=true;
  }
  salvarFonte(): void {
    if(!this.podeLancar||this.salvandoFonte)return;
    const nome=this.fonteNome.trim();
    if(!nome||nome.length>200){this.erroFonte='Informe o nome da fonte com até 200 caracteres.';return;}
    this.salvandoFonte=true;this.erroFonte='';
    const unidadeId=this.unidadeId;
    const body={unidadeId,fontePagadoraRecebedora:nome};
    const requisicao=this.fonteEditandoId
      ? this.api.atualizarFonte(this.fonteEditandoId,body)
      : this.api.criarFonte(body);
    requisicao.subscribe({
      next:fonte=>{
        this.salvandoFonte=false;
        if(unidadeId!==this.unidadeId)return;
        this.mostrarFonte=false;this.fonteEditandoId='';this.fonteNome='';
        this.form.origem='CADASTRADA';this.form.contraparteId=fonte.contraparteId;
        this.aviso='Fonte pagadora/recebedora salva com sucesso.';
        this.api.catalogos(unidadeId).subscribe({next:c=>{if(unidadeId===this.unidadeId){this.catalogos=c;this.aoTrocarFonteCadastrada();this.cd.markForCheck();}},error:e=>this.falha(e)});
        this.carregarFontes();this.cd.markForCheck();
      },
      error:e=>{
        this.salvandoFonte=false;
        const er=e as {error?:{message?:string};message?:string};
        this.erroFonte=er.error?.message||er.message||'Não foi possível salvar a fonte.';
        this.cd.markForCheck();
      }
    });
  }
  carregarFornecedores(): void {
    const unidade=this.unidadeId;
    if(!unidade)return;
    this.api.fornecedores(unidade).subscribe({
      next:lista=>{if(unidade===this.unidadeId){this.fornecedores=lista;this.cd.markForCheck();}},
      error:e=>{if(unidade===this.unidadeId){const er=e as {error?:{message?:string}};
        this.erroFornecedor=er.error?.message||'Não foi possível consultar os fornecedores.';this.cd.markForCheck();}}
    });
  }
  novoFornecedor(): void {
    if(!this.podeLancar)return;
    this.fornecedorEditandoId='';this.erroFornecedor='';
    this.fornecedorForm={nome:'',nomeFantasia:'',cpfCnpj:'',tipo:'EMPRESA',categoriaServico:'',telefone:'',email:'',observacao:''};
    this.mostrarFornecedor=true;
  }
  editarFornecedor(f:FornecedorTesouraria):void {
    if(!this.podeLancar)return;
    this.fornecedorEditandoId=f.id;
    this.fornecedorForm={nome:f.nome,nomeFantasia:f.nomeFantasia??'',cpfCnpj:f.cpfCnpj??'',
      tipo:f.tipo,categoriaServico:f.categoriaServico??'',telefone:f.telefone??'',
      email:f.email??'',observacao:f.observacao??''};
    this.erroFornecedor='';this.mostrarFornecedor=true;
  }
  editarFornecedorSelecionado():void {
    const fornecedor=this.fornecedores.find(f=>f.id===this.fornecedorSelecionadoId);
    if(fornecedor)this.editarFornecedor(fornecedor);
  }
  salvarFornecedor():void {
    if(!this.podeLancar||this.salvandoFornecedor)return;
    const nome=this.fornecedorForm.nome.trim();
    if(!nome||nome.length>200){this.erroFornecedor='Informe o nome do fornecedor com até 200 caracteres.';return;}
    this.salvandoFornecedor=true;this.erroFornecedor='';
    const unidadeId=this.unidadeId;
    const body={...this.fornecedorForm,unidadeId};
    const requisicao=this.fornecedorEditandoId
      ?this.api.atualizarFornecedor(this.fornecedorEditandoId,body)
      :this.api.criarFornecedor(body);
    requisicao.subscribe({
      next:fornecedor=>{
        this.salvandoFornecedor=false;
        if(unidadeId!==this.unidadeId)return;
        this.mostrarFornecedor=false;this.fornecedorEditandoId='';
        this.form.origem='FORNECEDOR';this.fornecedorSelecionadoId=fornecedor.id;
        this.aviso='Fornecedor salvo e selecionado para o lançamento.';
        this.carregarFornecedores();this.cd.markForCheck();
      },
      error:e=>{this.salvandoFornecedor=false;const er=e as {error?:{message?:string};message?:string};
        this.erroFornecedor=er.error?.message||er.message||'Não foi possível salvar o fornecedor.';
        this.cd.markForCheck();}
    });
  }
  carregarSaldoImplantacao(){
    const u=this.unidadeId;
    if(!u)return;
    this.carregandoSaldoImplantacao=true;
    this.erroSaldoImplantacao='';
    this.cd.markForCheck();
    this.api.saldoImplantacao(u).subscribe({
      next:info=>{
        if(u!==this.unidadeId)return;
        this.saldoImplantacao=info;
        this.carregandoSaldoImplantacao=false;
        this.cd.markForCheck();
      },
      error:e=>{
        if(u!==this.unidadeId)return;
        this.carregandoSaldoImplantacao=false;
        const resposta=e as {status?:number;error?:{message?:string};message?:string};
        this.erroSaldoImplantacao=resposta.status===404
          ? 'A rota de saldo anterior não foi encontrada. Confira se o Backend atualizado está em execução.'
          : resposta.status===500
            ? 'Falha na consulta do saldo anterior. Confirme se a migration 20261125_001_tesouraria_saldo_implantacao.sql foi executada e verifique o log do Backend.'
            : (resposta.error?.message || resposta.message || 'Não foi possível consultar o saldo anterior.');
        this.cd.markForCheck();
      }
    });
  }
  abrirSaldoImplantacao(){
    if(!this.podeCadastrarSaldoInicial)return;
    this.mostrarSaldoImplantacao=!this.mostrarSaldoImplantacao;
    if(this.mostrarSaldoImplantacao && !this.formSaldoImplantacao.dataReferencia && this.saldoImplantacao?.primeiraDataReuniao){
      // A data anterior é informada pelo tesoureiro. Não presumir a periodicidade.
      this.formSaldoImplantacao.dataReferencia='';
    }
  }
  salvarSaldoImplantacao(){
    if(!this.podeCadastrarSaldoInicial || this.salvando)return;
    const info=this.saldoImplantacao;
    if(!this.formSaldoImplantacao.dataReferencia ||
       (info?.primeiraDataReuniao && this.formSaldoImplantacao.dataReferencia >= info.primeiraDataReuniao)){
      this.erro='A data da última reunião anterior deve ser anterior à primeira reunião registrada.';
      this.cd.markForCheck();
      return;
    }
    if(!/^\d+(\.\d{1,2})?$/.test(String(this.formSaldoImplantacao.saldoAnterior))){
      this.erro='Informe o saldo anterior em reais (zero ou valor positivo).';
      this.cd.markForCheck();
      return;
    }
    if(!confirm('Confirmar este saldo anterior como ponto de partida? O registro ficará bloqueado após salvar.'))return;
    this.salvando=true;this.erro='';
    this.api.criarSaldoImplantacao({...this.formSaldoImplantacao,unidadeId:this.unidadeId}).subscribe({
      next:()=>{this.salvando=false;this.mostrarSaldoImplantacao=false;this.aviso='Saldo anterior registrado como ponto de partida.';this.carregarSaldoImplantacao();this.carregarReunioes();this.cd.markForCheck();},
      error:e=>{this.salvando=false;this.falha(e);}
    });
  }
  carregarReunioes(){if(!this.unidadeId)return;const u=this.unidadeId;this.carregando=true;this.api.reunioes(u).subscribe({next:rs=>{
    if(u!==this.unidadeId)return;this.reunioes=rs;this.carregando=false;
    if(!rs.some(r=>r.id===this.reuniaoId)) { this.reuniaoId=rs[0]?.id??''; this.mostrarLancamento=false; }
    if (this.reuniao) this.form.dataLancamento=this.dataMaximaLancamento;
    this.carregarLancamentos();this.cd.markForCheck();},error:e=>{this.carregando=false;this.falha(e);}});}
  carregarLancamentos(){if(!this.reuniaoId){this.lancamentos=[];return;}
    const id=this.reuniaoId;this.api.lancamentos(this.unidadeId,id).subscribe({next:ls=>{if(this.reuniaoId===id)this.lancamentos=ls;this.cd.markForCheck();},error:e=>this.falha(e)});}
  salvarReuniao(){if(!this.podeLancar||this.salvando)return;this.salvando=true;this.erro='';this.api.criarReuniao({unidadeId:this.unidadeId,dataReuniao:this.dataReuniao,observacao:this.observacaoReuniao}).subscribe({next:()=>{this.salvando=false;this.mostrarReuniao=false;this.carregarReunioes();},error:e=>{this.salvando=false;this.falha(e);}});}
  salvarConta(){if(!this.gestor||this.salvando)return;this.salvando=true;this.api.criarConta({...this.conta,unidadeId:this.unidadeId}).subscribe({next:()=>{this.salvando=false;this.mostrarConta=false;this.trocarUnidade();},error:e=>{this.salvando=false;this.falha(e);}});}
  salvarLancamento(){
    if(!this.podeSalvarLancamento||this.salvando)return;
    if (!this.dataLancamentoValida) {
      this.erro = `A data do movimento deve ser igual ou anterior à reunião de ${this.dataMaximaLancamento.split('-').reverse().join('/')}. Datas de meses anteriores são permitidas.`;
      this.cd.markForCheck();
      return;
    }
    if (!this.valorLancamentoValido) {
      this.erro = 'Valor inválido. Informe somente números e, se necessário, vírgula para centavos. Exemplo: 1800,00 (sem ponto de milhar).';
      this.cd.markForCheck();
      return;
    }
    if(!this.emEdicaoLancamento && this.form.origem==='FORNECEDOR'&&!this.fornecedores.some(f=>f.id===this.fornecedorSelecionadoId)){
      this.erro='Selecione um fornecedor externo válido.';this.cd.markForCheck();return;
    }
    // Caso a categoria tenha sido selecionada antes desta atualização,
    // tenta completar a finalidade sem substituir texto personalizado.
    if (!this.finalidadeLancamentoValida) this.aoTrocarCategoria();
    if (!this.finalidadeLancamentoValida) {
      this.erro = 'Informe a finalidade do lançamento (máximo de 3000 caracteres).';
      this.cd.markForCheck();
      return;
    }
    this.salvando=true;this.erro='';
    if (this.emEdicaoLancamento) {
      const payload = {
        unidadeId: this.unidadeId,
        reuniaoId: this.reuniaoId,
        dataLancamento: this.form.dataLancamento,
        tipo: this.form.tipo,
        contaId: this.form.contaId,
        categoriaId: this.form.categoriaId,
        valor: this.valorLancamentoNormalizado,
        finalidade: this.form.finalidade.trim(),
        formaPagamento: this.form.formaPagamento,
        observacao: this.form.observacao
      };
      this.api.atualizarLancamento(this.lancamentoEditandoId, payload).subscribe({
        next: () => {
          this.salvando = false;
          this.cancelarEdicaoLancamento();
          this.aviso = 'Lançamento atualizado; os totais foram recalculados.';
          this.carregarReunioes();
          this.cd.markForCheck();
        },
        error: e => { this.salvando = false; this.falha(e); }
      });
      return;
    }
    const b:Record<string,unknown>={...this.form,valor:this.valorLancamentoNormalizado,finalidade:this.form.finalidade.trim(),unidadeId:this.unidadeId,reuniaoId:this.reuniaoId,
      contraparteId:this.form.origem==='CADASTRADA'?this.form.contraparteId:this.form.origem==='FORNECEDOR'?this.fornecedores.find(f=>f.id===this.fornecedorSelecionadoId)?.contraparteId??null:null,
      unidadeRelacionadaId:this.form.origem==='UNIDADE'?this.form.unidadeRelacionadaId:null,
      nomeExterno:this.form.origem==='EXTERNA'?this.form.nomeExterno:null};
    this.api.criarLancamento(b).subscribe({next:()=>{this.salvando=false;this.mostrarLancamento=false;this.form.valor='';this.form.finalidade='';this.finalidadeAutomaticaAnterior='';this.aoTrocarCategoria();this.carregarReunioes();},error:e=>{this.salvando=false;this.falha(e);}});
  }

  /**
   * Relatorio da reuniao selecionada. O saldo inicial vem da view oficial
   * do Backend, que ja incorpora a implantacao/historico da unidade.
   * NUNCA incluir o saldo anterior novamente no total de receitas do periodo.
   */
  imprimirRelatorio(): void {
    const unidadeId = this.unidadeId;
    const reuniaoId = this.reuniaoId;
    const unidade = this.unidade;
    if (!unidadeId || !reuniaoId || !unidade || this.imprimindo) return;

    // A janela precisa ser aberta diretamente pelo clique (bloqueio de pop-ups).
    const janela = window.open('about:blank', '_blank');
    if (!janela) {
      this.erro = 'O navegador bloqueou a impressão. Autorize pop-ups deste site e tente novamente.';
      this.cd.markForCheck();
      return;
    }

    this.imprimindo = true;
    this.erro = '';
    janela.document.open();
    janela.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Preparando relatório</title></head><body style="font-family:Arial,sans-serif;padding:30px;color:#24314b">Consultando os lançamentos e conferindo os saldos da reunião...</body></html>');
    janela.document.close();

    // Nova consulta evita imprimir um estado de tela desatualizado.
    forkJoin({
      reunioes: this.api.reunioes(unidadeId),
      lancamentos: this.api.lancamentos(unidadeId, reuniaoId),
      catalogos: this.api.catalogos(unidadeId)
    }).subscribe({
      next: dados => {
        try {
          const reuniao = dados.reunioes.find(item => item.id === reuniaoId);
          if (!reuniao) throw new Error('A reunião selecionada não foi encontrada.');

          const centavos = (valor: string | number | null | undefined): number => {
            const texto = String(valor ?? '0');
            if (!/^-?\d{1,13}(?:\.\d{1,2})?$/.test(texto)) {
              throw new Error('A API retornou um valor monetário inválido.');
            }
            const negativo = texto.startsWith('-');
            const [inteiro, decimal = ''] = (negativo ? texto.slice(1) : texto).split('.');
            const total = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
            if (!Number.isSafeInteger(total)) throw new Error('Valor monetário acima do limite de precisão.');
            return negativo ? -total : total;
          };
          const moedaCentavos = (valor: number): string => (valor / 100).toLocaleString('pt-BR', {
            style: 'currency', currency: 'BRL', minimumFractionDigits: 2
          });
          const escapar = (valor: unknown): string => String(valor ?? '').replace(
            /[&<>"']/g,
            caractere => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[caractere] ?? caractere)
          );
          const dataBR = (valor: string): string => {
            const correspondencia = String(valor ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
            return correspondencia ? `${correspondencia[3]}/${correspondencia[2]}/${correspondencia[1]}` : 'Data não informada';
          };

          const confirmados = dados.lancamentos.filter(item => item.situacao === 'CONFIRMADO');
          const receitas = confirmados.filter(item => item.tipo === 'RECEITA');
          const despesas = confirmados.filter(item => item.tipo === 'DESPESA');
          const totalReceitas = receitas.reduce((soma, item) => soma + centavos(item.valor), 0);
          const totalDespesas = despesas.reduce((soma, item) => soma + centavos(item.valor), 0);
          const saldoAnterior = centavos(reuniao.saldoInicial);
          const totalDisponivel = saldoAnterior + totalReceitas;
          const saldoFinal = totalDisponivel - totalDespesas;

          // Evita emitir demonstrativo incompleto: a rota de lancamentos tem
          // limite no servidor. Os totais devem coincidir com a view oficial.
          if (totalReceitas !== centavos(reuniao.totalReceitas) ||
              totalDespesas !== centavos(reuniao.totalDespesas) ||
              saldoFinal !== centavos(reuniao.saldoFinal) ||
              (Number(reuniao.quantidadeLancamentos) !== confirmados.length)) {
            throw new Error('Não foi possível conferir todos os lançamentos com os totais oficiais da reunião. A impressão foi suspensa para evitar um relatório financeiro incompleto.');
          }

          const categorias = dados.catalogos.categorias;
          const linhasAgrupadas = (itens: typeof confirmados, tipo: 'RECEITA' | 'DESPESA'): string => {
            const grupos = new Map<string, { titulo: string; itens: typeof confirmados; ordem: number }>();
            itens.forEach(item => {
              const indice = categorias.findIndex(cat => cat.id === item.categoriaId);
              const categoria = indice >= 0 ? categorias[indice] : undefined;
              const titulo = categoria?.grupo && categoria.grupo !== categoria.nome
                ? `${categoria.grupo} — ${categoria.nome}`
                : (categoria?.nome || item.categoria || 'Sem categoria');
              const chave = `${item.categoriaId}:${titulo}`;
              if (!grupos.has(chave)) grupos.set(chave, { titulo, itens: [], ordem: indice < 0 ? 999999 : indice });
              grupos.get(chave)!.itens.push(item);
            });
            return Array.from(grupos.values()).sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, 'pt-BR'))
              .map(grupo => {
                const linhas = grupo.itens.map(item => {
                  const fonte = String(item.contraparte ?? '').trim();
                  const finalidade = String(item.finalidade ?? '').trim();
                  const descricao = finalidade && finalidade.toLocaleLowerCase('pt-BR') !== fonte.toLocaleLowerCase('pt-BR')
                    ? `${fonte || finalidade} — ${finalidade}` : (fonte || finalidade || 'Sem descrição');
                  return `<tr><td class="data">${escapar(dataBR(item.data))}</td><td>${escapar(descricao)}</td><td class="valor">${escapar(moedaCentavos(centavos(item.valor)))}</td></tr>`;
                }).join('');
                const subtotal = grupo.itens.reduce((soma, item) => soma + centavos(item.valor), 0);
                return `<tr class="cabecalho-grupo ${tipo === 'RECEITA' ? 'verde' : 'vermelho'}"><td colspan="2">${escapar(grupo.titulo)}</td><td class="valor">${escapar(moedaCentavos(subtotal))}</td></tr>${linhas}`;
              }).join('');
          };

          // Distribuição dos movimentos da reunião por conta. Não presume
          // que o saldo anterior geral pertence a banco/caixa específicos.
          const movimentacoes = new Map<string, { nome: string; receitas: number; despesas: number }>();
          confirmados.forEach(item => {
            const chave = item.contaId || item.conta;
            if (!movimentacoes.has(chave)) movimentacoes.set(chave, { nome: item.conta || 'Conta não informada', receitas: 0, despesas: 0 });
            const grupo = movimentacoes.get(chave)!;
            if (item.tipo === 'RECEITA') grupo.receitas += centavos(item.valor);
            else if (item.tipo === 'DESPESA') grupo.despesas += centavos(item.valor);
          });
          const contasHtml = Array.from(movimentacoes.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
            .map(conta => `<tr><td>${escapar(conta.nome)}</td><td class="valor">${escapar(moedaCentavos(conta.receitas))}</td><td class="valor">${escapar(moedaCentavos(conta.despesas))}</td><td class="valor">${escapar(moedaCentavos(conta.receitas - conta.despesas))}</td></tr>`).join('');
          const tipo = String(unidade.tipo ?? '').trim();
          const nomeUnidade = String(unidade.nome ?? '').trim();
          const nomeCompleto = tipo && !nomeUnidade.toLocaleUpperCase('pt-BR').startsWith(tipo.toLocaleUpperCase('pt-BR') + ' ')
            ? `${tipo} ${nomeUnidade}` : nomeUnidade;
          const emissao = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
          const reuniaoAberta = reuniao.status !== 'FECHADA';
          // Caminho publico respeita o base href do Angular.
          const vexillumSrc = new URL('relatorios/Vexillum_Legionis.jpg', document.baseURI).href;
          const relatorio = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tesouraria - ${escapar(nomeCompleto)} - ${escapar(dataBR(reuniao.dataReuniao))}</title>
<style>
@page { size: A4 portrait; margin: 11mm 12mm 12mm; }
* { box-sizing: border-box; }
html, body { padding:0; margin:0; }
body { font-family: Arial, Helvetica, sans-serif; color:#17263b; font-size:10px; background:#edf1f5; }
.barra { display:flex; justify-content:space-between; gap:12px; align-items:center; background:#132d4b; color:#fff; padding:13px 18px; }
.barra button { border:0; border-radius:5px; color:#102e4b; background:#fff; padding:10px 14px; font-weight:700; cursor:pointer; }
.folha { background:#fff; width:210mm; padding:11mm 12mm; margin:12px auto; box-shadow:0 5px 20px #132d4b20; }
.marca { font-size:9px; color:#55728b; letter-spacing:1px; text-transform:uppercase; font-weight:700; }
/* Cabeçalho institucional compacto no mesmo padrão do Dashboard. */
.cabecalho-vexillum { position:relative; min-height:18mm; display:flex; align-items:center; justify-content:center; padding:1.5mm 39mm 2mm; margin-bottom:8px; text-align:center; border-bottom:2px solid #0b90bf; break-inside:avoid; page-break-inside:avoid; }
.cabecalho-vexillum .vexillum-relatorio { position:absolute; top:1mm; left:0; height:16mm; width:auto; max-width:11mm; object-fit:contain; }
.cabecalho-vexillum .cabecalho-centro { width:100%; text-align:center; }
.cabecalho-vexillum .marca { font-size:9px; letter-spacing:.7px; }
.cabecalho-vexillum h1 { margin:2px 0 1px; font-size:14px; line-height:1.18; color:#0b3a59; }
.cabecalho-vexillum .subtitulo { margin:0; font-size:9px; line-height:1.2; font-weight:700; color:#52687b; }
.cabecalho-vexillum .cabecalho-meta { position:absolute; right:0; top:2mm; width:36mm; text-align:right; color:#52687b; font-size:8px; line-height:1.4; }
.cabecalho-vexillum .cabecalho-meta span { display:block; }
.resumo { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; margin-bottom:12px; }
.indicador { border:1px solid #d5dfe9; border-top:3px solid #0b7e52; padding:7px 6px; }
.indicador.abertura { border-color:#d5dfe9; border-top-color:#0b8dbb; }
.indicador.despesa { border-top-color:#d32935; }
.indicador.final { border-top-color:#b08a18; background:#fffaf0; }
.indicador span { display:block; font-size:8px; color:#506477; }
.indicador strong { display:block; margin-top:4px; white-space:nowrap; font-size:12px; }
section { margin-top:13px; }
h2 { font-size:11px; margin:0 0 6px; color:#17334f; text-transform:uppercase; break-after:avoid; }
table { border-collapse:collapse; width:100%; font-size:9.5px; }
tr { break-inside:avoid; page-break-inside:avoid; }
thead { display:table-header-group; }
th, td { border:1px solid #697989; padding:4px 6px; vertical-align:top; }
th { background:#e7edf3; font-weight:700; text-align:left; }
.data { width:22mm; white-space:nowrap; }
.valor { text-align:right; width:31mm; white-space:nowrap; }
.cabecalho-grupo { font-weight:700; break-after:avoid; page-break-after:avoid; }
.cabecalho-grupo.verde { background:#15b56b; color:#082b19; }
.cabecalho-grupo.vermelho { background:#f5ced1; color:#872532; }
.secao-titulo { font-size:11px; font-weight:700; text-transform:uppercase; }
.secao-titulo.verde { background:#0bb55a; }
.secao-titulo.vermelho { background:#f34949; color:#fff; }
.linha-total { font-weight:700; background:#e9f7ee; }
.linha-total.despesas { background:#ffe3e5; }
.linha-total.disponivel { background:#d6f5e3; }
.balancete { background:#fff21b; color:#142b35; font-weight:800; text-transform:uppercase; }
.saldo-final { background:#0bb55a; font-weight:800; font-size:11px; }
.nota { color:#526477; font-size:9px; line-height:1.45; margin:6px 0; }
.rodape { border-top:1px solid #a8b7c6; margin-top:16px; padding-top:6px; font-size:8px; display:flex; justify-content:space-between; gap:15px; color:#5f6f80; }
.alerta-aberta { color:#983a15; background:#fff4e5; border:1px solid #ebbb7b; padding:6px 8px; margin:5px 0 9px; font-size:9px; }
@media print {
 html,body { background:#fff !important; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
 .barra { display:none !important; }
 .folha { width:auto; padding:0; margin:0; box-shadow:none; }
 section { break-inside:auto; }
 .indicador { break-inside:avoid; }
 h1,h2 { break-after:avoid; }
 .cabecalho-vexillum { break-inside:avoid; }
}
@media screen and (max-width:800px) { .folha { width:auto; margin:8px; padding:10px; } .resumo { grid-template-columns:repeat(2,1fr); } .barra { flex-wrap:wrap; } }
</style></head><body>
<div class="barra"><span><strong>Relatório da Tesouraria</strong> · Selecione “Salvar como PDF” no destino da impressão.</span><button type="button" id="imprimir-pdf">Imprimir / Salvar PDF</button></div>
<main class="folha">
<header class="cabecalho-vexillum">
  <img class="vexillum-relatorio" src="${vexillumSrc}" alt="Vexillum Legionis" decoding="sync">
  <div class="cabecalho-centro">
    <div class="marca">SysLegioMariae · Legião de Maria</div>
    <h1>${escapar(nomeCompleto.toLocaleUpperCase('pt-BR'))}</h1>
    <p class="subtitulo">RELATÓRIO DA TESOURARIA — ${escapar(dataBR(reuniao.dataReuniao))}</p>
  </div>
  <div class="cabecalho-meta">
    <span>Reunião: ${escapar(reuniao.id)}</span>
    <span>Situação: ${escapar(reuniao.status)}</span>
    <span>Emissão: ${escapar(emissao)}</span>
  </div>
</header>
${reuniaoAberta ? '<div class="alerta-aberta">REUNIÃO ABERTA: relatório provisório, sujeito a novos lançamentos até o fechamento.</div>' : ''}
<div class="resumo">
 <div class="indicador abertura"><span>Saldo anterior</span><strong>${escapar(moedaCentavos(saldoAnterior))}</strong></div>
 <div class="indicador"><span>Receitas do período</span><strong>${escapar(moedaCentavos(totalReceitas))}</strong></div>
 <div class="indicador despesa"><span>Despesas do período</span><strong>${escapar(moedaCentavos(totalDespesas))}</strong></div>
 <div class="indicador final"><span>Saldo final</span><strong>${escapar(moedaCentavos(saldoFinal))}</strong></div>
</div>
<section><h2>Receitas</h2><table><thead><tr><th class="data">Data</th><th>Fonte pagadora / Finalidade</th><th class="valor">Valor</th></tr></thead><tbody>
<tr><td colspan="2">Saldo anterior (transportado)</td><td class="valor">${escapar(moedaCentavos(saldoAnterior))}</td></tr>
${receitas.length ? linhasAgrupadas(receitas, 'RECEITA') : '<tr><td colspan="3">Nenhuma receita confirmada nesta reunião.</td></tr>'}
<tr class="linha-total"><td colspan="2">TOTAL DE RECEITAS DO PERÍODO</td><td class="valor">${escapar(moedaCentavos(totalReceitas))}</td></tr>
<tr class="linha-total disponivel"><td colspan="2">TOTAL DISPONÍVEL (SALDO ANTERIOR + RECEITAS)</td><td class="valor">${escapar(moedaCentavos(totalDisponivel))}</td></tr>
</tbody></table></section>
<section><h2>Despesas</h2><table><thead><tr><th class="data">Data</th><th>Fornecedor / Finalidade</th><th class="valor">Valor</th></tr></thead><tbody>
<tr class="secao-titulo vermelho"><td colspan="3">DESPESAS</td></tr>
${despesas.length ? linhasAgrupadas(despesas, 'DESPESA') : '<tr><td colspan="3">Nenhuma despesa confirmada nesta reunião.</td></tr>'}
<tr class="linha-total despesas"><td colspan="2">TOTAL DE DESPESAS</td><td class="valor">${escapar(moedaCentavos(totalDespesas))}</td></tr>
</tbody></table></section>
<section><h2>Balancete</h2><table><tbody>
<tr class="balancete"><td colspan="2">BALANCETE</td></tr>
<tr><td>Saldo anterior</td><td class="valor">${escapar(moedaCentavos(saldoAnterior))}</td></tr>
<tr><td>Receitas do período</td><td class="valor">${escapar(moedaCentavos(totalReceitas))}</td></tr>
<tr class="linha-total disponivel"><td>Total disponível</td><td class="valor">${escapar(moedaCentavos(totalDisponivel))}</td></tr>
<tr class="linha-total despesas"><td>(−) Total de despesas</td><td class="valor">${escapar(moedaCentavos(totalDespesas))}</td></tr>
<tr class="saldo-final"><td>SALDO FINAL</td><td class="valor">${escapar(moedaCentavos(saldoFinal))}</td></tr>
</tbody></table></section>
<section><h2>Movimentação por conta</h2><p class="nota">Abaixo estão os movimentos desta reunião, não os saldos bancários individuais. O saldo anterior geral não foi distribuído automaticamente entre contas.</p>
<table><thead><tr><th>Conta</th><th class="valor">Receitas</th><th class="valor">Despesas</th><th class="valor">Variação</th></tr></thead><tbody>
${contasHtml || '<tr><td colspan="4">Sem movimentações confirmadas.</td></tr>'}
<tr class="linha-total"><td>Variação total da reunião</td><td class="valor">${escapar(moedaCentavos(totalReceitas))}</td><td class="valor">${escapar(moedaCentavos(totalDespesas))}</td><td class="valor">${escapar(moedaCentavos(totalReceitas - totalDespesas))}</td></tr>
</tbody></table></section>
<footer class="rodape"><span>SysLegioMariae · Lançamentos confirmados da reunião selecionada</span><span>Gerado em ${escapar(emissao)}</span></footer>
</main></body></html>`;

          if (janela.closed) return;
          janela.document.open();
          janela.document.write(relatorio);
          janela.document.close();
          janela.document.getElementById('imprimir-pdf')?.addEventListener('click', () => janela.print());
          // Aguarda a imagem institucional carregar antes de abrir a impressão.
          // O botão permanece disponível para uma segunda impressão manual.
          const imagens = Array.from(janela.document.images);
          Promise.all(imagens.map(imagem => imagem.complete
            ? Promise.resolve()
            : new Promise<void>(resolver => {
                imagem.addEventListener('load', () => resolver(), { once: true });
                imagem.addEventListener('error', () => resolver(), { once: true });
              })
          )).then(() => {
            if (!janela.closed) { janela.focus(); janela.print(); }
          });
        } catch (falha) {
          const mensagem = falha instanceof Error ? falha.message : 'Falha ao preparar o relatório.';
          if (!janela.closed) {
            janela.document.body.textContent = mensagem;
          }
          this.erro = mensagem;
          this.cd.markForCheck();
        } finally {
          this.imprimindo = false;
          this.cd.markForCheck();
        }
      },
      error: erro => {
        this.imprimindo = false;
        const resposta = erro as { error?: { message?: string }; message?: string };
        const mensagem = resposta.error?.message || resposta.message || 'Não foi possível consultar os dados para impressão.';
        if (!janela.closed) janela.document.body.textContent = mensagem;
        this.erro = mensagem;
        this.cd.markForCheck();
      }
    });
  }

  fechar(){if(!this.gestor||this.reuniao?.status!=='ABERTA')return;
    if(!confirm('Fechar esta reunião? Depois do fechamento, os lançamentos não poderão ser alterados.'))return;
    this.api.fecharReuniao(this.unidadeId,this.reuniaoId).subscribe({next:()=>{this.aviso='Reunião fechada.';this.carregarReunioes();},error:e=>this.falha(e)});
  }
}
