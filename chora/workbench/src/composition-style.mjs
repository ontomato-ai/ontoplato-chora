export const compositionStyle=`
body.cp-page{margin:0;background:#f4f6f9;color:#172f44}
body.cp-page>h2{display:none}
.cp{container-type:inline-size;font:14px/1.45 system-ui,sans-serif;color:#162f46;--accent:#08685e}
.cp *{box-sizing:border-box}
.cp>header,.cp .cp-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.cp>header{padding:12px 16px;background:white;border-bottom:1px solid #dce4e9}
.cp h2,.cp h3{margin:0;font-weight:650;overflow-wrap:anywhere}
.cp h2{flex:1;font-size:18px;min-width:150px}
.cp h3{font-size:15px;margin-bottom:10px}
.cp :is(button,select):focus-visible{outline:3px solid #0686c2;outline-offset:2px}
.cp :is(.cp-btn,.cp-tools button,.ix-choice select,.ix-chip){background:white;color:#184660;border:1px solid #cbd9e2;padding:6px 9px;border-radius:6px;font:inherit;cursor:pointer;max-width:100%}
.cp button:disabled{opacity:.5;cursor:default}
.cp .cp-tools button[aria-pressed=true]{background:#e2f2eb}
.cp-grid{display:grid;gap:12px;padding:12px;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr))}
.cp-grid[data-layout=split]{grid-template-columns:repeat(2,minmax(0,1fr))}
.cp-grid[data-layout=stack],.cp-grid[data-layout=fullscreen]{grid-template-columns:minmax(0,1fr)}
.cp-grid[data-layout=grid]{grid-template-columns:repeat(var(--columns),minmax(0,1fr));grid-auto-rows:minmax(90px,auto)}
.cp-grid[data-layout=auto]>.cp-wide{grid-column:1/-1}
.cp-grid>article{min-width:0;position:relative;background:white;border:1px solid #dce4e9;border-radius:10px;padding:14px;overflow:auto;scrollbar-width:thin}
.cp-grid>article[data-map]{padding:8px;display:flex;flex-direction:column;isolation:isolate}
.cp-grid .cp-tools{margin:0 0 8px;font-size:13px}
.cp-grid :is(.chora-selection-map,.ci-layer){display:flex;flex:1;flex-direction:column}
.cp-grid .ci-map{min-height:360px}
.cp-grid .ci-map>.maplibregl-map{height:auto!important}
.cp-grid .ci-layer>ul{display:none}
.cp-grid .ci-layer>div[role=status]{margin:5px 0 0;color:#526678}
.cp-grid[data-layout=fullscreen]{padding:0}
.cp-grid[data-layout=fullscreen]>article[data-map]{min-height:calc(100dvh - 62px);border:none;border-radius:0}
.cp .cp-floating{position:absolute;top:112px;right:52px;z-index:8;width:min(322px,calc(100% - 70px));max-height:calc(100% - 208px);overflow:auto;background:white;border-radius:8px;box-shadow:0 4px 22px #10203938}
.cp .cp-floating[data-side=left]{right:auto;left:52px}
.cp .cp-floating>.cp-btn{float:right;margin:4px}
.cp .ix-line{position:relative;touch-action:pan-y}
.cp .ix-heading{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.cp .ix-tip{position:absolute;top:18px;z-index:2;pointer-events:none;background:#142944;color:#fff;padding:6px;border-radius:4px}
.cp .ix-choice{display:flex;align-items:center;gap:6px;max-width:100%}
.cp .ix-choice select{min-width:0}
.cp .cp-table,.cp-grid>article:is([data-component=CategoryShare],[data-component=CategoryList],[data-component=ChoraCategory]){max-height:490px}
.cp-grid [data-component=FlowArcs]>section{display:flex;flex:1;flex-direction:column}
.cp-grid [data-component=FlowArcs] .maplibregl-map{flex:1;min-height:340px}
.cp-grid .maplibregl-ctrl-attrib{font-size:10px}
.cp-grid:not([data-layout=fullscreen])>article[data-map]{min-height:410px}
.cp-grid .cp-floating .ci-box{box-shadow:none}
.cp-grid .cp-floating>.cp-btn{position:absolute;z-index:1;top:7px;right:7px;font-size:16px;border:0}
.cp-grid .cp-floating .ci-box{padding-right:42px}
.cp-grid .cp-floating .ci-box li>:last-child{max-width:58%}
.cp-grid .cp-floating:focus-within{outline:2px solid #08685e}
.cp td,.cp th{white-space:nowrap;text-align:left;font-size:13px}
.cp .cp-table td button{color:#1167a2;border:none;text-decoration:underline}
.cp [role=alert]{color:#982e1e}
.cp .cp-heading+section>h3,.cp .cp-heading+section>.ix-heading>h3{display:none}
@container(max-width:700px){
.cp-grid{gap:8px;padding:8px}
.cp-grid:is([data-layout=grid],[data-layout=split]){grid-template-columns:minmax(0,1fr)}
.cp-grid>article{grid-column:auto!important;grid-row:auto!important;padding:10px}
.cp-grid .ci-map{min-height:320px}
.cp>header{padding:10px}.cp h2{font-size:16px}
}
`;
