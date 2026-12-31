import {authenticate as signIn} from './platform-api.mjs';
export {asset, origin, loginEncryption, withDomainAccess} from './platform-api.mjs';
export const domainId = process.env.CHORA_AUDIT_DOMAIN;

export async function authenticate(domain = domainId, user = process.env.CHORA_AUDIT_USER, domainPassword) {
  if (!domain || !user) throw Error('请显式指定测试域和账号');
  return signIn(domain, user, domainPassword ?? process.env.CHORA_AUDIT_PASSWORD);
}
