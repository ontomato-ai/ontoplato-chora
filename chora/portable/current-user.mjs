export async function identity(api){
 return principal(await api('/api/data-query/user/getCur'));
}
export function principal({data}){
 if(!data?.id||!data.domainId)throw Error('无法确认当前用户和业务域，请重新登录。');
 return {domainId:String(data.domainId),id:String(data.id)};
}
