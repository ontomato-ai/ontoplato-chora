// Resolve SDK colours before passing them to canvas-based charts.
export function platformTheme(base,style){
  const token=name=>style.getPropertyValue(name).trim();
  const primary=token('--sdk-text-color-primary'),secondary=token('--sdk-text-color-secondary');
  const paper=token('--sdk-bg-color'),divider=token('--sdk-border-color-light');
  if(!primary||!secondary||!paper||!divider)return base;
  const {palette,typography}=base;
  const caption={fontSize:token('--text-xs')||'12px',fontFamily:style.fontFamily};
  const cell=base.components?.MuiTableCell;
  const table={...cell,styleOverrides:{...cell?.styleOverrides,
    stickyHeader:{backgroundColor:token('--sdk-fill-color-light')||paper,color:primary}}};
  return {...base,components:{...base.components,MuiTableCell:table},palette:{...palette,divider,
    grey:{...palette.grey,900:primary},
    text:{...palette.text,primary,secondary},
    background:{...palette.background,paper,default:paper},
    // CARTO uses these neutral shades for chart axes and separators.
    black:{...palette.black,4:divider,40:secondary,60:secondary}},
    typography:{...typography,fontFamily:style.fontFamily,
      caption:{...typography.caption,...caption},
      overline:{...typography.overline,...caption},
      overlineDelicate:{...typography.overlineDelicate,...caption,color:secondary}}};
}
