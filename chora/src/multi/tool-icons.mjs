import {h} from 'vue';

const paths={
  close:'M6 6l12 12M18 6 6 18',
  ai:'M10 3c0 6-3 9-8 9 5 0 8 3 8 9 0-6 3-9 8-9-5 0-8-3-8-9ZM19 2v6m-3-3h6',
  send:'M12 20V4m-7 7 7-7 7 7',
  in:'M5 12h14M12 5v14',out:'M5 12h14',
  world:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
  fit:'M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  box:'M3 8V4h4m4 0h3m4 0h3v4m0 4v2m0 3v3h-4m-4 0h-3m-4 0H3v-3m0-4v-2',
  polygon:'M4 8l10-5 7 9-5 9-13-3Z',
  clear:'M3 13l10-10 8 8-10 10H9l-6-6ZM8 8l8 8m-5 5h10',
  view:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M6 12q6-8 12 0-6 8-12 0Z',
  pitch:'m12 3 9 5v9l-9 5-9-5V8Zm-9 5 9 5 9-5m-9 5v9',
  reset:'M4 11a8 8 0 1 1 2 7M4 4v7h7'
};
export function toolLabel(key,text){
  const d=paths[key];
  return d?[h('svg',{viewBox:'0 0 24 24',width:17,height:17,fill:'none',stroke:'currentColor',
    'stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':true},h('path',{d})),
    h('span',text)]:text;
}
