import {t} from './locale.mjs';
import {categoryProps,embeddedWidget} from './embedded-widget.mjs';

export function barFilter(host,title,hint,onFilter){
  const heading=document.createElement('h2'),help=document.createElement('p');
  const group=document.createElement('div'),reset=document.createElement('button');
  heading.textContent=title;help.textContent=hint;group.className='filter-bars';
  reset.type='button';reset.textContent=t('清除筛选','Clear filter');reset.disabled=true;
  host.classList.add('chart-filter');host.append(heading,help,group,reset);
  const render=embeddedWidget(group,'CategoryWidgetUI');
  reset.onclick=()=>onFilter(null);
  return {setData(bins,active=null){
    reset.disabled=active===null;host.hidden=!bins.length;
    render(categoryProps(bins,active,onFilter));
  },clear:()=>onFilter(null)};
}
