import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface PessoaCep {
  id: string; nome: string; cep: string | null; logradouro: string | null;
  numero_logradouro: string | null; bairro: string | null; localidade: string | null;
  cidade: string | null; estado_regiao: string | null;
  id_municipio: number | null; subdivisao_local_id: string | null;
  municipio_nome: string | null; uf_sigla: string | null;
}
export interface SugestaoCep {
  cep: string; municipioId: number | null; municipio: string | null;
  uf: string | null; ras: Array<{ id: string; nome: string }>;
  rasSugeridas: Array<{ id: string; nome: string; motivo: string }>;
  ibge: string | null;
  endereco: { logradouro?: string; bairro?: string; localidade?: string; uf?: string };
}
export interface ResultadoBuscaCep {
  pessoa: PessoaCep; candidatos: SugestaoCep[]; aviso: string | null;
}
export interface ListagemPessoasCep { total: number; pagina: number; tamanho: number; pessoas: PessoaCep[]; }

@Injectable({ providedIn: 'root' })
export class AtualizarCepsService {
  private readonly url = `${environment.apiUrl}/atualizar-ceps/pessoas`;
  constructor(private readonly http: HttpClient) {}
  listar(pagina: number, pesquisa: string, somenteSemCep: boolean): Observable<ListagemPessoasCep> {
    const params = new HttpParams().set('pagina', pagina).set('tamanho', 25)
      .set('pesquisa', pesquisa).set('somenteSemCep', somenteSemCep);
    return this.http.get<ListagemPessoasCep>(this.url, { params, withCredentials: true });
  }
  pesquisar(id: string, cepManual = ''): Observable<ResultadoBuscaCep> {
    const params = cepManual ? new HttpParams().set('cep', cepManual) : undefined;
    return this.http.get<ResultadoBuscaCep>(`${this.url}/${encodeURIComponent(id)}/pesquisar`, { params, withCredentials: true });
  }
  aplicar(id: string, cep: string, subdivisaoLocalId: string | null, cadastrarVinculo = false) {
    return this.http.post(`${this.url}/${encodeURIComponent(id)}/aplicar`,
      { cep, subdivisaoLocalId, cadastrarVinculo }, { withCredentials: true });
  }
}
