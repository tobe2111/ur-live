/**
 * 🎨 개발자 사이트(`/developers/*`) 스타일. 워커가 그리는 단독 HTML 이라 Tailwind 토큰을 못 쓴다.
 * 그래서 이메일·임베드·공유 카드처럼 `worker/utils` 에 둔다(소비자 React 화면의 hex 래칫 대상이 아니다).
 * 값은 `src/index.css` 토큰과 같은 값: 브랜드 #1C69EF(다크 글자 #4D8DF5) · 바탕 #F8F7FC / #11141C · 판 #FFFFFF / #1D1F29.
 * 3단: 왼쪽 메뉴(240) · 본문 · 오른쪽 코드 칸(레퍼런스) 또는 목차(가이드).
 */
export const DOCS_SITE_CSS = `
:root{--bg:#F8F7FC;--panel:#FFFFFF;--fg:#191B21;--sub:#5B6070;--faint:#8A8F9C;--rule:#E4E5EB;--brand:#1C69EF;--brandbg:rgba(28,105,239,.08);--code:#11141C;--codefg:#E6E8EF;--warn:#B54708;--warnbg:rgba(247,144,9,.10);--get:#0E9F6E}
@media (prefers-color-scheme:dark){:root{--bg:#11141C;--panel:#1D1F29;--fg:#EEF0F5;--sub:#A3A8B6;--faint:#7A7F8C;--rule:#2A2D38;--brand:#4D8DF5;--brandbg:rgba(77,141,245,.12);--code:#0B0D13;--warn:#F5A524;--warnbg:rgba(245,165,36,.10);--get:#34D399}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-padding-top:72px}
body{margin:0;background:var(--bg);color:var(--fg);font:400 15px/1.7 Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
a{color:var(--brand);text-decoration:none}a:hover{text-decoration:underline}
code{font:500 13px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--brandbg);padding:1px 4px;border-radius:4px}
.top{position:sticky;top:0;z-index:20;background:var(--bg);border-bottom:1px solid var(--rule)}
.top .in{height:56px;padding:0 20px;display:flex;align-items:center;gap:20px}
.logo{font-weight:700;font-size:16px;color:var(--fg);white-space:nowrap}.logo span{color:var(--brand);font-weight:600;margin-left:6px}
.topnav{display:flex;gap:16px;font-size:13px}.topnav a{color:var(--sub)}.topnav a[aria-current]{color:var(--fg);font-weight:600}
.top .right{margin-left:auto;display:flex;gap:8px;align-items:center}
.sbtn{white-space:nowrap;display:flex;align-items:center;gap:8px;min-width:200px;height:32px;padding:0 12px;border:1px solid var(--rule);border-radius:8px;background:var(--panel);color:var(--faint);font:inherit;font-size:13px;cursor:pointer}
.sbtn .sm{display:none}.sbtn kbd{margin-left:auto;font:500 12px ui-monospace,monospace;color:var(--faint)}
.btn{white-space:nowrap;display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:8px;font-size:13px;font-weight:600;border:1px solid var(--rule);color:var(--fg);background:var(--panel);cursor:pointer;font-family:inherit}
.btn:hover{text-decoration:none;border-color:var(--brand)}.btn.primary{background:var(--brand);border-color:var(--brand);color:#fff}
.menu{display:none}
.shell{display:grid;grid-template-columns:240px minmax(0,1fr);max-width:1440px;margin:0 auto}
.side{position:sticky;top:56px;height:calc(100vh - 56px);overflow:auto;padding:24px 16px 48px 20px;border-right:1px solid var(--rule);font-size:13px}
.side h4{margin:20px 0 6px;font-size:12px;font-weight:600;color:var(--faint)}.side h4:first-child{margin-top:0}
.side ul{list-style:none;margin:0;padding:0}.side li a{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:6px;color:var(--sub)}
.side li a:hover{background:var(--brandbg);text-decoration:none;color:var(--fg)}.side li a[aria-current]{background:var(--brandbg);color:var(--brand);font-weight:600}
.m{font:700 10px/1 ui-monospace,monospace;color:var(--get);letter-spacing:.02em}
.page{display:grid;grid-template-columns:minmax(0,1fr) 400px;gap:48px;padding:40px 40px 96px;min-width:0}
.page.guide{grid-template-columns:minmax(0,760px) 200px}
.doc{min-width:0}
.crumb{font-size:13px;color:var(--faint);margin:0 0 8px}
h1{font-size:34px;line-height:1.3;font-weight:700;margin:0 0 8px;letter-spacing:-.01em}
.lead{font-size:16px;color:var(--sub);margin:0 0 16px}
.acts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 32px}
h2{font-size:20px;font-weight:700;margin:40px 0 12px}h3{font-size:16px;font-weight:600;margin:28px 0 8px}
p,ul,ol{margin:0 0 16px}ul,ol{padding-left:20px}li{margin:4px 0}
.steps{counter-reset:s;list-style:none;padding:0}.steps li{counter-increment:s;position:relative;padding-left:36px;margin:0 0 12px}
.steps li::before{content:counter(s);position:absolute;left:0;top:2px;width:24px;height:24px;border-radius:50%;background:var(--brandbg);color:var(--brand);font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center}
.note{margin:0 0 16px;padding:12px 16px;border-radius:8px;background:var(--brandbg);font-size:14px}.note.warn{background:var(--warnbg)}
.note b{display:block;font-size:12px;color:var(--brand);margin-bottom:2px}.note.warn b{color:var(--warn)}
.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0 0 16px}
.cards a{display:block;padding:16px;border-radius:10px;background:var(--panel);border:1px solid var(--rule);color:var(--fg)}
.cards a:hover{border-color:var(--brand);text-decoration:none}.cards strong{display:block;font-size:15px;margin-bottom:2px}.cards span{font-size:13px;color:var(--sub)}
.tw{overflow:auto;margin:0 0 16px}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;vertical-align:top;padding:8px 12px 8px 0;border-bottom:1px solid var(--rule)}th{font-weight:600;color:var(--sub)}
td .ty{display:block;color:var(--faint);font-size:12px}.req{color:var(--warn);font-size:11px;font-weight:600;margin-left:4px}
.ep{display:flex;align-items:center;gap:10px;margin:0 0 24px;padding:10px 12px;border-radius:8px;background:var(--panel);border:1px solid var(--rule);font:500 13px ui-monospace,monospace;overflow:auto}
.ep .m{font-size:12px;padding:3px 6px;border-radius:4px;background:rgba(14,159,110,.12)}
.ep .auth{margin-left:auto;font:600 11px Pretendard,sans-serif;color:var(--sub);white-space:nowrap}
.code{margin:0 0 16px;border-radius:10px;overflow:hidden;background:var(--code)}
.code .bar{display:flex;align-items:center;gap:4px;padding:6px 8px 0 8px;border-bottom:1px solid #22252F;overflow:auto}
.code .bar span{padding:6px 8px;font-size:12px;color:#A3A8B6}
.tab{font:inherit;font-size:12px;color:#A3A8B6;background:none;border:0;border-bottom:2px solid transparent;padding:6px 8px;cursor:pointer;white-space:nowrap}
.tab[aria-selected=true]{color:#fff;border-bottom-color:#4D8DF5}
.cp,.try{margin-left:auto;font:inherit;font-size:12px;color:#E6E8EF;background:transparent;border:1px solid #3A3E4B;border-radius:6px;padding:2px 8px;cursor:pointer}
.try{margin-left:4px;border-color:#4D8DF5;color:#9CC0FF}
.code pre{margin:0;padding:16px;overflow:auto;max-height:520px}.code pre code{background:none;padding:0;color:var(--codefg);white-space:pre}
.aside{min-width:0}.sticky{position:sticky;top:80px}
.toc{font-size:13px}.toc b{display:block;color:var(--faint);font-size:12px;margin-bottom:8px}.toc a{display:block;color:var(--sub);padding:3px 0}
.pn{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:56px}
.pn a{display:block;padding:12px 16px;border:1px solid var(--rule);border-radius:10px;color:var(--fg)}.pn a:hover{border-color:var(--brand);text-decoration:none}
.pn small{display:block;color:var(--faint);font-size:12px}.pn .nx{text-align:right;grid-column:2}
.foot{border-top:1px solid var(--rule);color:var(--faint);font-size:12px;padding:24px 20px}
.hero{padding:56px 40px 0;max-width:1080px}.hero h1{font-size:40px}.hero .lead{font-size:17px;max-width:640px}
.home{padding:0 40px 96px;max-width:1080px}.home .cards{grid-template-columns:repeat(3,minmax(0,1fr))}
.sx{position:fixed;inset:0;z-index:50;background:rgba(10,12,18,.45);display:none;align-items:flex-start;justify-content:center;padding-top:12vh}
.sx.on{display:flex}.sx .box{width:min(640px,92vw);background:var(--panel);border-radius:12px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.25)}
.sx input{width:100%;border:0;border-bottom:1px solid var(--rule);padding:16px;font:inherit;font-size:16px;background:transparent;color:var(--fg);outline:none}
.sx ul{list-style:none;margin:0;padding:8px;max-height:56vh;overflow:auto}.sx li a{display:block;padding:10px 12px;border-radius:8px;color:var(--fg)}
.sx li a:hover,.sx li a.hi{background:var(--brandbg);text-decoration:none}.sx li small{display:block;color:var(--faint);font-size:12px}
.sx .empty{padding:16px;color:var(--faint);font-size:14px}
@media (max-width:1180px){.page{grid-template-columns:minmax(0,1fr)}.page.guide{grid-template-columns:minmax(0,1fr)}.toc{display:none}.sticky{position:static}}
@media (max-width:860px){.shell{display:block}.side{display:none;position:static;height:auto;border-right:0;border-bottom:1px solid var(--rule)}.side.open{display:block}
.menu{display:inline-flex}.topnav{display:none}.top .in{gap:8px;padding:0 12px}.logo{font-size:15px}.logo span{margin-left:4px}.sbtn{min-width:0}.sbtn .sm{display:inline}.sbtn .lbl,.sbtn kbd{display:none}.page,.hero,.home{padding-left:20px;padding-right:20px}h1,.hero h1{font-size:28px}.cards,.home .cards{grid-template-columns:1fr}}
`
