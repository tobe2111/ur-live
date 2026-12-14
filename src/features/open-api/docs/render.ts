/**
 * 🖨️ 개발자 사이트 그리기. 페이지 하나를 사람용 HTML 과 AI 용 마크다운으로 만든다.
 * 서버가 본문을 다 그린다: 네이버·카카오·AI 크롤러 다수는 JS 를 안 돌려서, 첫 바이트에 글자가 다 있어야 한다.
 * 입력은 이 폴더의 상수뿐이다(사용자 입력 없음). 그래도 글자는 전부 이스케이프한다.
 */
import { OPEN_API_BASE } from '../open-deals'
import { withCrumbRoot, crumbItems } from '@/shared/seo/breadcrumb'
import { API, DOCS_PATH, DOCS_MD_PATH, DOCS_UPDATED, KEYS_URL, OPENAPI_URL, pagePath, pageUrl } from './common'
import { DOCS_PAGES, NAV_GROUPS, DOCS_FAQ, neighbors } from './index'
import { DOCS_SITE_CSS } from '../../../worker/utils/developer-docs-style'
import type { Block, DocPage, Endpoint, CodeSample } from './types'

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 작은 서식(`코드`, **굵게**, [글](주소))만 HTML 로. */
export function inlineHtml(s: string): string {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, href: string) => `<a href="${href}">${text}</a>`)
}

/** 마크다운 사본의 상대 링크를 절대 주소로(AI 가 문서 밖에서 읽는다). */
const absLinks = (s: string) => s.replace(/\]\((\/[^)]*)\)/g, `](${OPEN_API_BASE}$1)`)

const ldJson = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c')

let codeSeq = 0
function codeBox(samples: CodeSample[], opts: { tryPath?: string; title?: string } = {}): string {
  const id = `c${++codeSeq}`
  const multi = samples.length > 1
  const head = multi
    ? samples.map((s, i) => `<button type="button" class="tab" role="tab" aria-selected="${i === 0}" data-tab="${id}-${i}">${esc(s.label)}</button>`).join('')
    : `<span>${esc(opts.title ?? samples[0].label)}</span>`
  const tryBtn = opts.tryPath ? `<button type="button" class="try" data-try="${esc(opts.tryPath)}" data-out="${id}-0">실행해 보기</button>` : ''
  const panes = samples
    .map((s, i) => `<pre id="${id}-${i}"${i === 0 ? '' : ' hidden'}><code class="lang-${s.lang}">${esc(s.code)}</code></pre>`)
    .join('')
  return `<figure class="code"><div class="bar" role="tablist">${head}<button type="button" class="cp" data-copy>복사</button>${tryBtn}</div>${panes}</figure>`
}

function blockHtml(b: Block): string {
  switch (b.t) {
    case 'h': return `<h2 id="${esc(b.id)}">${esc(b.text)}</h2>`
    case 'p': return `<p>${inlineHtml(b.text)}</p>`
    case 'list': return `<ul>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join('')}</ul>`
    case 'steps': return `<ol class="steps">${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join('')}</ol>`
    case 'note': return `<div class="note${b.tone === 'warn' ? ' warn' : ''}"><b>${b.tone === 'warn' ? '주의' : '참고'}</b>${inlineHtml(b.text)}</div>`
    case 'cards': return `<div class="cards">${b.items.map((c) => `<a href="${esc(c.href)}"><strong>${esc(c.title)}</strong><span>${esc(c.text)}</span></a>`).join('')}</div>`
    case 'code': return codeBox([{ lang: b.lang, label: b.label ?? b.lang, code: b.code }])
    case 'tabs': return codeBox(b.samples)
    case 'table':
      return `<div class="tw"><table><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${r.map((c) => `<td>${inlineHtml(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table></div>`
  }
}

function endpointMainHtml(e: Endpoint): string {
  const out: string[] = []
  out.push(`<div class="ep"><span class="m">${e.method}</span><span>${esc(API + e.path)}</span><span class="auth">${e.auth === 'key' ? 'API 키 필요 · 서버 전용' : '인증 없음'}</span></div>`)
  if (e.auth === 'key') out.push(`<div class="note warn"><b>주의</b>${inlineHtml(`\`Authorization: Bearer urk_…\` 헤더가 필요합니다. 키는 [내 API 키](${KEYS_URL}) 에서 만들고 서버에만 두세요.`)}</div>`)
  out.push('<h2 id="request">요청</h2>')
  if (e.params.length) {
    out.push(`<div class="tw"><table><thead><tr><th>파라미터</th><th>설명</th></tr></thead><tbody>${e.params
      .map((p) => `<tr><td><code>${esc(p.name)}</code>${p.required ? '<span class="req">필수</span>' : ''}<span class="ty">${esc(p.in)} · ${esc(p.type)}</span></td><td>${inlineHtml(p.desc)}</td></tr>`)
      .join('')}</tbody></table></div>`)
  } else out.push('<p>파라미터가 없습니다.</p>')
  out.push('<h2 id="response">응답</h2>')
  out.push(`<div class="tw"><table><thead><tr><th>필드</th><th>설명</th></tr></thead><tbody>${e.fields
    .map((f) => `<tr><td><code>${esc(f.name)}</code>${f.type ? `<span class="ty">${esc(f.type)}</span>` : ''}</td><td>${inlineHtml(f.desc)}</td></tr>`)
    .join('')}</tbody></table></div>`)
  if (e.errors.length) {
    out.push('<h2 id="errors">오류</h2>')
    out.push(`<div class="tw"><table><thead><tr><th>상태</th><th>언제</th></tr></thead><tbody>${e.errors
      .map(([s, w]) => `<tr><td><code>${esc(s)}</code></td><td>${inlineHtml(w)}</td></tr>`)
      .join('')}</tbody></table></div>`)
  }
  return out.join('')
}

function endpointAsideHtml(e: Endpoint): string {
  return `<div class="sticky">${codeBox(e.samples)}${codeBox([{ lang: 'json', label: '응답 예시', code: e.response }], { tryPath: e.tryPath, title: '응답 예시' })}</div>`
}

function tocHtml(p: DocPage): string {
  const hs = p.blocks.filter((b): b is Extract<Block, { t: 'h' }> => b.t === 'h')
  if (!hs.length) return ''
  return `<nav class="toc sticky" aria-label="이 페이지"><b>이 페이지에서</b>${hs.map((h) => `<a href="#${esc(h.id)}">${esc(h.text)}</a>`).join('')}</nav>`
}

function sideHtml(current: string): string {
  return NAV_GROUPS.map((g) => {
    const items = DOCS_PAGES.filter((p) => p.group === g)
      .map((p) => `<li><a href="${pagePath(p.slug)}"${p.slug === current ? ' aria-current="page"' : ''}>${p.endpoint ? `<span class="m">${p.endpoint.method}</span>` : ''}${esc(p.nav ?? p.title)}</a></li>`)
      .join('')
    return `<h4>${esc(g)}</h4><ul>${items}</ul>`
  }).join('')
}

/** 검색 색인: 제목 · 그룹 · 주소 · 설명과 소제목. 본문 전체는 넣지 않는다(페이지가 무거워진다). */
function searchIndex(): string {
  const rows = DOCS_PAGES.map((p) => ({
    t: p.title,
    g: p.group,
    u: pagePath(p.slug),
    x: [p.description, p.endpoint ? `${p.endpoint.method} ${p.endpoint.path}` : '', ...p.blocks.filter((b) => b.t === 'h').map((b) => (b as { text: string }).text)].join(' '),
  }))
  return ldJson(rows)
}

const CLIENT_JS = `(function(){
function $(s,r){return (r||document).querySelector(s)}
document.addEventListener('click',function(e){var t=e.target;if(!t.closest)return;
var cp=t.closest('[data-copy]');if(cp){var f=cp.closest('figure'),pre=f.querySelector('pre:not([hidden]) code');navigator.clipboard.writeText(pre.textContent).then(function(){cp.textContent='복사됨';setTimeout(function(){cp.textContent='복사'},1500)});return}
var tab=t.closest('[data-tab]');if(tab){var f2=tab.closest('figure');f2.querySelectorAll('[data-tab]').forEach(function(b){b.setAttribute('aria-selected',b===tab?'true':'false')});f2.querySelectorAll('pre').forEach(function(p){p.hidden=p.id!==tab.dataset.tab});return}
var tr=t.closest('[data-try]');if(tr){var out=document.getElementById(tr.dataset.out).querySelector('code');tr.textContent='불러오는 중';fetch(encodeURI(tr.dataset.try)).then(function(r){return r.json()}).then(function(j){out.textContent=JSON.stringify(j,null,2);tr.textContent='실제 응답'}).catch(function(){tr.textContent='실패, 다시'});return}
var pg=t.closest('[data-copy-page]');if(pg){fetch(pg.dataset.copyPage).then(function(r){return r.text()}).then(function(s){return navigator.clipboard.writeText(s)}).then(function(){pg.textContent='복사됨';setTimeout(function(){pg.textContent='페이지 복사'},1500)});return}
if(t.closest('.menu')){$('.side').classList.toggle('open');return}
if(t.closest('.sbtn')){openS();return}
if(t.classList.contains('sx'))closeS()});
var IDX=JSON.parse($('#sx-data').textContent),sx=$('.sx'),inp=$('.sx input'),ul=$('.sx ul'),hi=0,res=[];
function draw(){var q=inp.value.trim().toLowerCase().split(/\\s+/).filter(Boolean);res=IDX.filter(function(r){var h=(r.t+' '+r.g+' '+r.x).toLowerCase();return q.every(function(w){return h.indexOf(w)>=0})}).slice(0,12);hi=0;
ul.innerHTML=res.length?res.map(function(r,i){return '<li><a href="'+r.u+'"'+(i===0?' class="hi"':'')+'>'+r.t.replace(/</g,'&lt;')+'<small>'+r.g+'</small></a></li>'}).join(''):'<li class="empty">찾는 문서가 없습니다</li>'}
function openS(){sx.classList.add('on');inp.value='';draw();inp.focus()}
function closeS(){sx.classList.remove('on')}
inp.addEventListener('input',draw);
document.addEventListener('keydown',function(e){var typing=/INPUT|TEXTAREA/.test(document.activeElement.tagName);
if(!sx.classList.contains('on')){if((e.key==='/'&&!typing)||(e.key==='k'&&(e.metaKey||e.ctrlKey))){e.preventDefault();openS()}return}
if(e.key==='Escape')closeS();else if(e.key==='Enter'&&res[hi])location.href=res[hi].u;else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();hi=Math.max(0,Math.min(res.length-1,hi+(e.key==='ArrowDown'?1:-1)));ul.querySelectorAll('a').forEach(function(a,i){a.classList.toggle('hi',i===hi)})}})
})()`

function headerHtml(currentTop: 'guide' | 'ref' | 'mcp' | 'log' | ''): string {
  const tn = (k: string, href: string, label: string) => `<a href="${href}"${currentTop === k ? ' aria-current="page"' : ''}>${label}</a>`
  return `<header class="top"><div class="in">
<button type="button" class="btn menu" aria-label="메뉴">메뉴</button>
<a class="logo" href="${DOCS_PATH}">유어딜<span>Developers</span></a>
<nav class="topnav">${tn('guide', pagePath('introduction'), '가이드')}${tn('ref', pagePath('deals-list'), 'API 레퍼런스')}${tn('mcp', pagePath('mcp'), 'MCP')}${tn('log', pagePath('changelog'), '변경 이력')}</nav>
<div class="right"><button type="button" class="sbtn" aria-label="문서 검색"><span class="sm">검색</span><span class="lbl">문서에서 찾기</span><kbd>/</kbd></button><a class="btn primary" href="${KEYS_URL}">API 키 받기</a></div>
</div></header>`
}

function topOf(p: DocPage): 'guide' | 'ref' | 'mcp' | 'log' | '' {
  if (p.slug === 'mcp') return 'mcp'
  if (p.slug === 'changelog') return 'log'
  return p.group === 'API 레퍼런스' ? 'ref' : 'guide'
}

export interface ShellOpts {
  title: string
  description: string
  canonical: string
  mdHref: string
  jsonLd: Array<Record<string, unknown>>
  body: string
}

export function shellHtml(o: ShellOpts): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${o.canonical}">
<link rel="alternate" type="text/markdown" href="${o.mdHref}" title="마크다운(AI 용)">
<link rel="alternate" type="application/json" href="${OPENAPI_URL}" title="OpenAPI">
<meta name="robots" content="index,follow,max-snippet:-1">
<meta property="og:type" content="article">
<meta property="og:site_name" content="유어딜 Developers">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:url" content="${o.canonical}">
<meta property="og:image" content="${OPEN_API_BASE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(o.title)}">
<meta name="twitter:description" content="${esc(o.description)}">
<link rel="icon" href="${OPEN_API_BASE}/favicon.ico">
${o.jsonLd.map((x) => `<script type="application/ld+json">${ldJson(x)}</script>`).join('\n')}
<style>${DOCS_SITE_CSS}</style>
</head>
<body>
${o.body}
<footer class="foot">유어딜 Developers · 갱신 ${DOCS_UPDATED} · <a href="${OPENAPI_URL}">OpenAPI</a> · <a href="${DOCS_MD_PATH}">전체 마크다운</a> · <a href="${OPEN_API_BASE}/terms">이용약관</a></footer>
<div class="sx" role="dialog" aria-label="문서 검색"><div class="box"><input type="search" placeholder="무엇을 찾으세요? 예: 소개비, 429, MCP" aria-label="검색어"><ul></ul></div></div>
<script type="application/json" id="sx-data">${searchIndex()}</script>
<script>${CLIENT_JS}</script>
</body>
</html>`
}

export function pageJsonLd(p: DocPage): Array<Record<string, unknown>> {
  const url = pageUrl(p.slug)
  const out: Array<Record<string, unknown>> = [
    {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: p.title,
      description: p.description,
      url,
      inLanguage: 'ko-KR',
      dateModified: DOCS_UPDATED,
      publisher: { '@type': 'Organization', name: '유어딜', url: `${OPEN_API_BASE}/` },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbItems(withCrumbRoot(OPEN_API_BASE, [{ name: '개발자 문서', url: `${OPEN_API_BASE}${DOCS_PATH}` }, { name: p.title, url }])),
    },
  ]
  if (p.slug === 'faq') {
    out.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: DOCS_FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    })
  }
  return out
}

export function aiLinks(mdUrl: string): string {
  const prompt = `${mdUrl} 문서를 읽고, 유어딜 API 로 내 서비스에 이 기능을 붙이는 코드를 만들어 줘.`
  return `<a class="btn" href="https://claude.ai/new?q=${encodeURIComponent(prompt)}" rel="nofollow noopener" target="_blank">Claude 에서 열기</a><a class="btn" href="https://chatgpt.com/?q=${encodeURIComponent(prompt)}" rel="nofollow noopener" target="_blank">ChatGPT 에서 열기</a>`
}

export function renderDocPageHtml(p: DocPage): string {
  codeSeq = 0
  const md = `${pagePath(p.slug)}.md`
  const { prev, next } = neighbors(p.slug)
  const main = [
    `<p class="crumb"><a href="${DOCS_PATH}">개발자 문서</a> / ${esc(p.group)}</p>`,
    `<h1>${esc(p.title)}</h1>`,
    `<p class="lead">${esc(p.description)}</p>`,
    `<div class="acts"><a class="btn" href="${md}">마크다운</a><button type="button" class="btn" data-copy-page="${md}">페이지 복사</button>${aiLinks(`${OPEN_API_BASE}${md}`)}</div>`,
    p.blocks.map(blockHtml).join(''),
    p.endpoint ? endpointMainHtml(p.endpoint) : '',
    `<nav class="pn" aria-label="이전 다음">${prev ? `<a href="${pagePath(prev.slug)}"><small>이전</small>${esc(prev.title)}</a>` : ''}${next ? `<a class="nx" href="${pagePath(next.slug)}"><small>다음</small>${esc(next.title)}</a>` : ''}</nav>`,
  ].join('')
  const aside = p.endpoint ? endpointAsideHtml(p.endpoint) : tocHtml(p)
  const body = `${headerHtml(topOf(p))}<div class="shell"><nav class="side" aria-label="문서 메뉴">${sideHtml(p.slug)}</nav><div class="page${p.endpoint ? '' : ' guide'}"><article class="doc">${main}</article><aside class="aside">${aside}</aside></div></div>`
  return shellHtml({ title: `${p.title} | 유어딜 Developers`, description: p.description, canonical: pageUrl(p.slug), mdHref: `${OPEN_API_BASE}${md}`, jsonLd: pageJsonLd(p), body })
}

export function renderHomeShell(hero: string, content: string, jsonLd: Array<Record<string, unknown>>, title: string, description: string): string {
  codeSeq = 0
  const body = `${headerHtml('')}<div class="shell"><nav class="side" aria-label="문서 메뉴">${sideHtml('')}</nav><div><section class="hero">${hero}</section><div class="home">${content}</div></div></div>`
  return shellHtml({ title, description, canonical: `${OPEN_API_BASE}${DOCS_PATH}`, mdHref: `${OPEN_API_BASE}${DOCS_MD_PATH}`, jsonLd, body })
}

export { blockHtml }

// ── 마크다운 ─────────────────────────────────────────────────────────
function blockMd(b: Block, h: string): string {
  switch (b.t) {
    case 'h': return `${h} ${b.text}`
    case 'p': return absLinks(b.text)
    case 'list': return b.items.map((i) => `- ${absLinks(i)}`).join('\n')
    case 'steps': return b.items.map((i, n) => `${n + 1}. ${absLinks(i)}`).join('\n')
    case 'note': return `> ${b.tone === 'warn' ? '주의' : '참고'}: ${absLinks(b.text)}`
    case 'cards': return b.items.map((c) => `- [${c.title}](${OPEN_API_BASE}${c.href}): ${c.text}`).join('\n')
    case 'code': return `${b.label ? `${b.label}:\n\n` : ''}\`\`\`${b.lang}\n${b.code}\n\`\`\``
    case 'tabs': return b.samples.map((s) => `${s.label}:\n\n\`\`\`${s.lang}\n${s.code}\n\`\`\``).join('\n\n')
    case 'table': return [`| ${b.head.join(' | ')} |`, `| ${b.head.map(() => '---').join(' | ')} |`, ...b.rows.map((r) => `| ${r.map((c) => absLinks(c).replace(/\|/g, '\\|')).join(' | ')} |`)].join('\n')
  }
}

function endpointMd(e: Endpoint, h: string): string {
  const parts: string[] = [`\`${e.method} ${API}${e.path}\` (${e.auth === 'key' ? 'API 키 필요, 서버 전용' : '인증 없음'})`]
  parts.push(`${h} 요청`, e.params.length
    ? ['| 파라미터 | 위치·형식 | 설명 |', '| --- | --- | --- |', ...e.params.map((p) => `| \`${p.name}\`${p.required ? ' (필수)' : ''} | ${p.in} · ${p.type} | ${absLinks(p.desc).replace(/\|/g, '\\|')} |`)].join('\n')
    : '파라미터가 없습니다.')
  parts.push(`${h} 응답`, ['| 필드 | 형식 | 설명 |', '| --- | --- | --- |', ...e.fields.map((f) => `| \`${f.name}\` | ${f.type.replace(/\|/g, '\\|')} | ${absLinks(f.desc).replace(/\|/g, '\\|')} |`)].join('\n'))
  if (e.errors.length) parts.push(`${h} 오류`, ['| 상태 | 언제 |', '| --- | --- |', ...e.errors.map(([s, w]) => `| ${s} | ${absLinks(w).replace(/\|/g, '\\|')} |`)].join('\n'))
  parts.push(`${h} 예시`, e.samples.map((s) => `${s.label}:\n\n\`\`\`${s.lang}\n${s.code}\n\`\`\``).join('\n\n'), `응답 예시:\n\n\`\`\`json\n${e.response}\n\`\`\``)
  return parts.join('\n\n')
}

/** 페이지 하나의 마크다운. level 은 제목 단계(단독 페이지 1, 전체 사본 안에선 2). */
export function renderDocPageMd(p: DocPage, level = 1): string {
  const h1 = '#'.repeat(level)
  const h2 = '#'.repeat(level + 1)
  const out = [`${h1} ${p.title}`, '', p.description, '']
  for (const b of p.blocks) out.push(blockMd(b, h2), '')
  if (p.endpoint) out.push(endpointMd(p.endpoint, h2), '')
  if (level === 1) out.push(`문서: ${pageUrl(p.slug)} · 전체 마크다운: ${OPEN_API_BASE}${DOCS_MD_PATH}`, '')
  return out.join('\n')
}
