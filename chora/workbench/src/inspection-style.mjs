export const inspectionStyle=`
body.ix-page{margin:0;background:#f2f4f7}body.ix-page>h2,.saved-inspection:has(.ix)>h2{display:none}
.ix{container-type:inline-size;background:#f2f4f7;color:#18273c;--line:#dce2e9;font:14px/1.45 system-ui,"PingFang SC",sans-serif;--accent:#1369c0}
.ix *{box-sizing:border-box}
.ix :is(h2,h3,p){margin:0}.ix h2{font-size:19px;font-weight:650;letter-spacing:.3px}.ix h3{font-size:15px;font-weight:650}
.ix :is(small,.ix-choice){color:#55667b;font-size:12px}
.ix :is(button,select):focus-visible{outline:3px solid #1685dc;outline-offset:2px}
.ix :is(.ix-btn,select,.ix-chip,.ix-tools button){border:1px solid #d1d9e2;background:white;color:#253954;font:500 13px system-ui;border-radius:5px;padding:5px 9px;cursor:pointer;min-height:31px}
.ix select{padding:4px 5px;max-width:190px}
.ix :is(button,select):hover:not(:disabled){border-color:var(--accent)}
.ix button:disabled{opacity:.46;cursor:default}.ix button[aria-pressed=true],.ix button.ix-chip{color:var(--accent);border-color:currentColor;background:white}
.ix-head,.ix-tools,.ix-heading,.ix-choice,.ix-foot,.ix-key{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.ix-head{background:white;padding:15px 20px;border-bottom:1px solid var(--line);gap:18px}
.ix-head h2{margin-right:auto;display:flex;gap:11px;align-items:center}
.ix-head h2:before{content:'';display:block;width:6px;height:21px;border-radius:3px;background:var(--accent)}
.ix-key{font-size:13px;color:#536379;gap:6px}.ix-key strong{font-size:21px;font-variant-numeric:tabular-nums;color:#132340}
.ix-grid{display:grid;grid-template-columns:minmax(0,1fr) clamp(285px,25%,370px);padding:14px;gap:12px}
.ix-card{background:#fff;border:1px solid var(--line);border-radius:9px;overflow:hidden;min-width:0;box-shadow:0 1px 3px #11294e08}
.ix-tools,.ix-heading{padding:11px 14px;border-bottom:1px solid #e7eaf0;min-height:51px}
.ix-heading .ix-choice,.ix-tools .ix-choice:first-of-type{margin-left:auto}
.ix-tools{gap:8px}.ix-choice{gap:5px}.ix-time,.ix-detail,.ix-wide{grid-column:1/-1}
.ix-map{display:flex;flex-direction:column;--map-height:clamp(350px,43vh,560px)}
.ix-map>.ci-layer{display:flex;flex-direction:column;flex:1;position:relative}
.ix-map>.ci-layer>ul,.ix-map>.ci-layer>div[role=status]{display:none}
.ix-map .maplibregl-map{flex:1;min-height:var(--map-height);background:#e5ebf2}
.ix-map .maplibregl-ctrl-attrib{font-size:10px}
.ix-detail dialog{color:#18273c;max-width:min(440px,90%);padding:22px;border-radius:10px;border:1px solid var(--line);box-shadow:0 8px 35px #11294e33;overflow-wrap:anywhere}.ix-detail dialog p{margin:12px 0}.ix-detail dialog::backdrop{background:#14294455}
.ix-map .device-pin{background:var(--accent)!important;box-shadow:0 1px 4px #10284b50;outline:3px solid color-mix(in srgb,var(--accent) 15%,transparent)}
.ix-map .device-pin:hover,.ix-map .device-pin:focus{z-index:3;outline-width:8px}
.ix-foot{padding:8px 14px;color:#526176;font-size:12px;border-top:1px solid var(--line)}
.ix-dot{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--accent)}
.ix-rank{display:flex;flex-direction:column}.ix-rank>.ix-choice{padding:10px 14px;border-top:1px solid var(--line)}
.ix-rank>.ix-choice select{flex:1;max-width:none}
.ix-categories{flex:1 1 0;height:0;overflow:auto;padding:10px;min-height:240px;scrollbar-width:thin}
.ix-categories [data-chora-widget=BarWidgetUI]{overflow:auto}.ix-categories [data-chora-widget=BarWidgetUI]>div{min-width:100%}
.ix-line canvas{touch-action:pan-y}.ix-time .ix-heading{border:0;padding-bottom:0;min-height:42px}.ix-tip{position:absolute;top:18px;z-index:2;pointer-events:none;background:#142944;color:#fff;font:12px system-ui;border-radius:4px;padding:5px 8px}
.ix-line{position:relative;cursor:crosshair;touch-action:pan-y;padding:0 6px 6px}
.ix-detail{position:relative;padding:13px 16px}.ix-detail h3{display:inline-block}.ix-detail section>div>p{position:absolute;right:16px;top:13px;color:#516479}
.ix-detail [data-chora-widget]{margin-top:12px;max-height:390px;overflow:auto}
.ix-detail td,.ix-detail th{white-space:nowrap;text-align:left;font-size:13px}
.ix-detail td:first-child,.ix-detail td:last-child{overflow:hidden;max-width:15vw;text-overflow:ellipsis}
.ix-detail thead th{background:#f5f7fa;position:sticky;top:0;z-index:1}.ix-detail td :is(a,button){background:none;border:0;padding:0;color:#1267ae;text-decoration:underline}
.ix .rectangle-input{position:absolute;inset:0;z-index:5;touch-action:none;cursor:crosshair}.ix .rectangle-preview{position:absolute;pointer-events:none;border:2px solid var(--accent);background:#1277d21c}.ix .polygon-preview{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;fill:#148d8038;stroke:var(--accent)}
@container(max-width:880px){.ix-grid{grid-template-columns:minmax(0,1fr);padding:8px;gap:8px}.ix-head{padding:12px;gap:10px}.ix-head h2{width:100%}.ix-map{--map-height:330px}.ix-rank{height:355px}.ix-time{grid-row:2}.ix-tools .ix-choice:first-of-type{margin-left:0}.ix-detail td:first-child,.ix-detail td:last-child{max-width:128px}}
@container(max-width:540px){.ix-heading,.ix-tools{padding:9px;gap:7px}.ix-time .ix-heading .ix-choice{margin-left:0}.ix-key strong{font-size:17px}.ix-head h2{font-size:17px}.ix-map{--map-height:280px}.ix-foot{padding:7px 9px}}
`;
