import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import type { EstruturaEclesiastica, EstruturaFormulario, TipoEstruturaEclesiastica } from '../models/estrutura-eclesiastica.model';

export interface IgrejaPendenteEclesiastica {
  id: string; nome: string; municipioNome: string; ufSigla: string | null;
  subdivisaoLocalNome: string | null; logradouro: string | null; numeroLogradouro: string | null;
  bairro: string | null; codigoPostal: string | null; criadoEm: string;
}
export interface EstruturaRecenteEclesiastica {
  id: string; nome: string; tipoNome: string; ufSigla: string | null;
  municipioNome: string | null; criadoEm: string;
}
export interface PendenciasPlatformOwner {
  totalPendentes: number; igrejasPendentes: IgrejaPendenteEclesiastica[];
  estruturasRecentes: EstruturaRecenteEclesiastica[];
}

@Injectable({ providedIn: 'root' })
export class EstruturaEclesiasticaService {
  private readonly url = `${environment.apiUrl}/estrutura-eclesiastica`;
  private readonly options = { withCredentials: true };
  constructor(private readonly http: HttpClient) {}
  pendenciasPlatformOwner(): Observable<PendenciasPlatformOwner> {
    return this.http.get<PendenciasPlatformOwner>(`${this.url}/pendencias-platform-owner`, this.options);
  }
  permissoes(): Observable<{ editar: boolean }> {
    return this.http.get<{ editar: boolean }>(`${this.url}/permissoes`, this.options);
  }
  listar(): Observable<EstruturaEclesiastica[]> {
    return this.http.get<EstruturaEclesiastica[]>(this.url, this.options);
  }
  listarTipos(): Observable<TipoEstruturaEclesiastica[]> {
    return this.http.get<TipoEstruturaEclesiastica[]>(`${this.url}/tipos`, this.options);
  }
  criar(dados: EstruturaFormulario): Observable<{id: string}> {
    return this.http.post<{id: string}>(this.url, dados, this.options);
  }
  atualizar(id: string, dados: EstruturaFormulario): Observable<{id: string}> {
    return this.http.put<{id: string}>(`${this.url}/${encodeURIComponent(id)}`, dados, this.options);
  }
}
