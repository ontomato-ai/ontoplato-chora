// The full editor has its own theme. Package members also run directly in SDK panels.
export const memberTheme=`
.mx:not(.ce-root *){
 --ink:var(--sdk-text-color-primary,#19344c);--sub:var(--sdk-text-color-secondary,#61778b);
 --blue:var(--sdk-color-primary,#1565ac);--line:var(--sdk-border-color-lighter,#dde5ed);
 --mx-surface:var(--sdk-bg-color,white);--mx-hover:var(--sdk-fill-color-light,#ecf5ff);
 background:var(--sdk-bg-color-page,var(--sdk-bg-color,#f1f4f8));color:var(--ink);font-size:var(--text-sm,13px)
}
.mx:not(.ce-root *) :is(.mx-stage,.mx-side,.mx-widget,.mx-panel,.mx-pager,.mx-control,.mx-copy,.mx-detail,.mx-more-list,.mx-map-title,.mx-editor nav,.mx-mapblock,.mx-tools,.mx-legend){
 background-color:var(--mx-surface);border-color:var(--line);color:var(--ink)
}
.mx:not(.ce-root *) :is(button:not(.mx-primary,.maplibregl-ctrl button),select,input:not([type=checkbox], [type=color], [type=range])){
 background-color:var(--mx-surface);border-color:var(--sdk-border-color,#cfdbe7);color:var(--ink)
}
.mx:not(.ce-root *) :is(button:not(.mx-primary,.maplibregl-ctrl button):enabled:hover,button[aria-pressed=true],.mx-side li[data-current=true]){
 background:var(--mx-hover);color:var(--ink);border-color:var(--blue)
}
.mx:not(.ce-root *) :is(input,button,select,summary):focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.mx:not(.ce-root *) .mx-filters .mx-action:last-child{color:var(--ink)}
.mx:not(.ce-root *) .maplibregl-ctrl[data-chora-widget] button:has(svg){color:var(--ink);background:var(--mx-surface)}
.mx:not(.ce-root *) .maplibregl-ctrl[data-chora-widget] button:has(svg):hover{background:var(--mx-hover)}
.mx:not(.ce-root *) .mx-side li{border-color:var(--line)}
.mx:not(.ce-root *) [role=alert]{color:var(--sdk-color-danger-text,var(--ink))}
.mx:not(.ce-root *) .mx-widget>header{color:var(--sub)}
`;
export const cardTheme=`
.ci-box[data-follow-theme=true]:not(.ce-root *){
 --paper:var(--sdk-bg-color,white);--ink:var(--sdk-text-color-primary,#182c46);
 --divider:var(--sdk-border-color-light,#dfe5eb);--action:var(--sdk-color-primary,#1366b4);
 font-size:var(--text-sm,13px);box-shadow:0 0 0 1px var(--divider)
}
`;
