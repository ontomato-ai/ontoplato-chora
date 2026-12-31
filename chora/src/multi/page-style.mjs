import {memberTheme} from './standalone-theme.mjs';
import {reportStyle} from './report-style.mjs';
const subsetSelector=typeof CHORA_PORTABLE_PREVIEW!=='undefined'&&CHORA_PORTABLE_PREVIEW?
  '[data-widget^=countsubset]':':is([data-widget=alarmCount],[data-widget^=countsubset])';
export const css=`
.mx .mx-track-workspace{container-type:inline-size;min-width:0}
.mx .mx-track-line .mx-moving-color{display:inline-block;width:18px;height:5px;vertical-align:3px;margin:0 5px;border-radius:2px}
.mx .mx-track-workspace .mx-history-bar input[type=range]{margin-inline:0;box-sizing:border-box}
.mx .mx-track-tools{font-size:12px;line-height:1.55;margin-top:7px;border-top:1px solid var(--line);padding-top:7px}
.mx .mx-track-line,.mx .mx-track-line label,.mx .mx-track-key{display:flex;gap:6px;align-items:center;min-width:0;max-width:100%;flex-wrap:wrap}
.mx .mx-track-line button,.mx .mx-track-line select,.mx .mx-track-line input{font:inherit;color:inherit;min-width:0;max-width:100%;padding:4px 8px;border:1px solid var(--line);border-radius:6px;background:transparent}
.mx .mx-track-line input[type=number]{width:88px}
.mx .mx-track-line select{max-width:min(220px,100%)}
.mx .mx-track-line button[aria-expanded=true],.mx .mx-track-line button:not(:disabled):hover{background:#086b73;color:white}
.mx .mx-track-line button:disabled{opacity:.5}
.mx .mx-track-key{gap:1px}
.mx .mx-track-detail{margin-top:6px;padding:9px;background:color-mix(in srgb,#1e9589 6%,transparent);border-radius:7px}
.mx .mx-track-detail>.mx-track-line+.mx-track-line{margin-top:7px}
.mx .mx-track-feed{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(350px,100%),1fr));gap:4px;max-height:118px;overflow:auto;flex:1 0 100%;font-variant-numeric:tabular-nums}
.mx .mx-track-feed button{text-align:left}
.mx .mx-track-line [role=alert],.mx .mx-motion-bar [role=alert]{color:#a35d0c}
@container(max-width:650px){
 .mx .mx-track-workspace .mx-history-bar{gap:6px}
 .mx .mx-track-workspace .mx-history-bar input[type=range]{flex:1 0 100%}
 .mx .mx-track-tools .mx-track-line>label{flex:1 1 165px;justify-content:space-between}
 .mx .mx-track-tools .mx-track-line>label select{flex:1 1 85px}
}
@container(min-width:1150px){
 .mx .mx-track-workspace:not(:has(.mx-track-detail)):not(:has(input[type=datetime-local])){display:flex;flex-wrap:wrap;align-items:center;gap:8px}
 .mx .mx-track-workspace .mx-history-bar{flex:1 1 560px}
 .mx .mx-track-workspace:not(:has(.mx-track-detail)) .mx-track-tools{border:0;padding:0;margin:0}
 .mx .mx-work.mx-configured:not(.mx-edit):has(.mx-follow-list)>.mx-region:has(.mx-follow-list):not(.mx-emphasis){flex-basis:clamp(244px,22%,360px)}
}
.mx .mx-motion-bar,.mx .mx-history-bar,.mx .mx-follow-list .mx-motion-pager{display:flex;align-items:center;gap:7px 12px;flex-wrap:wrap;font-size:12px;line-height:1.55;min-width:0}
.mx .mx-motion-bar{padding:8px 12px;border:1px solid var(--line);border-radius:9px;margin:0 0 9px;background:color-mix(in srgb,#16879d 6%,transparent)}
.mx .mx-motion-bar strong{color:#08786f}.mx .mx-motion-bar strong.mx-past{color:#a45a0a}
.mx .mx-motion-bar b{margin-left:auto}.mx .mx-moving-target{font-weight:600}
.mx .mx-history-bar input[type=range]{accent-color:#097d88;flex:1 1 160px;min-width:100px;max-width:100%}
.mx .mx-motion-bar button[aria-pressed=true],.mx .mx-history-bar button:first-of-type{background:#07687b;color:#fff;border-color:#07687b}
.mx .mx-history-bar time{font-variant-numeric:tabular-nums;font-weight:600}
.mx .mx-history-bar input,.mx .mx-history-bar select,.mx .mx-motion-bar select{font:inherit;min-width:0;max-width:100%;padding:5px;color:inherit;background:transparent;border:1px solid var(--line);border-radius:6px}
.mx .mx-history-bar [role=alert]{color:#b64232}
.mx .mx-moving-rows{max-height:310px;overflow-y:auto;overscroll-behavior:contain}
.mx .mx-moving-row{display:flex;align-items:center;gap:6px;border-bottom:1px solid var(--line);padding-inline:4px}
.mx .mx-moving-row.selected,.mx .mx-moving-row:hover{background:color-mix(in srgb,#1592be 12%,transparent)}
.mx .mx-moving-row input[type=checkbox]{width:15px;height:15px;flex:none;accent-color:#07687b}
.mx .mx-moving-row button{flex:auto;min-width:0;background:transparent;border:0;text-align:left;padding:8px 4px;color:inherit;display:grid;gap:3px;line-height:1.35}
.mx .mx-moving-row button>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.mx .mx-moving-row small{font-variant-numeric:tabular-nums;opacity:.88}
.mx .mx-moving-row .mx-moving-color{display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:50%;vertical-align:1px}
.mx .mx-moving-row .mx-moving-color.mx-moving-path{width:18px;height:4px;vertical-align:3px;border-radius:2px}
.mx .mx-follow-list .mx-path-note{display:block;padding:6px 2px;color:var(--sub)}
.mx .mx-moving-rows .mx-moving-row button{grid-template-columns:minmax(0,1fr);border:0;box-shadow:none;padding:5px 3px;background:transparent}
.mx .mx-moving-row button small[title]{white-space:normal;text-wrap:pretty;line-height:1.25}
.mx .mx-follow-list .mx-motion-pager{border-bottom:1px solid var(--line)}
.mx .mx-follow-list .mx-moving-rows{max-height:clamp(170px,28vh,310px)}
.mx .mx-moving-rows .mx-moving-row.selected button{background:transparent}
.mx:has(>.mx-motion-bar) .mx-top .mx-bar>.mx-panel-body>.mx-widget{padding:7px 10px;align-content:center}
.mx:has(>.mx-motion-bar) .mx-top .mx-bar>.mx-panel-body>.mx-widget:has(.mx-input){flex:1 1 180px;min-width:0;order:0}
.mx:has(>.mx-motion-bar) .mx-top .mx-bar>.mx-panel-body>.mx-widget[data-widget-type=ChoraCategoryControl]{flex:2 1 320px;display:block}
.mx:has(>.mx-motion-bar) .mx-top .mx-bar>.mx-panel-body>.mx-widget[data-widget-type=ChoraDateRangeControl]{flex:1.3 1 270px}
.mx:has(>.mx-motion-bar) .mx-top .mx-panel-body>.mx-widget>.mx-input{gap:4px}
.mx:has(>.mx-motion-bar) .mx-top .mx-panel-body>.mx-widget>.mx-input button{padding:4px 7px;font-size:12px;min-height:27px}
.mx:has(>.mx-motion-bar) .mx-top .mx-panel-body>.mx-widget>.mx-input input{font-size:12px;padding:4px 6px;max-width:100%;min-width:0}
.mx:has(>.mx-motion-bar) .mx-top .mx-panel-body>.mx-widget>header strong{white-space:nowrap}
.mx:has(>.mx-motion-bar) .mx-top .mx-panel-body>.mx-widget>header{display:flex;align-items:center;margin:0 0 4px;line-height:1.4}
.mx:has(>.mx-motion-bar) .mx-top .mx-panel-body>.mx-widget>header small{position:static}
.mx:has(>.mx-motion-bar) .mx-motion-bar{padding:5px 10px;gap:4px 10px}
.mx:has(>.mx-motion-bar) .mx-bottom:has(.mx-history-bar){margin-top:7px}
.mx:has(>.mx-motion-bar) .mx-bottom .mx-panel-body>.mx-widget:has(.mx-history-bar){padding:8px 10px}
@container (min-width:801px){
 .mx:has(>.mx-motion-bar) .mx-work.mx-configured:not(.mx-edit):not(:has(.mx-emphasis)){display:flex;flex-wrap:nowrap;flex-direction:row;gap:8px}
 .mx:has(>.mx-motion-bar) .mx-work.mx-configured:not(.mx-edit)>.mx-region:not(.mx-emphasis){flex:0 0 clamp(200px,23%,280px);max-height:54vh;order:0;min-width:0}
 .mx:has(>.mx-motion-bar) .mx-work.mx-configured:not(.mx-edit)>.mx-region:has(.mx-follow-list){flex-basis:clamp(214px,24%,324px)}
 .mx:has(>.mx-motion-bar) .mx-work.mx-configured:not(.mx-edit)>.mx-stage{flex:1 1 0;min-width:0;order:0}
 .mx:has(>.mx-motion-bar) .mx-work.mx-configured:not(.mx-edit) .mx-canvas{height:clamp(325px,38vh,550px)}
 .mx:has(>.mx-motion-bar) .mx-work.mx-configured:not(.mx-edit) .mx-mapblock>.mx-default-tools{padding:4px}
}
.mx .mx-follow-list .mx-motion-pager{gap:4px;padding-bottom:6px}.mx .mx-follow-list .mx-motion-pager button{padding:3px 5px;font-size:11px}
.mx .mx-follow-list .mx-motion-pager strong{margin-right:auto}
.mx:has(.mx-motion-bar) .mx-widget[data-widget-type=ChoraPlayback] {min-width:0;grid-column:1/-1}
.mx:has(.mx-motion-bar) .mx-widget:has(.mx-history-bar)>header{margin-bottom:5px}
.mx:has(.mx-motion-bar) .mx-bottom .mx-panel-body:has(.mx-history-bar){display:grid;grid-template-columns:minmax(0,1fr)}
.mx:has(.mx-motion-bar) .mx-configured>.mx-stage{min-height:390px}
.mx:has(.mx-motion-bar) .mx-widget:has(.mx-follow-list){min-height:145px}
@container(max-width:800px){.mx:has(.mx-motion-bar) .mx-work:not(.mx-edit){flex-direction:column}.mx:has(.mx-motion-bar) .mx-work:not(.mx-edit)>.mx-stage{order:-1}.mx:has(.mx-motion-bar) .mx-work>.mx-region{width:100%;max-height:300px}}

.app-flow{width:min(1100px,96vw);max-height:92vh;overflow:auto;background:#f7fbfa;color:#163b3c;border:1px solid #87a8a4;border-radius:10px;padding:1.3rem}.app-flow::backdrop{background:#081c25a8}.app-flow h2{margin-top:0}.app-flow nav,.app-flow footer,.flow-board{display:flex;gap:.5rem;flex-wrap:wrap}.flow-board{margin:1rem 0;padding:1rem;background:#e6efed;align-items:center}.flow-board small{display:block}.app-flow button[aria-pressed=true]{outline:3px solid #e4a03e}.flow-props{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));align-items:end;gap:.6rem}.flow-preview{overflow:auto;max-height:28vh}.flow-preview table{border-collapse:collapse;white-space:nowrap;font-size:.85rem}.flow-preview td,.flow-preview th{padding:.3rem .5rem;border:1px solid #cad7d6}.app-flow footer{justify-content:flex-end}
.mx .qa-map{position:absolute;right:10px;top:10px;z-index:6;width:min(316px,calc(100% - 20px));max-height:calc(100% - 20px);overflow:auto;overscroll-behavior:contain;display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:12px;border-radius:12px;background:#fff;color:#163d40;box-shadow:0 3px 18px #122f4430;border:1px solid #d5e4e3;font:13px/1.5 system-ui}
.mx .qa-row{display:flex;align-items:center;gap:4px}.mx .qa-row span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mx .qa-map .qa-row>*{flex-shrink:0;white-space:nowrap;padding:4px 5px;font-size:12px}
.mx .qa-map .qa-row input,.mx .qa-map .qa-row span{flex:1;min-width:0}
.mx .qa-map .qa-row:first-child button{flex:1;font-weight:600}
.mx .qa-map .qa-row:first-child button:nth-last-child(-n+2){flex:none;font-size:18px;border:none;padding:0 6px}
.mx .qa-map button[aria-pressed=true]{background:#006f68;color:white;border-color:#006f68}
.mx .qa-map input[type=range]{width:100%;accent-color:#007a74;margin:0;padding:0}
.mx .qa-map [role=status]{color:#00655f;background:#edf7f5;border-radius:6px;padding:7px 9px}
.mx .qa-map details button{display:block;width:100%;margin-top:4px;text-align:left;overflow-wrap:anywhere}
 .mx .qa-feedback{display:flex;gap:4px;align-items:start}.mx .qa-feedback [role=status]{flex:1;min-width:0}
.mx .qa-pair{width:min(304px,calc(100% - 16px));top:8px;right:8px;gap:4px;padding:6px;border-radius:9px}
.mx .qa-pair .qa-row:first-child{gap:3px;flex-wrap:wrap}
.mx .qa-pair .qa-row:first-child>*{font-size:12px;padding:3px}
.mx .qa-pair .qa-row:first-child button{flex:none}
.mx .qa-pair .qa-row:first-child button:nth-last-child(-n+2){padding:0 4px}
.mx .qa-pair .qa-feedback>*{font-size:12px;padding:4px 6px}
.mx .qa-pair .qa-list{max-height:105px;overflow:auto;overscroll-behavior:contain}
.mx .qa-mini{width:auto;max-width:calc(100% - 20px);display:flex;align-items:center;padding:5px}
.mx .qa-map .qa-row:has(input){flex-wrap:wrap}.mx .qa-map .qa-row input{min-width:55px}
.mx .qa-grip{width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid #007a74;box-shadow:0 1px 5px #0004;cursor:grab}
.mx .mx-canvas:has(.qa-map) .maplibregl-canvas{cursor:crosshair}
body.mx-preview{margin:0;background:#f1f4f8}body.mx-preview>h2{display:none}
.mx{--ink:#19344c;--line:#dde5ed;--blue:#1565ac;--sub:#61778b;box-sizing:border-box;background:#f1f4f8;color:var(--ink);font:13px/1.55 system-ui,sans-serif;padding:12px;min-width:0;container-type:inline-size}
.mx *{box-sizing:border-box}.mx h2,.mx h3,.mx h4,.mx p{margin:0}.mx h2{font-size:19px;letter-spacing:.2px;margin-right:auto}.mx h4{font-size:13px;padding:8px 0}
.mx small{font-size:12px;color:var(--sub)}.mx [role=alert]{color:#ad451d;padding:6px}
.mx button,.mx select,.mx input:not([type=checkbox]){font:inherit;line-height:1.4;border:1px solid #cfdbe7;border-radius:5px;background:white;color:var(--ink);min-width:0;padding:5px 8px;max-width:100%}
.mx input[type=checkbox]{accent-color:var(--blue);cursor:pointer}.mx button,.mx summary{cursor:pointer}
.mx button:hover,.mx button[aria-pressed=true]{background:#ecf5ff;border-color:#7db3ed;color:var(--blue)}
.mx button:disabled{opacity:.48;cursor:default}.mx button.mx-primary{background:var(--blue);border-color:var(--blue);color:white}
.mx button:focus-visible,.mx select:focus-visible{outline:2px solid #358ae2;outline-offset:2px}
.mx-head,.mx-row,.mx-tools,.mx-legend,.mx-widget>header,.mx-pager,.mx-message{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.mx-head{padding:8px 2px 14px}
.mx .mx-read-notice{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:12px 14px;margin:0 0 12px;border:1px solid #edcd95;border-radius:9px;background:#fffaed;color:#744300;overflow-wrap:anywhere}
.mx-read-notice>div{flex:1 1 360px;min-width:0}.mx-read-notice p{margin-top:4px}.mx-read-notice b{font-weight:500}
.mx .mx-read-notice button{border-color:#c7a469;color:#66400c}.mx-read-note{color:var(--sub);padding:6px 0}
.mx-map-title{padding:8px 14px;background:#f7fafc;border-bottom:1px solid var(--line)}
.mx-mapblock+.mx-mapblock{border-left:1px solid var(--line)}
.mx-copy{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:14px 16px;margin-bottom:14px;border:1px solid var(--line);border-radius:10px;background:white}
.mx-copy label{display:flex;gap:8px;align-items:center}.mx-copy input{width:min(290px,55vw)}.mx-copy small{color:var(--sub);flex:1;min-width:180px}.mx-message{padding:8px;background:#e2f1ff;margin-bottom:10px}
.mx-work{display:grid;gap:10px;grid-template-columns:216px minmax(0,1fr);align-items:stretch}
.mx-work.mx-edit{grid-template-columns:216px minmax(0,1fr) 278px}
.mx-stage,.mx-side,.mx-widget{background:white;min-width:0;border-radius:10px;border:1px solid var(--line);overflow:hidden}
.mx-side{padding:9px 11px;overflow:auto;max-height:600px}
.mx-side .mx-layer-order{display:inline-flex;flex:none;gap:2px}
.mx-side .mx-row .mx-layer-order button.mx-order{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:5px;background:transparent;color:inherit}
.mx-side .mx-row .mx-layer-order button.mx-order:disabled{opacity:.25;cursor:default}
.mx-side .mx-row .mx-layer-order button.mx-order:enabled:is(:hover,:focus-visible){background:var(--accent-wash,#e9f2ff);color:var(--action,#145ad5)}
.mx-side .mx-order-help{display:block;line-height:1.55;margin-top:5px}
.mx-side ul{margin:6px 0;padding:0;list-style:none;display:block}
.mx-side li{display:block;padding:7px 0;border-top:1px solid #ecf0f5}
.mx-side li[data-current=true]{background:#edf5fd}
.mx-side button.mx-layer-name{background:none;border:0;flex:1;text-align:left;padding:4px 0;overflow-wrap:anywhere}
.mx-side .mx-row{gap:4px}.mx-side .mx-row button{font-size:12px;padding:4px}
.mx-side i,.mx-legend i{display:inline-block;width:9px;height:9px;border-radius:50%;vertical-align:middle}
.mx-legend i{width:19px;border-radius:3px;margin-right:5px}.mx-legend{gap:14px;padding:9px 14px;color:var(--sub);font-size:12px}
.mx-tools{padding:8px 10px;border-bottom:1px solid var(--line)}.mx-tools select{margin-left:auto}
.mx-mapblock .mx-canvas{height:clamp(390px,50vh,640px);width:100%;isolation:isolate}
.mx .maplibregl-ctrl-group button{padding:0;border:0;background:transparent}
.mx .maplibregl-ctrl-group button:hover{background:#eff5fc}
.mx .rectangle-input{position:absolute;inset:0;z-index:5;touch-action:none;cursor:crosshair}
.mx .rectangle-preview{position:absolute;border:2px solid #1676d1;background:#1676d11a;pointer-events:none}
.mx .polygon-preview{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;fill:#148d8038;stroke:#086c65}
.mx-pager{position:absolute;z-index:8;bottom:26px;left:50%;transform:translateX(-50%);min-width:max-content;background:white;border-radius:6px;box-shadow:0 2px 12px #18354c30;padding:5px}
.mx-widgets{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:10px;margin-top:10px}
.mx-widget{padding:12px;max-height:420px;overflow:auto}.mx-wide{grid-column:1/-1}
.mx-widget>header{justify-content:space-between;margin-bottom:10px;font-size:15px}
.mx .ix-line{position:relative;height:180px}.mx .ix-heading{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.mx .ix-heading h3{display:none}.mx .ix-heading label{margin-left:auto}.mx .ix-tip{position:absolute;pointer-events:none;top:0;background:white;box-shadow:0 2px 14px #16304424;padding:6px;z-index:2}
.mx-field{display:grid;grid-template-columns:85px minmax(0,1fr);align-items:center;margin:6px 0;gap:3px;font-size:12px}
.mx-field input[type=color]{width:100%;height:32px}.mx-field input[type=checkbox]{justify-self:start}
.mx-add,.mx details,.mx-attr{padding:8px 0;border-bottom:1px solid var(--line)}
.mx-editor nav{display:flex;position:sticky;top:0;background:white;gap:3px;padding-bottom:8px;z-index:1}
.mx-editor nav button{flex:1;font-size:12px;padding:6px 1px}.mx-attr{display:flex;flex-wrap:wrap;gap:3px}
.mx-attr b{flex:1}.mx-attr input{width:55%}.mx-attr button{font-size:11px}
.mx-detail{position:fixed;inset:6%;background:white;border:1px solid var(--line);box-shadow:0 0 0 100vw #112b4766;z-index:100;padding:14px;border-radius:10px}
.mx-detail iframe{width:100%;height:90%;border:0}
@container(max-width:950px){.mx-work.mx-edit{grid-template-columns:180px minmax(0,1fr)}.mx-editor{grid-column:1/-1;max-height:340px}}
@container(max-width:680px){.mx-work,.mx-work.mx-edit{display:flex;flex-direction:column}.mx-side{max-height:220px}.mx-editor{max-height:370px}.mx-head h2{width:100%}.mx-pager{font-size:11px}.mx-head button,.mx-tools button{font-size:12px}.mx-legend{gap:7px}}
`;
export const layoutCss=`
.mx-custom .map-scope button:nth-last-child(-n+2),.mx-custom .mx-tools,.mx-custom .maplibregl-ctrl-group:has(.maplibregl-ctrl-zoom-in),.mx-custom [data-chora-widget="FeatureSelectionWidgetUI"]{display:none}
.mx-work.mx-configured{display:flex;align-items:stretch}
.mx-configured>.mx-side{flex:0 0 214px}.mx-configured>.mx-editor{flex-basis:284px}
.mx-configured>.mx-stage{flex:1;display:flex;flex-wrap:wrap;align-content:stretch}
.mx-stage>.mx-legend{flex:1 0 100%;min-width:0}
.mx-configured .mx-mapblock{min-width:min(100%,330px);flex:1;display:flex;flex-direction:column}
.mx-configured .mx-canvas{flex:1 0 auto}
.mx-region,.mx-stack,.mx-panel-body{display:grid;min-width:0;align-content:start;gap:10px}
.mx-region:empty{display:none}.mx-top{margin-bottom:10px}.mx-bottom{margin-top:10px}.mx-bottom .mx-widgets{margin:0}
.mx-left,.mx-right{flex:0 1 300px;max-height:74vh;overflow:auto}
.mx-panel-body{grid-template-columns:repeat(var(--columns),minmax(0,1fr))}
.mx-bar>.mx-panel-body,.mx-top>.mx-stack{display:flex;flex-wrap:wrap;align-items:stretch}
.mx-bar>.mx-panel-body>*{flex:1 1 200px}
.mx-control{min-width:0;border-radius:9px;background:white;border:1px solid var(--line);padding:9px}
.mx-control>.mx-side{border:0;padding:0}.mx-control .mx-legend{padding:3px}
.mx-control .mx-field{grid-template-columns:auto 1fr}.mx-input input{flex:1 1 110px}
.mx-editor .mx-field{grid-template-columns:95px minmax(0,1fr)}.mx-control .mx-field{grid-template-columns:auto minmax(0,1fr)}
.mx-panel>.mx-panel-body>.mx-widget{padding:10px}.mx-bar .mx-widget>header{margin-bottom:4px;font-size:13px}
.mx-corner{position:absolute;z-index:3;max-height:45%;overflow:auto;max-width:min(320px,46%);border-radius:10px;box-shadow:0 4px 18px #122f491a}
.mx-top-left,.mx-top-right{top:12px}.mx-bottom-left,.mx-bottom-right{bottom:36px}
.mx-top-left,.mx-bottom-left{left:12px}.mx-top-right,.mx-bottom-right{right:12px}
.mx-float{padding:6px;background:#ffffffed}.mx-float .mx-control{border:0}
.mx-editor nav{flex-wrap:wrap}.mx-editor nav button{min-width:34px}
.mx:fullscreen{overflow:auto}
.mx-bottom .mx-widget[data-widget-type=ChoraTable]{max-height:none}
.mx-left:has(.mx-layer-name){flex-basis:218px}
.mx-side button.mx-layer-name[aria-pressed=false]{color:var(--sub)}
.mx-top .ix-line:has(.ix-tip){height:auto}
.mx-top .ix-heading label+label{margin-left:0}
.mx-top .mx-widget[data-widget-type=ChoraTimeSeries]{padding:8px 12px}
.mx-top .mx-widget[data-widget-type=ChoraTimeSeries]>header{margin-bottom:3px}
.mx-top>.mx-stack .mx-control{padding:6px}
@container(min-width:781px){
 .mx-work.mx-configured.mx-edit{display:grid;grid-template-columns:clamp(174px,20%,214px) minmax(0,1fr) 284px}
 .mx-configured.mx-edit>.mx-editor{grid-column:3;grid-row:1;max-height:70vh}
 .mx-configured.mx-edit>.mx-stage{grid-column:2;grid-row:1}
 .mx-configured.mx-edit>.mx-side:not(.mx-editor){grid-column:1;grid-row:1;max-height:70vh}
 .mx-configured.mx-edit>.mx-region{grid-column:1/-1;max-height:none}
 .mx-configured.mx-edit>.mx-region .mx-panel-body{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}
}
@container(max-width:780px){.mx-configured.mx-edit>.mx-editor{order:-1}.mx-configured.mx-edit>.mx-side{flex-basis:auto}.mx-top .ix-heading label{margin-left:0}}
@container(max-width:780px){.mx-work.mx-configured{flex-direction:column}.mx-configured>.mx-stage{min-width:0!important}.mx-left,.mx-right,.mx-configured>.mx-side{flex-basis:auto}.mx-panel-body{grid-template-columns:1fr}.mx-corner{max-width:60%}}
.mx-widget>section[data-chora-widget]>h3{display:none}
.mx-widget[data-widget-type=ChoraRange] .MuiSlider-root{margin-top:20px}
.mx-widget[data-widget-type=ChoraRange] .MuiInputBase-root input[type=number]{border:0;padding:4px 8px}
.mx-widget[data-widget-type=ChoraFormula]>header{margin-bottom:3px;color:#536c80;font-size:13px}
.mx-widget[data-widget-type=ChoraFormula] .MuiTypography-root{font-size:28px;line-height:1.25;font-weight:650;font-variant-numeric:tabular-nums;color:#16435e}
.mx-preview>.mx-snapshot{padding:10px 15px 0;color:#50687c;font:13px/1.5 system-ui,sans-serif}
.mx-preview:has(>.mx-snapshot) .mx{--blue:#08776d}
.mx-preview:has(>.mx-snapshot) .mx-head{padding:0 2px 10px}
.mx-preview:has(>.mx-snapshot) .mx-head h2{font-size:20px}
.mx-preview:has(>.mx-snapshot) .mx-top>.mx-stack{justify-content:space-between;gap:6px}
.mx-preview:has(>.mx-snapshot) .mx-control{padding:0;border:0;background:transparent}
.mx-preview:has(>.mx-snapshot) .mx-widget[data-widget-type=ChoraFormula]{border-top:3px solid #168779;padding:10px 16px}
.mx-preview:has(>.mx-snapshot) ${subsetSelector}.mx-widget{border-top-color:#d58731}
.mx-preview:has(>.mx-snapshot) ${subsetSelector} .MuiTypography-root{color:#a15311}
.mx-preview:has(>.mx-snapshot) .mx-mapblock .mx-canvas{height:clamp(380px,40vh,500px)}
.mx-preview:has(>.mx-snapshot) .mx-right{flex-basis:30%;min-width:290px;max-height:none}
.mx-preview:has(>.mx-snapshot) .mx-right,.mx-preview:has(>.mx-snapshot) .mx-right .mx-stack{align-content:stretch}
.mx-preview:has(>.mx-snapshot) .mx-right .mx-widget{max-height:clamp(380px,40vh,500px)}
.mx-preview:has(>.mx-snapshot) .mx-widget[data-widget-type=ChoraTable]{max-height:500px}
.mx-preview:has(>.mx-snapshot) .mx-widget table{white-space:nowrap}
.mx-preview:has(>.mx-snapshot) .mx-widget [role=status]{padding:12px 0;color:var(--sub)}
.mx-preview:has(>.mx-snapshot) .mx-top>.mx-stack .mx-row{gap:4px}
.mx-preview:has(>.mx-snapshot) .mx-widget .ix-line{height:150px}
.mx-preview:has(>.mx-snapshot) .mx-widget .ix-heading label{max-width:100%}
.mx-preview:has(>.mx-snapshot) .mx-widget .ix-heading select{max-width:calc(100% - 3em)}
@container(max-width:780px){
 .mx-preview:has(>.mx-snapshot) .mx-top>.mx-stack button{font-size:12px;padding:5px 6px}
 .mx-preview:has(>.mx-snapshot) .mx-top .mx-panel-body{grid-template-columns:repeat(2,minmax(0,1fr))}
 .mx-preview:has(>.mx-snapshot) .mx-top .mx-panel-body>:last-child:nth-child(odd){grid-column:1/-1}
 .mx-preview:has(>.mx-snapshot) .mx-right{min-width:0;flex-basis:auto}
 .mx-preview:has(>.mx-snapshot) .mx-mapblock .mx-canvas{height:330px}
}
.mx .mx-work:not(.mx-edit)>.mx-emphasis{min-width:0;max-height:none;align-content:start}
.mx .mx-work:not(.mx-edit)[data-layout=primary]>.mx-emphasis{flex:1.8 1 0}
.mx .mx-work:not(.mx-edit)[data-layout=split]>.mx-emphasis{flex:1 1 0}
.mx-emphasis .mx-widget{max-height:68vh}
.mx .mx-emphasis .mx-widget[data-widget-type=ChoraTimeSeries] .ix-line{height:auto}
.mx .mx-emphasis .mx-widget>header{font-size:17px}
.mx-work[data-layout=compare]>.mx-stage{gap:8px;background:transparent;border:0}
.mx-work[data-layout=compare] .mx-mapblock{background:white;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.mx-work[data-layout=compare] .mx-map-title{overflow-wrap:anywhere;flex:1}
/* Two existing 330px map blocks plus the 8px comparison gap fit a chat pane. */
@container(max-width:667px){
 .mx-work[data-layout=compare]>.mx-stage{flex-direction:column}
}
@container(min-width:668px) and (max-width:780px){
 .mx-top .mx-grid>.mx-panel-body:has(>.mx-control:nth-child(2):last-child .mx-geo-tools){
   grid-template-columns:repeat(2,minmax(0,1fr))
 }
 .mx-work[data-layout=compare] .mx-mapblock .mx-canvas{max-height:clamp(340px,48vh,460px)}
}
@container(max-width:780px){
 .mx .mx-work:not(.mx-edit)[data-layout]>.mx-emphasis{flex:0 0 auto;order:-1}
 .mx .mx-emphasis .mx-widget[data-widget-type=ChoraTable] table{white-space:nowrap}
}
${reportStyle}
.mx-key-choice{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 8px}
.mx .mx-key-choice select{grid-column:1/-1;width:100%;height:34px;background:#f3f8fb;font-weight:550;font-size:12px}
.mx .mx-key-choice small{color:#3f5e72;overflow-wrap:anywhere}
.mx .mx-key-choice button{font-size:12px;padding:2px 8px}
.mx-top:has(>.mx-panel:nth-child(2) .mx-key-choice){gap:8px}
.mx-top:has(.mx-key-choice)>.mx-panel:not(:has(.mx-key-choice)){grid-column:1/-1}
.mx-top .mx-panel:has(.mx-key-choice){min-width:0;background:#fff;border-radius:10px;border:1px solid var(--line);border-top:3px solid #08776d;overflow:hidden}
.mx-top .mx-panel:nth-child(2):has(.mx-key-choice){border-top-color:#426bb2}
.mx .mx-top .mx-panel:has(.mx-key-choice)>.mx-panel-body{grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:#e6edf2}
.mx-top .mx-widget:has(.mx-key-choice){grid-column:1/-1}
.mx .mx-top .mx-panel:has(.mx-key-choice) .mx-widget[data-widget]{padding:7px 11px;border:0;border-radius:0}
.mx .mx-top .mx-panel:has(.mx-key-choice) .mx-widget>header{margin:0 0 3px;line-height:1.4;font-size:12px}
.mx .mx-top .mx-panel:has(.mx-key-choice) .mx-widget .MuiTypography-root{font-size:var(--ce-number-size,21px)}
.mx .mx-top .mx-panel:has(.mx-key-choice) [data-widget-type=ChoraFormula]{display:flex;flex-direction:column;justify-content:space-between}
.mx .mx-top .mx-panel:has(.mx-key-choice) [data-widget-type=ChoraFormula]>header strong{white-space:normal;overflow-wrap:anywhere}
@container(min-width:668px){
 .mx-top:has(>.mx-panel:nth-child(2) .mx-key-choice){grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container(min-width:1300px){
 .mx .mx-top .mx-panel:has(.mx-key-choice)>.mx-panel-body:has(>:nth-child(5):last-child){grid-template-columns:repeat(4,minmax(0,1fr))}
}
.mx .mx-ai-toggle,.mx .mx-send{display:inline-flex;gap:6px;align-items:center;justify-content:center;font-weight:600}
.mx button.mx-ai-toggle:not(:disabled):hover,.mx button.mx-send:not(:disabled):hover{filter:brightness(.92)}
.mx .mx-request{padding:14px 16px;background:#fff;border:1px solid var(--line);border-radius:12px;margin-bottom:14px}
.mx .mx-prompt{display:flex;align-items:center;gap:10px;background:#f7fafb;border:1px solid #c5d5dd;border-radius:10px;padding:8px 10px 8px 14px}
.mx .mx-prompt:focus-within{border-color:var(--blue);box-shadow:0 0 0 3px #00847a13;background:#fff}
.mx .mx-prompt textarea{min-width:0;flex:1;resize:vertical;max-height:12em;font:inherit;font-size:14px;line-height:1.55;background:none;border:0;outline:0;color:var(--ink);padding:0}
.mx .mx-prompt textarea::placeholder{color:#63788a}
.mx button.mx-send{border-radius:8px;padding:8px 14px}
.mx .mx-ideas{margin-top:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.mx .mx-ideas button{color:var(--sub);background:#f4f7f9;border:1px solid transparent;border-radius:16px;font-size:12px;padding:5px 11px}
.mx .mx-ideas button:hover{color:var(--blue);border-color:currentColor}
.mx .mx-ideas small{margin-left:auto}
.mx .mx-request>p{padding:8px 0 0}
.mx .mx-more{position:relative;margin-left:auto}
.mx .mx-head h2~.mx-more{margin-left:0}
.mx .mx-more-list:not([hidden]){position:absolute;right:0;top:calc(100% + 5px);z-index:50;display:grid;padding:5px;width:158px;background:white;border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 26px #10283d20}
.mx .mx-more-list button{border:0;text-align:left;padding:8px 12px}
.mx .mx-head .mx-more>button{letter-spacing:2px}
.mx .mx-ai{overflow-wrap:anywhere}
@container(max-width:680px){
 .mx .mx-request{padding:10px}
 .mx .mx-ideas{gap:5px}
 .mx .mx-ideas small{width:100%}
 .mx button.mx-send{padding:9px}
 .mx button.mx-send span{display:none}
 .mx .mx-head h2~.mx-more{margin-left:auto}
 .mx .mx-ai{padding:14px}
}
${memberTheme}
`;
