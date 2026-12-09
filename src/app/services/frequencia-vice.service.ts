import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type SituacaoVice = 'C' | 'J' | 'V' | 'F' | null;
export type EstadoVice = 'NOVA' | 'RASCUNHO' | 'CONCLUIDA';
export interface UnidadeVice {
  id: string; nome: string; tipo: string; ra: string | null; municipio: string | null; uf: string | null;
}
export interface CelulaVice {
  cargoId: string; cargoCodigo: string; cargoNome: string; cargoBreve: string;
  membroId: string | null; nomeOficial: string | null;
  situacao: SituacaoVice; observacao: string;
}
export interface MembroVice {
  membroId: string; nome: string; categoriaNome: string | null;
  cargoId: string | null; cargoCodigo: string | null; cargoNome: string | null;
  situacao: SituacaoVice; observacao: string;
}
export interface LinhaVice extends UnidadeVice {
  propria: boolean;
  celulas: CelulaVice[];
}
export interface ChamadaVice {
  unidadeId: string; dataReuniao: string; numeroChamada: number;
  situacao: EstadoVice; observacao: string; versao: number;
  atualizadoEm: string | null; responsavel: string | null;
  /** Nome do vice-presidente vigente da unidade (retornado pelo Backend). */
  vicePresidenteAtivo: string | null;
  concluidaEm: string | null;
  modo: 'CARGOS' | 'MEMBROS';
  membros: MembroVice[];
  linhas: LinhaVice[];
}
/** Cabecalho de uma chamada ja gravada no ano. */
export interface ResumoChamadaVice {
  id: string;
  unidadeId: string;
  unidadeNome: string;
  unidadeTipo: string;
  dataReuniao: string;
  numeroChamada: number;
  situacao: 'RASCUNHO' | 'CONCLUIDA';
  versao: number;
  atualizadoEm: string;
  responsavel: string | null;
}

export interface RegistroVice {
  unidadeId: string; cargoId: string; situacao: SituacaoVice;
  observacao: string;
}
export interface RegistroMembroVice {
  membroId: string; situacao: SituacaoVice; observacao: string;
}
export interface SalvarChamadaVice {
  unidadeId: string; dataReuniao: string; numeroChamada: number;
  versao: number; observacao: string; concluir: boolean;
  registros: RegistroVice[]; membros: RegistroMembroVice[];
}

@Injectable({ providedIn: 'root' })
export class FrequenciaViceService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/frequencia/vice-presidente`;

  unidades(): Observable<UnidadeVice[]> {
    return this.http.get<UnidadeVice[]>(`${this.base}/unidades`, { withCredentials:true });
  }
  /** Listagem das chamadas do ano, limitada no Backend as unidades autorizadas. */
  historico(ano: number): Observable<ResumoChamadaVice[]> {
    const params = new HttpParams().set('ano', String(ano));
    return this.http.get<ResumoChamadaVice[]>(`${this.base}/historico`, {
      params, withCredentials: true
    });
  }

  chamada(unidadeId: string, dataReuniao: string): Observable<ChamadaVice> {
    const params = new HttpParams().set('unidadeId',unidadeId).set('dataReuniao',dataReuniao);
    return this.http.get<ChamadaVice>(`${this.base}/chamada`, { params, withCredentials:true });
  }
  salvar(dados: SalvarChamadaVice): Observable<ChamadaVice> {
    return this.http.put<ChamadaVice>(`${this.base}/chamada`, dados, { withCredentials:true });
  }
  reabrir(dados: { unidadeId:string; dataReuniao:string; versao:number; justificativa:string }):Observable<ChamadaVice> {
    return this.http.post<ChamadaVice>(`${this.base}/reabrir`, dados, { withCredentials:true });
  }
}
