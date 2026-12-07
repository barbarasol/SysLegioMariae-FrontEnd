import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { catchError, Observable, of } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  MembroSugerido,
  PresencaRegistrada,
  RegistrarPresencaInput,
  TokenReuniao
} from '../models/frequencia.model';

/** Opcoes de unidades autorizadas para a recepcao. */
export interface UnidadeRecepcao {
  id: string;
  nome: string;
  tipo: string;
}

export interface UnidadesRecepcaoResponse {
  platformOwner: boolean;
  unidades: UnidadeRecepcao[];
}

/** Presenca historica individual para uma data e unidade. */
export type ChamadaHistorica = 'C' | 'J' | 'V' | 'F';
export interface FrequenciaMembroHistorico {
  membroId: string;
  nome: string;
  nomePreferido: string | null;
  vinculoAtivo: boolean;
  registroId: string | null;
  chamada: ChamadaHistorica | null;
  observacao: string | null;
}
export interface FrequenciaHistoricoResponse {
  unidadeReuniaoId: string;
  dataReuniao: string;
  membros: FrequenciaMembroHistorico[];
}
export interface LancamentoFrequenciaHistorica {
  membroId: string;
  chamada: ChamadaHistorica;
  observacao: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class FrequenciaService {

  constructor(private http: HttpClient) {}

  /**
   * O Backend confirma o PLATFORM_OWNER e devolve apenas as unidades
   * autorizadas para o usuario autenticado. Nao confiar em perfil do browser.
   */
  unidadesDaRecepcao(): Observable<UnidadesRecepcaoResponse> {
    return this.http.get<UnidadesRecepcaoResponse>(
      `${environment.apiUrl}/frequencia/unidades-recepcao`,
      { withCredentials: true }
    );
  }

  /** Pesquisa frequencia retroativa sem depender de token/QR Code. */
  consultarHistorico(
    unidadeReuniaoId: string, dataReuniao: string
  ): Observable<FrequenciaHistoricoResponse> {
    return this.http.get<FrequenciaHistoricoResponse>(
      `${environment.apiUrl}/frequencia/historico`, {
        params: { unidadeReuniaoId, data: dataReuniao }, withCredentials: true
      }
    );
  }

  /** Grava em lote somente os membros alterados pelo operador autorizado. */
  salvarHistorico(
    unidadeReuniaoId: string,
    dataReuniao: string,
    lancamentos: LancamentoFrequenciaHistorica[]
  ): Observable<{ salvos: number }> {
    return this.http.post<{ salvos: number }>(
      `${environment.apiUrl}/frequencia/historico`,
      { unidadeReuniaoId, dataReuniao, lancamentos },
      { withCredentials: true }
    );
  }

  /**
   * Gera (ou reaproveita) o QR do dia para a unidade.
   * O back cuida de nao criar dois tokens para a mesma reuniao.
   */
  gerarToken(
    unidadeReuniaoId: string,
    dataReuniao: string
  ): Observable<TokenReuniao> {
    return this.http.post<TokenReuniao>(
      `${environment.apiUrl}/frequencia/token`,
      { unidadeReuniaoId, dataReuniao },
      { withCredentials: true }
    );
  }

  /** Contexto da reuniao a partir do token. Rota publica. */
  buscarToken(token: string): Observable<TokenReuniao> {
    return this.http.get<TokenReuniao>(
      `${environment.apiUrl}/frequencia/token/${token}`
    );
  }

  /** Sugestoes de membros da unidade. Rota publica. */
  sugerirMembros(
    token: string,
    busca: string
  ): Observable<MembroSugerido[]> {
    return this.http.get<MembroSugerido[]>(
      `${environment.apiUrl}/frequencia/token/${token}/membros`,
      { params: { busca } }
    );
  }

  /** Registra a presenca. Rota publica. */
  registrarPresenca(
    token: string,
    dados: RegistrarPresencaInput
  ): Observable<PresencaRegistrada> {
    return this.http.post<PresencaRegistrada>(
      `${environment.apiUrl}/frequencia/token/${token}/presenca`,
      dados
    );
  }

  /** Quem ja respondeu. Rota da recepcao. */
  listarPresencas(token: string): Observable<PresencaRegistrada[]> {
    return this.http.get<PresencaRegistrada[]>(
      `${environment.apiUrl}/frequencia/token/${token}/presencas`,
      { withCredentials: true }
    );
  }

  /** Revoga o QR exibido. Rota da recepcao. */
  revogarToken(tokenId: string): Observable<void> {
    return this.http.delete<void>(
      `${environment.apiUrl}/frequencia/token/${tokenId}`,
      { withCredentials: true }
    );
  }

  /**
   * Busca o QR valido do dia. Devolve null quando nao existe.
   *
   * 204 (sem conteudo) vira null: a tela usa isso para decidir
   * entre mostrar o QR ou oferecer o botao de gerar.
   */
  tokenDoDia(
    unidadeReuniaoId: string,
    dataReuniao: string
  ): Observable<TokenReuniao | null> {
    return this.http
      .get<TokenReuniao>(
        `${environment.apiUrl}/frequencia/token-do-dia`,
        {
          params: { unidadeReuniaoId, data: dataReuniao },
          withCredentials: true
        }
      )
      .pipe(catchError(() => of(null)));
  }

  /** Revoga o QR atual e emite um novo para o mesmo dia. */
  reemitirToken(
    unidadeReuniaoId: string,
    dataReuniao: string
  ): Observable<TokenReuniao> {
    return this.http.post<TokenReuniao>(
      `${environment.apiUrl}/frequencia/token/reemitir`,
      { unidadeReuniaoId, dataReuniao },
      { withCredentials: true }
    );
  }
}
