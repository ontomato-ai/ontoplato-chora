export async function readDeviceActions(id,type,read,owner){
    const detail=await read({size:2,filters:[{field:'id',operator:'eq',value:id}]});
    if(!detail.rows.some(row=>row.primaryKey===id))return {readable:false,names:[]};
    const root='/api/data-query/action/';
    const catalogue=await owner(root+'queryList','POST',{className:type,purpose:'execute'});
    if(!Array.isArray(catalogue.data))throw Error('invalid catalogue');
    const names=[];
    for(const action of catalogue.data){
      if(action.target?.className!==type||!action.target.keyParameter)continue;
      const key=action.target.keyParameter;
      try{
        const form=await owner(root+'form','POST',{id:action.id,parameters:{[key]:id},readOnlyParameters:[key]});
        if(!Array.isArray(form.data?.fields))throw Error('invalid form');
        names.push(action.name);
      }catch(e){if(e.status!==403&&!['ACTION_NOT_GRANTED','ACTION_TARGET_OUT_OF_SCOPE','ACTION_PRECONDITION_FAILED'].includes(e.code))throw e}
    }
    return {readable:true,names};
  }
