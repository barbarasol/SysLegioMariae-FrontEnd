import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type SituacaoAta = 'RASCUNHO' | 'CONCLUIDA';
export interface AtaResumo {
  id:string; unidadeId:string; agendaId:string; numeroAta:number;
  dataReuniao:string; horaInicio:string|null; horaFim:string|null; situacao:SituacaoAta; versao:number;
}
export interface LinhaChamadaAta {
  unidadeId:string; unidadeNome:string; unidadeTipo:string; localizacao:string;
  cargos:Array<{codigo:string; sigla:string; situacao:string|null}>;
}
export interface ChamadaAta {
  id:string|null; situacao:string|null; cabecalho:string;
  linhas:LinhaChamadaAta[]; totalMarcacoes:number; totalPresencas:number; totalJustificadas:number; totalFaltas:number; totalVagos:number; totalNaoInformados:number; aviso:string|null;
}
export interface AtaDetalhe extends AtaResumo {
  textoCabecalho:string; textoFim:string; chamada:ChamadaAta;
  chamadaHtmlFechamento:string|null; podeEditar:boolean;
  createdAt:string; updateAt:string;
}
@Injectable({providedIn:'root'})
export class AtaReuniaoService {
  private readonly url=`${environment.apiUrl}/atas-reuniao`;
  constructor(private http:HttpClient) {}
  listar(unidadeId:string):Observable<AtaResumo[]>{return this.http.get<AtaResumo[]>(this.url,{params:new HttpParams().set('unidadeId',unidadeId),withCredentials:true});}
  obter(id:string):Observable<AtaDetalhe>{return this.http.get<AtaDetalhe>(`${this.url}/${encodeURIComponent(id)}`,{withCredentials:true});}
  gerar(agendaId:string,numeroAta?:number):Observable<AtaDetalhe>{return this.http.post<AtaDetalhe>(`${this.url}/gerar`,{agendaId,numeroAta},{withCredentials:true});}
  sobreporAgenda(ata:AtaDetalhe):Observable<AtaDetalhe>{return this.http.post<AtaDetalhe>(`${this.url}/${encodeURIComponent(ata.id)}/sobrepor-agenda`,{versao:ata.versao},{withCredentials:true});}
  salvar(ata:AtaDetalhe,concluir=false):Observable<AtaDetalhe>{return this.http.put<AtaDetalhe>(`${this.url}/${encodeURIComponent(ata.id)}`,{
    numeroAta:ata.numeroAta,horaInicio:ata.horaInicio,horaFim:ata.horaFim,versao:ata.versao,textoCabecalho:ata.textoCabecalho,textoFim:ata.textoFim,concluir
  },{withCredentials:true});}
}
