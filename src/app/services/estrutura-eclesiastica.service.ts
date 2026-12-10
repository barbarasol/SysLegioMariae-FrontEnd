import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import type { EstruturaEclesiastica, EstruturaFormulario, TipoEstruturaEclesiastica } from '../models/estrutura-eclesiastica.model';

@Injectable({ providedIn: 'root' })
export class EstruturaEclesiasticaService {
  private readonly url = `${environment.apiUrl}/estrutura-eclesiastica`;
  private readonly options = { withCredentials: true };
  constructor(private readonly http: HttpClient) {}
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
