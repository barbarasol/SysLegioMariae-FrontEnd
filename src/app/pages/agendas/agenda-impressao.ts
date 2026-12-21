/** Impressão compacta: pauta e verso em folhas A4 distintas, inclusive rascunhos. */
import type { AgendaDetalhe, UnidadeAgenda } from '../../services/agenda-reuniao.service';

const escapar = (valor: unknown): string => String(valor ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Mantém formatação textual, impedindo atributos HTML e esquemas de URL perigosos. */
function limparHtml(html: string | null | undefined): string {
  if (!html) return '';
  const origem = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild;
  if (!origem) return '';
  const permitidas = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'P', 'DIV', 'BR', 'UL', 'OL', 'LI', 'SPAN', 'A']);
  const converter = (no: Node): string => {
    if (no.nodeType === Node.TEXT_NODE) return escapar(no.textContent);
    if (no.nodeType !== Node.ELEMENT_NODE) return '';
    const elemento = no as Element;
    const filhos = Array.from(elemento.childNodes).map(converter).join('');
    const tag = elemento.tagName.toUpperCase();
    if (!permitidas.has(tag)) return filhos;
    if (tag === 'BR') return '<br>';
    if (tag === 'A') {
      const href = elemento.getAttribute('href')?.trim() ?? '';
      if (!/^https?:\/\//i.test(href)) return filhos;
      return `<a href="${escapar(href)}" rel="noopener noreferrer">${filhos}</a>`;
    }
    const nome = tag.toLowerCase();
    return `<${nome}>${filhos}</${nome}>`;
  };
  return Array.from(origem.childNodes).map(converter).join('');
}

function formatarData(data: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return escapar(data);
  const [ano, mes, dia] = data.split('-').map(Number);
  const d = new Date(ano, mes - 1, dia, 12);
  if (d.getFullYear() !== ano || d.getMonth() + 1 !== mes || d.getDate() !== dia) return escapar(data);
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

function nomeCompleto(unidade: UnidadeAgenda | undefined, alternativo: string): string {
  if (!unidade) return alternativo;
  const tipo = String(unidade.tipoNome || unidade.tipo || '').trim().toUpperCase();
  const nome = String(unidade.nome || '').trim().toUpperCase();
  return tipo && !nome.startsWith(`${tipo} `) ? `${tipo} ${nome}` : nome;
}

export function imprimirAgendaReuniao(
  agenda: AgendaDetalhe,
  unidade: UnidadeAgenda | undefined,
  nomeAlternativo: string,
): boolean {
  const janela = window.open('', '_blank');
  if (!janela) return false;
  const titulo = nomeCompleto(unidade, nomeAlternativo);
  const localizacao = [unidade?.subdivisaoLocalNome, [unidade?.municipioNome, unidade?.ufSigla].filter(Boolean).join('-')]
    .filter(Boolean).join(' — ');
  // Endereço da unidade: os dados são recebidos da API, nunca fixados para uma Regia.
  const valor = (entrada: string | null | undefined): string => String(entrada ?? '').trim();
  const enderecoBase = [valor(unidade?.logradouro), valor(unidade?.numeroLogradouro)]
    .filter(Boolean).join(', ');
  const localidade = [valor(unidade?.municipioNome), valor(unidade?.ufSigla)]
    .filter(Boolean).join('-');
  const endereco = [enderecoBase, valor(unidade?.complemento), valor(unidade?.bairro),
    valor(unidade?.subdivisaoLocalNome), localidade]
    .filter(Boolean).join(' - ');
  const cepBruto = valor(unidade?.cep);
  const numerosCep = cepBruto.replace(/\D/g, '');
  const cep = numerosCep.length === 8
    ? `${numerosCep.slice(0, 2)}.${numerosCep.slice(2, 5)}-${numerosCep.slice(5)}`
    : cepBruto;
  const contatos = [valor(unidade?.email) ? `E-mail: ${valor(unidade?.email)}` : '',
    valor(unidade?.site) ? `Site: ${valor(unidade?.site)}` : ''].filter(Boolean).join('  |  ');
  const pauta = agenda.itens.filter(item => item.secao === 'PAUTA');
  const anexo = agenda.itens.filter(item => item.secao === 'ANEXO');

  const itemHtml = (item: typeof agenda.itens[number], indice: number, verso = false) => {
    const n = item.exibirNumero && !verso ? `<span class="numero">${item.ordem ?? indice + 1}.</span>` : '<span class="numero"></span>';
    const tituloItem = escapar(verso && indice === 0 && /^RELATÓRIOS QUE SERÃO AVALIADOS\s*:?$/i.test(item.titulo.trim()) ? '' : item.titulo);
    const corpo = limparHtml(item.conteudoHtml);
    // A impressão compacta ignora quebras internas, mantendo todo o verso na folha 2.
    return `<div class="linha-item">${n}<div class="texto-item">${tituloItem ? `<strong>${tituloItem}${corpo ? ':' : ''}</strong>` : ''}${corpo ? ` <div class="conteudo-item">${corpo}</div>` : ''}</div></div>`;
  };

  const subtitulo = `${formatarData(agenda.dataReuniao)}${agenda.horaReuniao ? ` às ${escapar(String(agenda.horaReuniao).slice(0, 5))}h` : ''}`;
  const origem = window.location.origin;
  // Usa exatamente o Vexillum oficial dos relatórios (frontend/public/relatorios/Vexillum_Legionis.jpg).
  const logo = new URL('relatorios/Vexillum_Legionis.jpg', document.baseURI).href;
  const tessera = `${origem}/tessera-agenda.jpeg`;
  const documento = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Agenda nº ${escapar(agenda.numeroAgenda)} — ${escapar(titulo)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; color: #111; background: #fff; font-family: "Times New Roman", Georgia, serif; }
  .barra { padding: 10px 14px; font: 13px Arial, sans-serif; background: #eef2f7; display: flex; gap: 12px; align-items: center; }
  .barra button { padding: 7px 13px; cursor: pointer; }
  .aviso { display: none; color: #9a3412; font-size: 12px; }
  .folha { width: 210mm; height: 297mm; padding: 5mm 6mm; margin: 0 auto; overflow: hidden; page-break-after: always; break-after: page; }
  .folha:last-of-type { page-break-after: auto; break-after: auto; }
  .interior { border: 1px solid #222; padding: 2.5mm 3mm 5mm; height: 100%; overflow: hidden; position: relative; }
  .conteudo-folha { height: 100%; overflow: hidden; }
  .pauta { font-size: var(--fonte-pauta, 10pt); line-height: 1.08; }
  .verso { font-size: var(--fonte-verso, 10pt); line-height: 1.09; }
  header { position: relative; min-height: 21mm; text-align: center; padding: 0 20mm 1.3mm; }
  header .logo { position: absolute; left: 1mm; top: 0; max-height: 18mm; max-width: 13mm; object-fit: contain; }
  header .tessera { position: absolute; right: 1mm; top: 0; height: 19mm; width: 12mm; object-fit: contain; }
  header .legio { font-size: 10pt; font-weight: 700; }
  header h1 { font-size: 10pt; margin: 1px 0; font-weight: 700; text-transform: uppercase; }
  header .local { margin: 0; font-size: 7.5pt; line-height: 1.07; }
  header .contatos { margin: 0; font-size: 7.3pt; line-height: 1.08; overflow-wrap: anywhere; }
  .rodape-emissao { position: absolute; bottom: 1.1mm; left: 3mm; right: 3mm; text-align: center;
    font: 7pt Arial, sans-serif; color: #444; white-space: nowrap; }
  header .data, header .agenda-numero { margin: 1px 0; font-size: 9pt; font-weight: 700; }
  .linha-item { display: grid; grid-template-columns: 5mm minmax(0, 1fr); gap: .6mm; margin: 0 0 .35mm; line-height: inherit; }
  .numero { text-align: right; font-weight: bold; padding-right: .8mm; }
  .texto-item { min-width: 0; text-align: justify; overflow-wrap: break-word; }
  .texto-item strong { font-weight: 700; }
  .conteudo-item { display: inline; }
  .conteudo-item p, .conteudo-item div { display: inline; margin: 0; }
  .conteudo-item p + p::before, .conteudo-item div + div::before { content: ' '; }
  .conteudo-item ul, .conteudo-item ol { margin: 0; padding-left: 4mm; }
  .conteudo-item a { color: #111; text-decoration: underline; }
  .verso h2 { font-size: 10pt; margin: 0 0 2mm; text-align: left; }
  .verso .linha-item { grid-template-columns: 0 minmax(0, 1fr); margin-bottom: 1mm; }
  .verso .conteudo-item p, .verso .conteudo-item div { display: block; margin: 0 0 .55mm; }
  .verso .conteudo-item p + p::before, .verso .conteudo-item div + div::before { content: none; }
  .obs { margin-top: 2mm; font-size: .95em; }
  .rascunho { font: 7pt Arial, sans-serif; color: #666; text-align: right; margin-top: 1mm; }
  @media screen { body { background: #eee; } .folha { background: #fff; margin: 14px auto; box-shadow: 0 2px 8px #ccc; } .aviso { display: block; padding: 5px 14px; } }
  @media print { .barra, .aviso { display: none !important; } .folha { margin: 0; box-shadow: none; } body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
</style></head><body>
<div class="barra"><button id="imprimir" type="button">Imprimir / Salvar PDF</button><span>Impressão completa sem fechar a agenda. Margens: padrão; escala: 100%.</span></div>
<p class="aviso" id="aviso"></p>
<section class="folha"><div class="interior"><div class="conteudo-folha pauta" id="pauta">
<header><img class="logo" src="${escapar(logo)}" alt="Vexillum"><img class="tessera" src="${escapar(tessera)}" alt="Tessera">
<div class="legio">LEGIO MARIAE</div><h1>${escapar(titulo)}</h1>
${endereco ? `<p class="local">${escapar(endereco)}</p>` : (localizacao ? `<p class="local">${escapar(localizacao)}</p>` : '')}
${cep ? `<p class="local">CEP: ${escapar(cep)}</p>` : ''}
${contatos ? `<p class="contatos">${escapar(contatos)}</p>` : ''}
<div class="data">${subtitulo}</div><div class="agenda-numero">AGENDA Nº ${escapar(agenda.numeroAgenda)}</div></header>
${pauta.map((item, indice) => itemHtml(item, indice)).join('\n')}
${agenda.observacao ? `<div class="obs">${escapar(agenda.observacao)}</div>` : ''}
${agenda.situacao === 'RASCUNHO' ? '<div class="rascunho">RASCUNHO — impressão de conferência</div>' : ''}
</div><div class="rodape-emissao">Emitido pelo Sistema www.SysLegioMariae.com.br</div></div></section>
${anexo.length ? `<section class="folha"><div class="interior"><div class="conteudo-folha verso" id="verso"><h2>RELATÓRIOS QUE SERÃO AVALIADOS:</h2>${anexo.map((item, indice) => itemHtml(item, indice, true)).join('\n')}</div><div class="rodape-emissao">Emitido pelo Sistema www.SysLegioMariae.com.br</div></div></section>` : ''}
<script>
(function () {
  // Mede o ÚLTIMO conteúdo visível e não scrollHeight de uma folha com altura fixa.
  // Esse detalhe evita a redução desnecessária da fonte quando sobra espaço em branco.
  function ajustar(id, propriedade, minimo, maximo) {
    var elemento = document.getElementById(id);
    if (!elemento) return true;
    var raiz = document.documentElement;
    function cabe(tamanho) {
      raiz.style.setProperty(propriedade, tamanho.toFixed(2) + 'pt');
      // Força atualização do layout antes de medir.
      var limite = elemento.getBoundingClientRect().bottom - 6;
      var ultimo = elemento.lastElementChild;
      return !ultimo || ultimo.getBoundingClientRect().bottom <= limite;
    }
    if (!cabe(minimo)) return false;
    var baixo = minimo;
    var alto = maximo;
    // Busca binária: mantém a maior fonte que realmente cabe na página.
    for (var i = 0; i < 13; i++) {
      var meio = (baixo + alto) / 2;
      if (cabe(meio)) baixo = meio;
      else alto = meio;
    }
    raiz.style.setProperty(propriedade, baixo.toFixed(2) + 'pt');
    return true;
  }
  var pronto = false;
  function conferir() {
    var cabe = ajustar('pauta', '--fonte-pauta', 7.5, 11.5);
    var verso = ajustar('verso', '--fonte-verso', 7.5, 11.0);
    var aviso = document.getElementById('aviso');
    if (aviso) aviso.textContent = (!cabe || !verso) ? 'Atenção: o conteúdo excede a área útil de uma das páginas. Revise os textos para evitar cortes.' : '';
    pronto = true;
    return cabe && verso;
  }
  document.getElementById('imprimir').addEventListener('click', function () { conferir(); window.print(); });
  window.addEventListener('beforeprint', conferir);
  window.addEventListener('load', function () {
    // Aguarda fontes e imagens para a medida não variar entre tela e impressão.
    Promise.resolve(document.fonts && document.fonts.ready).then(function () {
      if (conferir()) { setTimeout(function () { window.focus(); window.print(); }, 200); }
    });
  });
  // Algumas imagens podem falhar; não impedir a impressão manual.
  setTimeout(function () { if (!pronto) conferir(); }, 2000);
})();
</script>
</body></html>`;
  janela.document.open();
  janela.document.write(documento);
  janela.document.close();
  return true;
}
