// Same questions for the old and new packaged Skill. No field IDs in the user requests.
export const cases=[
 ['望京的需求网格按每天的需求量分成几档，看看每档各有多少个，点一档地图只显示这些网格。','ChoraHistogram','demand_day'],
 ['看看望京各个需求量区间有多少网格，点一个区间，地图只显示这些网格。','ChoraHistogram','demand_day'],
 ['把望京全部需求网格按需求量分成5档，点一档只看对应的位置。','ChoraHistogram','demand_day'],
 ['望京的需求网格，想拖动滑块选需求量范围，地图只留下选中的点。','ChoraRange','demand_day'],
 ['望京需求网格按网格分区看各有多少个，点一个分区地图只显示那一组。','ChoraBar','zone'],
 ['望京的需求网格按分区看占比，点一块地图跟着筛选。','ChoraPie','zone'],
 ['望京需求网格，在地图上圈一块，下面只列出圈里的明细。','ChoraTable'],
 ['想看望京需求网格，点地图上的点就能看到它的资料。','ChoraInfoCard','id']
];
