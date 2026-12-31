// Archive declarations stay local. Market projections resolve against the domain package.
export const viewerDeclaration='chora-editor:ChoraPublishedMap';
export const domainViewer='domain-package:'+viewerDeclaration;
export const viewerId=typeof CHORA_DOMAIN_VIEWER!=='undefined'&&CHORA_DOMAIN_VIEWER?domainViewer:viewerDeclaration;
