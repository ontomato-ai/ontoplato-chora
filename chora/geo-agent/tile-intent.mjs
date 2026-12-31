// Only explicit personal map actions. Do not interpret generated text as a grant.
export function tileIntent(raw){
  const text=raw.trim().replace(/[。！]$/,'').replace(/\s+/g,'')
    .replace(/^(?:请)?(?:帮我)?(?:根据|使用|把|将|为)?(?:当前|这个|选中)?(?:的)?(?:业务)?(?:点位|点)?(?:图层)?(?:的)?(?:业务)?(?:数据)?(?:自动)?/,'');
  if(/^(更新|重建|重新生成)(当前图层的?)?(业务|私有)?瓦片$/.test(text))return 'rebuild';
  if(/^(关闭|隐藏)(当前图层的?)?(业务|私有)?瓦片$/.test(text))return 'hide';
  const m=/^(?:转为|切换到|生成|显示|制作|改成|改为|切换为|切换成)?(?:并保存)?(矢量|栅格|MVT|PNG)(?:瓦片)?(?:和|与|、)?(栅格|矢量|PNG|MVT)?(?:瓦片)?(?:并保存)?$/i.exec(text);
  return m?(/矢量|MVT/i.test(m[1])?'VectorTile':'RasterTile'):null;
}
