export const style=`
dialog.chora-rp{position:fixed;inset:0;margin:0;padding:0;border:none;width:100vw;height:100dvh;max-width:none;max-height:none;overflow:hidden;color:#eaf7ff;background:#07121d;font:14px/1.55 system-ui;text-align:left;color-scheme:normal}
.chora-rp .rp-map,.chora-rp .rp-shade,.chora-rp .maplibregl-canvas{position:absolute;inset:0}
.chora-rp .rp-shade{pointer-events:none;background:linear-gradient(90deg,#030d18bd,transparent 31%,transparent 80%,#030c17a1),linear-gradient(#04101b99,transparent 27%,transparent 65%,#030b15ef)}
.chora-rp .rp-title,.chora-rp .rp-card,.chora-rp .rp-tools,.chora-rp .rp-bottom,.chora-rp .rp-status{position:absolute;z-index:4}
.chora-rp .rp-title{max-width:70%;left:3%;top:5%;text-shadow:0 2px 8px black}
.chora-rp b{display:block;font:600 12px/2 monospace;color:var(--action);letter-spacing:1px;white-space:pre}
.chora-rp strong{display:block;font:bold clamp(22px,2.2vw,42px)/1.65 system-ui}
.chora-rp .rp-title b{color:white}.chora-rp .rp-title span{color:#ffc796;font-size:13px}
.chora-rp .rp-tools{top:5%;right:3%;display:grid;gap:6px}
.chora-rp .rp-card,.chora-rp .rp-bottom,.chora-rp .rp-status{background:var(--paper);color:var(--ink);border:1px solid var(--line);box-shadow:0 12px 40px #0003;border-radius:var(--radius);backdrop-filter:blur(12px)}
.chora-rp .rp-card{top:30%;left:3%;width:min(23%,285px);padding:18px;border-left:2px solid var(--action)}
.chora-rp .rp-card b{white-space:normal;overflow-wrap:anywhere}.chora-rp .rp-title strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.chora-rp .rp-card strong{font-size:21px}
.chora-rp p{color:var(--ink)!important;margin:8px 0;line-height:1.8}
.chora-rp a{display:inline-block;margin-top:10px;color:var(--action)!important;font-size:12px}
.chora-rp .rp-bottom{bottom:3%;left:5%;width:90%;box-sizing:border-box;padding:12px 18px}
.chora-rp button{background:var(--paper)!important;color:var(--ink)!important;border:1px solid var(--rule)!important;padding:7px 13px;border-radius:4px;font:500 13px system-ui;cursor:pointer}
.chora-rp button:hover,.chora-rp button[aria-pressed=true]{color:var(--action)!important;background:var(--selected)!important;border-color:var(--action)!important}
.chora-rp .rp-tools button:nth-child(2)[aria-pressed=true]{color:var(--action)!important;border-color:var(--action)!important}
.chora-rp .rp-tools button:first-child{margin-bottom:15px}
.chora-rp .rp-row,.chora-rp .rp-cues{display:flex;gap:10px;align-items:center;overflow:auto}
.chora-rp .rp-row small{margin-left:auto;color:var(--mute)}
.chora-rp input{display:block;width:100%;margin:10px 0;accent-color:var(--action);cursor:pointer}
.chora-rp .rp-cues button{flex:1;white-space:nowrap}
.chora-rp .rp-status{left:50%;top:45%;transform:translate(-50%,-50%);padding:15px}
@media(max-width:930px){.chora-rp .rp-row small{display:none}.chora-rp .rp-cues,.chora-rp .rp-row{overflow:auto}.chora-rp button{white-space:nowrap}.chora-rp .rp-card{font-size:12px;max-height:30%;overflow:auto;width:32%;padding:9px}.chora-rp .rp-title{max-width:62%}}
@media(prefers-reduced-motion:no-preference){.chora-rp .rp-card{animation:rpSlide .45s ease-out}@keyframes rpSlide{from{opacity:0;transform:translateX(-14px)}}}
`;
