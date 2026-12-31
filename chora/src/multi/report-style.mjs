// A wide table dock is shared by the live map, saved preview and conversation.
export const reportStyle=`
.mx:is(.mx-report,:has(.mx-details)){
  --ink:#162f42;--blue:#006d68;--sub:#526a7b;--line:#d9e3ea;
  background:#f2f6f8;padding:clamp(10px,1.25vw,22px);color:var(--ink)
}
.mx:is(.mx-report,:has(.mx-details)) .mx-head{padding:2px 0 15px;gap:8px}
.mx:is(.mx-report,:has(.mx-details)) .mx-head h2{font-size:20px;letter-spacing:.01em;overflow-wrap:anywhere}
.mx:is(.mx-report,:has(.mx-details)) .mx-head h2:before{content:'';display:inline-block;width:4px;height:.95em;vertical-align:-.07em;border-radius:3px;background:#078479;margin-right:9px}
.mx:is(.mx-report,:has(.mx-details)) .mx-head button{min-height:32px;padding-inline:12px;border-radius:7px}
.mx:is(.mx-report,:has(.mx-details)) .mx-top .mx-bar>.mx-panel-body{gap:0;background:white;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget{border:0;border-radius:0;padding:14px 20px;flex:1 1 150px;box-shadow:inset 1px 0 #e7edf1;max-height:220px}
.mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget:first-child{box-shadow:none}
.mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget>header{color:var(--sub);font-size:13px;margin-bottom:5px}
.mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget strong{font-weight:550}
.mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget .MuiTypography-root{font-size:27px;line-height:1.22;font-weight:650;color:#105552}
.mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget:has(.mx-input){flex:1.5 1 372px;order:1}
.mx:is(.mx-report,:has(.mx-details)) .mx-input input{flex:1 1 120px;min-height:32px;background:#f8fafb}
.mx:is(.mx-report,:has(.mx-details)) .mx-top>.mx-stack{align-items:center;gap:7px;background:#fff;padding:6px 10px;border:1px solid var(--line);border-radius:10px}
.mx:is(.mx-report,:has(.mx-details)) .mx-top>.mx-stack>.mx-control{max-width:100%;padding:0;border:none}
.mx:is(.mx-report,:has(.mx-details)) .mx-top>.mx-stack .mx-row{gap:4px}
.mx:is(.mx-report,:has(.mx-details)) .mx-top>.mx-stack button{border-color:transparent;padding:6px 9px;font-weight:500}
.mx:is(.mx-report,:has(.mx-details)) .mx-top>.mx-stack button:not(:disabled):hover{background:#e8f5f2;color:#00645e}
.mx:is(.mx-report,:has(.mx-details)) .mx-top>.mx-stack .mx-filters button{background:#eaf6f4;color:#07645e}
.mx:is(.mx-report,:has(.mx-details)) .mx-work:not(.mx-edit):not(:has(.mx-emphasis)) .mx-canvas{height:clamp(340px,43vh,550px)}
.mx.mx-report:not(:has(.mx-details,.mx-widget,.mx-side)) .mx-work:not(.mx-edit) .mx-canvas{height:clamp(340px,calc(100vh - 176px),820px)}
.mx.mx-report:has(.mx-top):not(:has(.mx-details,.mx-bottom .mx-widget,.mx-side)) .mx-work:not(.mx-edit) .mx-canvas{height:clamp(340px,calc(100vh - 250px),720px)}
.mx:is(.mx-report,:has(.mx-details)) .mx-stage{border-radius:12px}
.mx .mx-emphasis :is(td,th,td button){white-space:nowrap}
.mx:is(.mx-report,:has(.mx-details)) .mx-right:not(.mx-emphasis){flex-basis:clamp(260px,21%,360px);max-height:62vh}
.mx:is(.mx-report,:has(.mx-details)) .mx-left:has(.mx-layer-name){flex-basis:200px}
.mx:is(.mx-report,:has(.mx-details)) .mx-side{background:white}
.mx:is(.mx-report,:has(.mx-details)) .mx-bottom .ix-line{height:152px}
.mx:is(.mx-report,:has(.mx-details)) .mx-panel,.mx:is(.mx-report,:has(.mx-details)) .mx-stack{min-width:0}
.mx .mx-details{min-width:0;max-width:100%;border-radius:12px;border:1px solid var(--line);background:white;overflow:hidden}
.mx-details [role=tablist]{display:flex;gap:16px;overflow-x:auto;align-items:center;padding:0 16px;border-bottom:1px solid var(--line)}
.mx .mx-details button[role=tab]{flex:none;background:transparent;color:var(--sub);border:none;border-radius:0;border-bottom:3px solid transparent;padding:14px 4px 11px;font-size:14px;font-weight:600;white-space:nowrap}
.mx .mx-details button[role=tab][aria-selected=true]{border-color:#008278;color:#006861}
.mx .mx-details button[role=tab]:hover{color:#006861}
.mx .mx-details [role=tab] span{display:inline-block;margin-left:8px;background:#edf1f5;padding:1px 8px;font-size:12px;border-radius:12px;font-variant-numeric:tabular-nums}
.mx .mx-details [aria-selected=true] span{background:#dff4ee}
.mx .mx-details :focus-visible{outline:2px solid #07877e;outline-offset:-3px}
.mx .mx-details [role=tabpanel][hidden]{display:none}
.mx .mx-details .mx-widget{padding:0;border:0;border-radius:0;overflow:visible;max-height:none}
.mx .mx-details .mx-widget>header{display:none}
.mx .mx-details .MuiTableContainer-root{overflow:auto;max-height:min(58vh,600px);overscroll-behavior-x:contain}
.mx .mx-details table{width:100%;table-layout:auto}
.mx .mx-details table :is(th,td){text-align:left;white-space:nowrap;font-size:13px;color:var(--ink);padding:10px 16px;border-bottom:1px solid #e6edf2}
.mx .mx-details table th{background:#f4f8fa;color:#476074;font-weight:600}
.mx .mx-details table tr:hover td{background:#eff8f6}
.mx .mx-details td p{max-width:38em;white-space:normal;overflow-wrap:anywhere;line-height:1.55}
.mx .mx-details td button{white-space:nowrap;color:#006e69;background:none;border:none;padding:2px 0;font-weight:550;font-variant-numeric:tabular-nums}
.mx .mx-details td button:hover{text-decoration:underline}
.mx .mx-details :is([role=status],.mx-read-note){padding:26px;text-align:center;color:var(--sub)}
.mx button.mx-action{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;border:0;background:transparent;border-radius:7px;padding:6px 9px;font-weight:500}
.mx .mx-action svg{flex:none}
.mx .mx-action[data-tool]:is([data-tool=in],[data-tool=out],[data-tool=world],[data-tool=fit],[data-tool=pitch]) span{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.mx .mx-geo-tools .mx-field{display:flex;align-items:center;gap:6px;margin:0;padding:0 4px;color:var(--sub)}
.mx .mx-geo-tools select{background:#f5f8fa;border-color:transparent;border-radius:6px}
.mx .mx-geo-tools button.mx-action:hover:not(:disabled),.mx button.mx-action:hover:not(:disabled){background:#e2f3f0;color:#005e5a}
.mx .mx-geo-tools button.mx-action[aria-pressed=true]{background:#006d68;color:white}
.mx .mx-filters .mx-action:last-child{background:transparent;color:#425969}
.mx .mx-control:has(>.mx-filters){order:2;margin-left:auto}
.mx .mx-top .mx-control:has(>.mx-geo-tools){max-width:100%}
.mx .mx-input button[aria-pressed]{border:none;border-radius:6px;background:#f0f4f6;padding:7px 14px;color:#34525e}
.mx .mx-input button[aria-pressed=true]{color:#fff;background:#006d68}
.mx .mx-input button[aria-pressed=false]:hover{background:#d9eeec}
.mx .mx-widget:has(.ix-time) .ix-heading h3{display:none}
.mx .ix-single{display:flex;align-items:center;gap:16px;padding:14px 0 6px}
.mx .ix-single:before,.mx .ix-single:after{content:'';flex:1;height:1px;background:var(--line)}
.mx .ix-single button{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;padding:10px 20px;border:1px solid #b6dfd9;background:#eff9f7;color:#00635d;border-radius:10px}
.mx .ix-single button:before{content:'';width:9px;height:9px;border-radius:50%;background:currentColor}
.mx .ix-single button:is(:hover,[aria-pressed=true]){background:#006d68;color:white}
.mx .ix-single strong{font-size:24px;font-weight:650;line-height:1.3;font-variant-numeric:tabular-nums}
.mx .ix-single time{font-weight:550;font-size:14px;margin-right:8px}
.mx .mx-details td button{border-radius:0}
.mx .mx-details td button:hover{background:transparent}
.mx .mx-top>.mx-stack .mx-geo-tools button[aria-pressed=true]{background:#006d68;color:#fff}
@container(max-width:780px){
 .mx .mx-action[data-tool] span{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 .mx .mx-geo-tools .mx-field{margin-left:auto}
 .mx .mx-control:has(>.mx-filters){margin-left:0}
}
@container(max-width:1000px){
 .mx:is(.mx-report,:has(.mx-details)) .mx-work.mx-configured:not(:has(.mx-emphasis)){flex-wrap:wrap}
 .mx:is(.mx-report,:has(.mx-details)) .mx-right:not(.mx-emphasis){flex:1 1 100%;max-height:none}
 .mx:is(.mx-report,:has(.mx-details)) .mx-right:not(.mx-emphasis)>.mx-stack{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
}
@container(max-width:780px){
 .mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget{padding:10px 12px;flex:1 1 100px}
 .mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget[data-widget-type=ChoraFormula]{flex-basis:145px;min-width:min(145px,100%)}
 .mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget[data-widget-type=ChoraFormula] .MuiTypography-root{font-size:23px;white-space:normal;overflow-wrap:anywhere}
 .mx:is(.mx-report,:has(.mx-details)) .mx-bar .mx-widget:has(.mx-input){flex:1 1 100%;border-top:1px solid var(--line)}
 .mx:is(.mx-report,:has(.mx-details)) .mx-top>.mx-stack{gap:4px;padding:6px}
 .mx:is(.mx-report,:has(.mx-details)) .mx-top>.mx-stack button{font-size:12px;padding:5px 6px}
 .mx:is(.mx-report,:has(.mx-details)) .mx-work.mx-configured:not(:has(.mx-emphasis)){flex-wrap:nowrap}
 .mx:is(.mx-report,:has(.mx-details)) .mx-work:not(:has(.mx-emphasis)) .mx-stage{order:-1}
 .mx:is(.mx-report,:has(.mx-details)) .mx-left:has(.mx-layer-name),.mx:is(.mx-report,:has(.mx-details)) .mx-right:not(.mx-emphasis){flex:0 0 auto}
 .mx:is(.mx-report,:has(.mx-details)) .mx-work .mx-canvas{height:350px}
 .mx-details [role=tablist]{gap:10px;padding:0 8px}
 .mx .mx-details button[role=tab]{font-size:13px}
 .mx .mx-details table :is(th,td){padding:9px 12px}
}

.mx.mx-report .mx-widget[data-widget-type=ChoraFormula][data-value-color=true] .MuiTypography-root{color:var(--ce-number-color)}
.mx.mx-report .mx-widget[data-widget-type=ChoraFormula][data-value-size=true] .MuiTypography-root{font-size:var(--ce-number-size);line-height:1.15}
.mx .mx-widget[data-card-size=true]{min-width:0;align-self:start}
`;
