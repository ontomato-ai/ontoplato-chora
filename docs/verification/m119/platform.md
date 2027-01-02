# Managed component package upgrade preflight rejects the owning installation

[中文](platform.zh-CN.md)

## Impact and scope

An authorized market operator cannot replace an installed domain component package in place on stock OntoPlato 5.1.0 development build dffdf34b9849 (ARM64). Both version directions returned HTTP 403 with code OBJECT_FORBIDDEN. Reproduced on two packages in isolated domains. The underlying member authorization path is shared. Other builds and unrelated causes of 403 require independent verification.

## Minimal reproduction

1. Install a domain component package through the market in a disposable domain. Retain its installation instance and verify the actor can change market installations.
2. Prepare a second valid archive with the same market product ID, package name and existing component IDs, a different version and matching payload checksum. Use a standalone package or satisfy consuming application version ranges.
3. Read GET /api/market/installations. Submit the target ZIP to POST /api/market/inspect and confirm the root ID and version.
4. Submit multipart POST /api/market/preflight with the same packages part and a request part containing operation `upgrade`, the installed `instanceId` and the target artifact ID and version. Do not call apply. Compare inventory before and after.
5. Start independently with the other version installed and repeat in reverse.

| Test pair | Forward | Reverse |
| --- | --- | --- |
| 2.18.3 and 2.18.4 | 403 | 403 |
| 1.46.250 and 1.46.251 | 403 | 403 |

The expected result for an authorized owning installation is a plan or a specific compatibility issue. Ordinary member edits must retain existing restrictions.

## Source trace and proposed resolution

Under packages/data-engine-core/src/main/java/io/ontomato/dataengine, productstorage/DomainComponentPackageService.prepare checks existing members with a null installation ID at line 151. Line 143 belongs to deletion, a separate operation. The managed write path at line 296 supplies an installation ID. AuthorizationService.decidePackageMemberEdit passes the ID to JdbcAuthorizationStore.deniesPackageMemberEdit. MarketInstallationStore.blocksProductWrite treats an owner different from the supplied ID as a conflict. A missing ID cannot match a managed owner.

Recommended upstream change, pending review:

- Resolve the authenticated market installation server-side. Scope by domain, managed product type and package. Verify unique ownership, product ID, original version and instance against the persisted installation. Fail closed on mismatch. Never trust a client-supplied ID alone.
- Carry the verified identity through the internal workbench, contract and data-engine preflight path for managed upgrades only. Keep object authorization, built-in restrictions and write-time ownership checks. Revalidate against current state during apply.
- Test authorized upgrades and reverse changes, unauthorized actors, cross-domain or stale instances, a different package, ambiguous ownership, ordinary edits, initial install and deletion. Include concurrent ownership changes between plan and apply. Verify unchanged instance IDs, references and grants after each successful transition.

No platform code change or upstream submission is included. No extra user privileges, forced uninstalls or package-specific exceptions are needed for reproduction.
