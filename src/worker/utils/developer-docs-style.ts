/**
 * 🎨 개발자 문서(`/developers`) 스타일 — 워커가 그리는 단독 HTML 이라 Tailwind 토큰을 못 쓴다.
 * 다른 서버 페이지(embed·og·메일)처럼 값은 `src/index.css` 토큰과 같은 값으로 손으로 맞췄다:
 * 브랜드 #1C69EF(다크 글자 #4D8DF5) · 바탕 #F8F7FC / #11141C · 카드 #FFFFFF / #1D1F29 계열.
 */
export const DEVELOPER_DOCS_CSS = `
:root{--bg:#F8F7FC;--fg:#191B21;--sub:#5B6070;--rule:#E4E5EB;--brand:#1C69EF;--code:#11141C;--codefg:#E6E8EF}
@media (prefers-color-scheme:dark){:root{--bg:#11141C;--fg:#EEF0F5;--sub:#A3A8B6;--rule:#2A2D38;--brand:#4D8DF5;--code:#0B0D13}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:400 15px/1.7 Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
a{color:var(--brand);text-decoration:none}a:hover{text-decoration:underline}
header{border-bottom:1px solid var(--rule)}
.bar{max-width:1080px;margin:0 auto;padding:16px 20px;display:flex;gap:12px;align-items:center}
.bar .logo{font-weight:700;font-size:16px;color:var(--fg)}.bar .tag{color:var(--sub);font-size:13px}
.bar nav{margin-left:auto;display:flex;gap:16px;font-size:13px}
.wrap{max-width:1080px;margin:0 auto;padding:0 20px;display:grid;grid-template-columns:200px minmax(0,1fr);gap:48px}
aside{position:sticky;top:0;align-self:start;padding:40px 0;font-size:13px}
aside ol{list-style:none;margin:0;padding:0}aside li{margin:0 0 8px}aside a{color:var(--sub)}
main{padding:40px 0 96px;max-width:760px}
h1{font-size:34px;line-height:1.3;font-weight:700;margin:0 0 12px;letter-spacing:-.01em}
.lead{font-size:16px;color:var(--sub);margin:0 0 24px}
.ctas{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}
.ctas a{display:inline-block;padding:8px 16px;border-radius:8px;font-size:13px;font-weight:600;border:1px solid var(--rule);color:var(--fg)}
.ctas a.primary{background:var(--brand);border-color:var(--brand);color:#fff}
h2{font-size:24px;font-weight:700;margin:64px 0 16px;padding-top:24px;border-top:1px solid var(--rule)}
p,ul{margin:0 0 16px}ul{padding-left:20px}li{margin:4px 0}
code{font:500 13px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:rgba(28,105,239,.08);padding:1px 4px;border-radius:4px}
.code{margin:0 0 16px;border-radius:8px;overflow:hidden;background:var(--code)}
.code figcaption{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;font-size:12px;color:#A3A8B6;border-bottom:1px solid #22252F}
.code button{font:inherit;font-size:12px;color:#E6E8EF;background:transparent;border:1px solid #3A3E4B;border-radius:6px;padding:2px 8px;cursor:pointer}
.code pre{margin:0;padding:16px;overflow:auto}.code pre code{background:none;padding:0;color:var(--codefg);white-space:pre}
.tw{overflow:auto;margin:0 0 16px}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;vertical-align:top;padding:8px 12px 8px 0;border-bottom:1px solid var(--rule)}th{font-weight:600;color:var(--sub)}
details{border-bottom:1px solid var(--rule);padding:12px 0}summary{font-weight:600;cursor:pointer}details p{margin:8px 0 0;color:var(--sub)}
footer{border-top:1px solid var(--rule);color:var(--sub);font-size:12px}footer .bar{padding:24px 20px}
@media (max-width:860px){.wrap{display:block}aside{display:none}h1{font-size:28px}}
`
