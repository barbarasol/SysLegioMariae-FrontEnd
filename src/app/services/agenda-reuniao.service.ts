import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
export interface ItemAgenda {
  id?: string;
  secao:'PAUTA'|'ANEXO';
  ordem?:number;
  titulo:string;
  conteudoHtml:string;
  obrigatorio:boolean;
  exibirNumero:boolean;
  quebraPaginaAntes:boolean;
}
export interface AgendaResumo {
  id:string;idUnidade:string;numeroAgenda:number;dataReuniao:string;horaReuniao:string|null;
  situacao:'RASCUNHO'|'FECHADA';versao:number;
}
export interface AgendaDetalhe extends AgendaResumo {observacao:string|null;itens:ItemAgenda[];podeEditar?:boolean;}
export interface UnidadeAgenda {id:string;nome:string;tipo:string;tipoNome:string;subdivisaoLocalNome:string|null;municipioNome:string|null;ufSigla:string|null;podeEditar:boolean;acessoDireto:boolean;
  email?:string|null;site?:string|null;cep?:string|null;logradouro?:string|null;
  numeroLogradouro?:string|null;complemento?:string|null;bairro?:string|null;
}
export interface SugestaoAgenda {numeroAgenda:number;dataReuniao:string|null;horaReuniao:string|null;diaReuniaoNome:string|null;podeEditarNumeroInicial:boolean;aviso:string|null;}
export interface AgendaGravar {
  idUnidade:string;dataReuniao:string;horaReuniao:string|null;observacao:string|null;
  versao?:number;numeroAgenda?:number;itens:ItemAgenda[];
}
@Injectable({providedIn:'root'})
export class AgendaReuniaoService {
  private readonly url=`${environment.apiUrl}/agendas-reuniao`;
  constructor(private http:HttpClient){}
  sugestao(idUnidade:string,mesReferencia?:string):Observable<SugestaoAgenda>{const params=new HttpParams().set('idUnidade',idUnidade);return this.http.get<SugestaoAgenda>(`${this.url}/sugestao`,{params:mesReferencia?params.set('mesReferencia',mesReferencia):params});}
  unidades():Observable<UnidadeAgenda[]>{return this.http.get<UnidadeAgenda[]>(`${this.url}/unidades`);}
  listar(idUnidade:string):Observable<AgendaResumo[]>{return this.http.get<AgendaResumo[]>(this.url,{params:new HttpParams().set('idUnidade',idUnidade)});}
  modelo(idUnidade:string):Observable<ItemAgenda[]>{return this.http.get<ItemAgenda[]>(`${this.url}/modelo`,{params:{idUnidade}});}
  obter(id:string):Observable<AgendaDetalhe>{return this.http.get<AgendaDetalhe>(`${this.url}/${id}`);}
  criar(input:AgendaGravar):Observable<{id:string;numeroAgenda:number}>{return this.http.post<{id:string;numeroAgenda:number}>(this.url,input);}
  atualizar(id:string,input:AgendaGravar):Observable<{id:string}>{return this.http.put<{id:string}>(`${this.url}/${id}`,input);}
  duplicar(id:string,dataReuniao:string,horaReuniao:string|null):Observable<{id:string;numeroAgenda:number}>{return this.http.post<{id:string;numeroAgenda:number}>(`${this.url}/${id}/duplicar`,{dataReuniao,horaReuniao});}
  fechar(id:string,versao:number):Observable<{id:string}>{return this.http.post<{id:string}>(`${this.url}/${id}/fechar`,{versao});}
}
