// Native modal focus containment and restoration also work inside the map editor.
export function mapDialog(label,busy,close){
 return {
   class:'mk-sheet','aria-label':label,
   onVnodeMounted:({el})=>el.showModal(),
   onVnodeBeforeUnmount:({el})=>el.close(),
   onCancel(event){
     event.preventDefault();
     if(!busy.value)close();
   }
 };
}
