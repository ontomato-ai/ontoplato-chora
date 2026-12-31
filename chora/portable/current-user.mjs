export async function identity(api){
 const {data}=await api('/api/data-query/user/getCur');
 if(!data?.id||!data.domainId)throw Error('无法确认当前用户和业务域，请重新登录。');
 return {domainId:String(data.domainId),id:String(data.id)};
}
