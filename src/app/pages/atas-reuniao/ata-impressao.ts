import type { AtaDetalhe, ChamadaAta } from '../../services/ata-reuniao.service';
const esc=(v:unknown):string=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
/** Sanitizador de impressão: apenas tags estruturais sem atributos, igual ao editor da ata. */
function limpar(html:string):string{
 const raiz=new DOMParser().parseFromString(html,'text/html').body;
 const permitidas=new Set(['P','DIV','BR','STRONG','B','EM','I','U','UL','OL','LI']);
 const andar=(no:Node):string=>{
  if(no.nodeType===Node.TEXT_NODE)return esc(no.textContent);
  if(no.nodeType!==Node.ELEMENT_NODE)return '';
  const e=no as Element;const conteudo=Array.from(e.childNodes).map(andar).join('');
  if(!permitidas.has(e.tagName))return conteudo;
  return e.tagName==='BR'?'<br>':`<${e.tagName.toLowerCase()}>${conteudo}</${e.tagName.toLowerCase()}>`;
 };
 return Array.from(raiz.childNodes).map(andar).join('');
}
export function imprimirAtaReuniao(ata:AtaDetalhe,chamada:ChamadaAta|null,previa=false,tipoUnidade=''):void{
 const janela=window.open('','_blank');if(!janela){window.alert('Permita janelas de impressão neste site.');return;}
 const horaBr=(valor:string|null|undefined):string=>valor?`${esc(valor.slice(0,5))}h`:'não informada';
 const td=(s:unknown)=>`<td>${esc(s??'—')}</td>`;
 const linhas=chamada?.linhas.map(l=>`<tr><td><b>${esc(l.unidadeTipo)} ${esc(l.unidadeNome)}</b><small>${esc(l.localizacao)}</small></td>${l.cargos.map(c=>td(c.situacao)).join('')}</tr>`).join('')??'';
 const faltaChamada=chamada?.situacao!=='CONCLUIDA';
 // Recalcula os cinco indicadores na impressão, inclusive em rascunhos antigos.
 const publico=tipoUnidade.toUpperCase()==='PRAESIDIUM'?'dos oficiais e demais membros':'dos oficiais';
 const fraseDaChamada=chamada?.id
  ? `Na sequência, passou-se à chamada ${publico}, registrando-se ${chamada.totalPresencas} comparecimentos (C), ${chamada.totalJustificadas} justificativas (J), ${chamada.totalFaltas} faltas (F), ${chamada.totalVagos} cargos vagos (V) e ${chamada.totalNaoInformados} não informados${faltaChamada?' (dados provisórios)':''}, conforme o quadro de frequência.`
  : `Na sequência, passou-se à chamada ${publico}, conforme o quadro de frequência.`;
 // Atualiza apenas as versões padronizadas da frase, sem mexer na redação livre.
 const textoCabecalhoImpressao=ata.textoCabecalho.replace(
  /Na sequência, passou-se à chamada dos oficiais(?: e (?:representantes|demais membros))?(?:, com \d+ presenças? registradas?(?:, até o momento)?|, registrando-se \d+ comparecimentos \(C\), \d+ justificativas \(J\), \d+ faltas \(F\), \d+ cargos vagos \(V\) e \d+ não informados(?: \(dados provisórios\))?)?, conforme o quadro de frequência\./g,
  fraseDaChamada
 );
 const nomeDocumento=previa?'PRÉVIA — RASCUNHO':'ATA DEFINITIVA';
 const avisoPrevia=previa?`<div class="preliminar" role="note"><strong>PRÉVIA — DOCUMENTO NÃO OFICIAL</strong><div>${faltaChamada?'Frequência da reunião pendente ou não concluída. A chamada abaixo está incompleta.':'Aguardando conferência e conclusão da ata.'}</div><div>Esta impressão não equivale à ata concluída.</div></div>`:'';
 const logo=new URL('relatorios/Vexillum_Legionis.jpg',document.baseURI).href;
 const pagina=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(nomeDocumento)} — Ata nº ${esc(ata.numeroAta)}</title><style>
 @page{
   size:A4;
   margin:14mm 12mm 19mm;
   @bottom-left{
     content:"Emitido SysLegioMariae";
     font-family:Arial,sans-serif;
     font-size:8pt;
     color:#555;
     vertical-align:middle;
     border-top:0.4pt solid #bbb;
     padding-top:2mm;
   }
   @bottom-right{
     content:counter(page) "/" counter(pages);
     font-family:Arial,sans-serif;
     font-size:8pt;
     color:#555;
     vertical-align:middle;
     border-top:0.4pt solid #bbb;
     padding-top:2mm;
   }
 }
 body{font-family:'Times New Roman',Georgia,serif;font-size:11pt;line-height:1.45;color:#111}header{text-align:center;margin-bottom:16px}header img{width:38px;height:55px;object-fit:contain}h1{font-size:16pt;margin:5px}h2{font-size:12pt;margin-top:16px}.marca{font-size:11pt}.texto{text-align:justify}.texto p{margin:0;text-indent:0}.texto p:empty{display:none}p{margin:5px 0 9px}table{width:100%;border-collapse:collapse;font:7.7pt Arial,sans-serif;page-break-inside:auto}th,td{border:1px solid #888;padding:4px;text-align:center}td:first-child{text-align:left;width:40%}th{background:#eee}tr{break-inside:avoid}small{display:block;color:#555}.estado{font:10pt Arial,sans-serif;color:#666}.toolbar{margin-bottom:20px}.toolbar button{padding:8px 14px}
 .preliminar{border:2px solid #922f37;background:#fff3f3;padding:9px 12px;margin:12px 0 16px;text-align:center;font:10pt Arial,sans-serif;color:#792329}
 .preliminar strong{display:block;font-size:12pt;letter-spacing:.04em;margin-bottom:5px}
 body.previa:before{content:'RASCUNHO';position:fixed;left:12%;top:43%;width:76%;text-align:center;transform:rotate(-30deg);font:bold 68pt Arial,sans-serif;color:rgba(130,38,45,.10);pointer-events:none;z-index:0}
 body.previa>*{position:relative;z-index:1}
 @media print{.toolbar{display:none}.preliminar{break-inside:avoid}body.previa:before{position:fixed}}</style></head><body class="${previa?'previa':''}">
 <div class="toolbar"><button onclick="window.print()">Imprimir / Salvar como PDF</button></div>
 ${avisoPrevia}
 <header><img src="${esc(logo)}" alt="Vexillum Legionis"><div class="marca">LEGIÃO DE MARIA</div><h1>ATA Nº ${esc(ata.numeroAta)}</h1><div>Reunião de ${esc(ata.dataReuniao.split('-').reverse().join('/'))} — início: ${horaBr(ata.horaInicio)} — encerramento: ${horaBr(ata.horaFim)}</div><div class="estado">${esc(ata.situacao)}</div></header>
 <div class="texto">${limpar(textoCabecalhoImpressao)}</div>
 <h2>CHAMADA</h2>${faltaChamada?'<p><strong>FREQUÊNCIA PENDENTE — quadro não definitivo.</strong></p>':''}<p>${esc(chamada?.cabecalho??'Chamada ainda não cadastrada para esta reunião.')}</p>
 ${chamada?.aviso?`<p>${esc(chamada.aviso)}</p>`:''}
 ${linhas?`<table><thead><tr><th>Unidade</th><th>D. Esp.</th><th>Pres.</th><th>V. Pres.</th><th>1º Sec.</th><th>2º Sec.</th><th>1º Tes.</th><th>2º Tes.</th></tr></thead><tbody>${linhas}</tbody></table>`:'<p>Sem marcações de frequência disponíveis para esta reunião.</p>'}
 <div class="texto">${limpar(ata.textoFim)}</div></body></html>`;
 janela.document.open();janela.document.write(pagina);janela.document.close();janela.focus();
}
