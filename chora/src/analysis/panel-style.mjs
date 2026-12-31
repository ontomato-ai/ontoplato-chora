export const analysisStyle=`
.sa-window{width:min(1360px,96vw);max-width:96vw;height:min(960px,94dvh);max-height:94dvh;border:1px solid var(--line);border-radius:14px;background:#f3f6f9;color:var(--ink);padding:0;box-shadow:0 12px 52px #0c253833}
.sa-window::backdrop{background:#0e223968}.sa-window[open]{display:flex;flex-direction:column}
.sa-window>header,.sa-toolbar,.sa-steps,.sa-legend,.sa-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.sa-window>header{padding:14px 18px;background:white;border-bottom:1px solid var(--line)}
.sa-window>header strong{font-size:18px;margin-right:auto}.sa-window button,.sa-field select,.sa-field input{min-height:34px}
.sa-window .sa-open{background:#006c64;color:white;border-color:#006c64}.sa-window .sa-open:hover{background:#005750;color:white}
.sa-window :focus-visible{outline:2px solid #007b74;outline-offset:2px}
.sa-layout{flex:1;min-height:0;display:grid;grid-template-columns:282px minmax(0,1fr);gap:12px;padding:12px}
.sa-side,.sa-data,.sa-chart{background:white;border:1px solid var(--line);border-radius:10px;overflow:auto;min-width:0}
.sa-side{display:flex;flex-direction:column;gap:12px;padding:15px}.sa-side>*{flex-shrink:0}.sa-line{display:block}
.sa-field{display:flex;flex-direction:column;gap:4px;line-height:1.55}.sa-field>span{font-size:12px;color:#425870;font-weight:600}
.sa-field input,.sa-field select{width:100%}.sa-toggle{display:flex;gap:6px;align-items:center}
.sa-actions{border-top:1px solid var(--line);padding-top:12px}.sa-steps>button{padding:6px 8px}
.sa-content{display:grid;grid-template-rows:minmax(245px,1.7fr) minmax(150px,1fr);gap:12px;min-width:0;min-height:0;overflow:auto}
.sa-chart{display:flex;flex-direction:column;overflow:hidden}.sa-toolbar{padding:8px 10px}.sa-toolbar .sa-toolbar{padding:0}.sa-window [hidden]{display:none}
.sa-map{flex:1;min-height:150px;position:relative;background:#e6eeed}.sa-map .maplibregl-ctrl button{min-height:24px}
.sa-data{display:flex;flex-direction:column;padding:12px 14px;gap:8px}.sa-data>header{display:flex;gap:12px;align-items:center;justify-content:space-between;font-size:14px;color:#095e5a;flex-wrap:wrap}
.sa-legend{font-size:12px;color:var(--sub)}.sa-legend i{display:inline-block;width:12px;height:10px;margin-right:4px;border-radius:2px}
.sa-scroll{overflow:auto;min-height:70px}.sa-table{border-collapse:collapse;font-variant-numeric:tabular-nums;width:100%;text-align:left}
.sa-table td,.sa-table th{border-bottom:1px solid #e1e9ee;padding:7px 10px;white-space:nowrap;max-width:420px;overflow:auto}
.sa-table th{background:#f3f7fa;position:sticky;top:0;z-index:1}.sa-table tr[aria-selected=true]{background:#e2f5f2}.sa-table button{padding:0 6px;min-height:25px}
.sa-pages{display:flex;align-items:center;justify-content:flex-end;gap:10px}
.sa-window .sa-upload{display:inline-flex;align-items:center;border:1px solid #cfdbe7;border-radius:6px;padding:6px 10px;cursor:pointer;background:white}
.sa-upload:focus-within{outline:2px solid #087c72}.sa-upload input{position:absolute;width:1px;height:1px;opacity:0}
@media(max-width:740px){.sa-window[open]{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;border-radius:0;overflow:auto;display:block}.sa-window>header{position:sticky;top:0;z-index:6;padding:8px}.sa-layout{display:flex;flex-direction:column;gap:8px;padding:8px}.sa-side{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:10px}.sa-side>*:not(.sa-field){grid-column:1/-1}.sa-content{display:flex;flex-direction:column;overflow:visible}.sa-chart{height:365px}.sa-data{max-height:400px}.sa-window>header strong{font-size:16px;flex-basis:55%}.sa-window>header button:last-child{order:-1}.sa-window>header strong{order:-2}.sa-side>.sa-field:first-child{grid-column:1/-1}.sa-window input,.sa-window select{font-size:16px}}
`;
