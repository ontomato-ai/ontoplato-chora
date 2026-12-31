import {defineComponent,h,onMounted,ref} from 'vue';
import {baseAccess} from './sharing.mjs';

export const BaseRoles=defineComponent({
 props:['api','app','styles'],
 setup(props){
   const service=baseAccess(props.api,props.app,props.styles);
   const roles=ref([]),picked=ref(''),check=ref(),busy=ref(false),notice=ref('');
   async function run(fn){
     if(busy.value)return;
     busy.value=true;notice.value='';
     try{await fn()}catch(e){check.value=null;notice.value=e.message}
     finally{busy.value=false}
   }
   onMounted(()=>run(async()=>{roles.value=await service.roles()}));
   return ()=>h('section',{class:'mk-summary'},[
     h('strong',props.styles?'团队模板权限':'底图目录权限'),
     h('p',props.styles?'授权后该普通角色可以读取本库所有现有和新增的样式。不会授予地图、业务数据和应用入口权限。':'允许角色成员读取整个目录，包括现有和以后新增的服务地址。应用入口、地图、业务数据权限单独管理。'),
     h('label',['选择角色',h('select',{value:picked.value,disabled:busy.value,onChange:e=>{picked.value=e.target.value;check.value=null;notice.value=''}},
       [h('option',{value:''},'请选择普通角色'),...roles.value.map(r=>h('option',{value:r.id},r.name))])]),
     h('button',{disabled:busy.value||!picked.value,onClick:()=>run(async()=>{
       check.value=await service.inspect(roles.value.find(r=>String(r.id)===picked.value).id);
     })},'检查权限'),
     check.value?h('p',check.value.linked?'此角色已直接获授目录权限。撤销后其他授权仍可能生效。':'此角色未直接获授目录权限。'):null,
     check.value?h('button',{disabled:busy.value,onClick:()=>run(async()=>{
       const result=await service.update(check.value);
       check.value=null;notice.value=result.linked?'已确认授权':'已确认撤销';
     })},check.value.linked?'确认撤销目录权限':'确认授权读取整个目录'):null,
     h('small',{role:'status'},busy.value?'核对中…':notice.value)
   ]);
 }
});
