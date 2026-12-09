import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { environment } from '../../environments/environment';

export const ASSINATURA_ANIVERSARIO = 'SysLegiomariae - Sistema da Legião de Maria';
export const MENSAGEM_PADRAO_ANIVERSARIO =
  'Feliz aniversário, {nome}! 🎉\n\n' +
  'Em nome de toda a família legionária da unidade {unidade}, ' +
  'desejamos a você um dia abençoado e um novo ano de graças.\n\n' +
  'Que Nossa Senhora o(a) acompanhe sempre.\n\n' +
  'Com carinho, Salve Maria!\n\n' +
  ASSINATURA_ANIVERSARIO;

export interface MensagemAniversarioUnidade {
  id: string | null;
  unidadeId: string;
  mensagem: string;
  personalizada: boolean;
  podeEditar: boolean;
  usuarioCadastroId: string | null;
  usuarioAtualizacaoId: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

/** No campo de edição exibimos apenas o corpo. A assinatura nunca é editável. */
export function corpoMensagemAniversario(mensagem: string): string {
  return String(mensagem || '').replace(/\r\n/g, '\n')
    .replace(/\s*SysLegiomariae\s*[-–—]\s*Sistema da Legião de Maria\s*$/iu, '')
    .trim();
}

export function mensagemAssinada(mensagem: string): string {
  const corpo = corpoMensagemAniversario(mensagem);
  return `${corpo || corpoMensagemAniversario(MENSAGEM_PADRAO_ANIVERSARIO)}\n\n${ASSINATURA_ANIVERSARIO}`;
}

@Injectable({ providedIn: 'root' })
export class MensagemAniversarioService {
  private readonly url = `${environment.apiUrl}/membros/mensagens-aniversario`;
  constructor(private http: HttpClient) {}

  listar(unidades: string[]): Observable<MensagemAniversarioUnidade[]> {
    const ids = [...new Set(unidades.filter(id => /^\d+$/.test(id)))];
    if (!ids.length) return of([]);
    const params = new HttpParams().set('unidades', ids.join(','));
    return this.http.get<MensagemAniversarioUnidade[]>(this.url, { params, withCredentials: true });
  }

  salvar(unidadeId: string, mensagem: string): Observable<MensagemAniversarioUnidade> {
    return this.http.put<MensagemAniversarioUnidade>(
      `${this.url}/${encodeURIComponent(unidadeId)}`,
      { mensagem: mensagemAssinada(mensagem) },
      { withCredentials: true }
    );
  }
}
