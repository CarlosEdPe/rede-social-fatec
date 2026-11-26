import { admin, requireThat, readBatch, esc } from './core.js';
import { layout, card, empty, input, button } from './views.js';
import { communityReportSql, monthlyReportSql, memberReportSql } from './report-queries.js';

export function reportFilters(url){
  const today=new Date().toISOString().slice(0,10);
  const startDefault=new Date(Date.now()-89*86400000).toISOString().slice(0,10);
  const inicio=url.searchParams.get('inicio')||startDefault,fim=url.searchParams.get('fim')||today;
  for(const date of [inicio,fim])requireThat(/^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,422,'Informe datas válidas no formato ano-mês-dia.');
  const days=(Date.parse(fim)-Date.parse(inicio))/86400000;
  requireThat(days>=0&&days<=365,422,'O período deve ter entre 1 e 366 dias.');
  const raw=url.searchParams.get('minimo')??'0';
  requireThat(/^\d{1,6}$/.test(raw)&&Number(raw)<=100000,422,'O mínimo de publicações deve ser um inteiro entre 0 e 100000.');
  return {inicio,fim,minimo:Number(raw),start:inicio+' 00:00:00',end:new Date(Date.parse(fim)+86400000).toISOString().slice(0,10)+' 00:00:00'};
}
export async function reportData(c){
  admin(c);
  const filters=reportFilters(c.url),{start,end,minimo}=filters;
  const lists=await readBatch(c,[[communityReportSql,start,end],[monthlyReportSql,start,end,minimo],[memberReportSql,start,end,minimo]]);
  const truncated=lists.map(list=>list.length>100);
  return {filters,communities:lists[0].slice(0,100),months:lists[1].slice(0,100),people:lists[2].slice(0,100),truncated};
}
export function reportTable(headers,records){
  if(!records.length)return empty('Nenhum resultado para estes filtros.');
  return `<div class="report-scroll"><table class="report-table"><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${records.map(row=>`<tr>${row.map(value=>`<td>${esc(value??'—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export async function reportsPage(c){
  const data=await reportData(c),f=data.filters;
  const exportUrl='/relatorios.json?'+new URLSearchParams({inicio:f.inicio,fim:f.fim,minimo:String(f.minimo)});
  return layout(c,'Relatórios',`<h1 class="page-title">Relatórios de atividade</h1><p class="page-subtitle">Dados agregados para moderação e coordenação. Datas e meses em UTC.</p>
  ${card('Período',`<form method="get" action="/relatorios" class="report-filters">${input('inicio','Data inicial',f.inicio,'date')}${input('fim','Data final',f.fim,'date')}${input('minimo','Mínimo de publicações',f.minimo,'number')}${button('Aplicar filtros')}</form><p>O mínimo filtra os grupos mensais e as pessoas. O resumo de comunidades inclui aquelas sem atividade. Cada tabela exibe até 100 resultados.</p><a href="${esc(exportUrl)}">Baixar resultados em JSON</a>`)}
  ${data.truncated.some(Boolean)?'<p class="notice">Há mais de 100 resultados em uma das tabelas. Reduza o período ou aumente o mínimo para refinar a análise.</p>':''}
  ${card('Resumo por comunidade',reportTable(['Comunidade','Membros atuais','Publicações','Comentários','Curtidas','Média de comentários','Mínimo por publicação','Máximo por publicação'],data.communities.map(r=>[r.nome,r.membros,r.publicacoes,r.comentarios,r.curtidas,r.media_comentarios,r.minimo_comentarios,r.maximo_comentarios])))}
  ${card('Atividade por comunidade e mês',reportTable(['Comunidade','Mês (UTC)','Publicações','Autores distintos'],data.months.map(r=>[r.nome,r.mes,r.publicacoes,r.autores])))}
  ${card('Publicações por pessoa',reportTable(['Pessoa','Publicações','Primeira no período (UTC)','Última no período (UTC)'],data.people.map(r=>[r.name,r.publicacoes,r.primeira_publicacao,r.ultima_publicacao])))}
  <p class="muted">Somente publicações públicas e comunidades ativas são contabilizadas. Comentários e curtidas são os totais atuais das publicações selecionadas pelo período. Membros são contagens atuais. A média inclui publicações sem comentários; mínimo e máximo são zero para comunidades sem publicações.</p>`);
}
