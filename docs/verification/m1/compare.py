"""Read-only audit. Run at the repo root with the historic live directory and chora path."""
from hashlib import sha256
import json
from pathlib import Path
import sys
from zipfile import ZipFile


def digest(data: bytes) -> str:
    return sha256(data).hexdigest()


def archive(path: Path) -> dict[str, str]:
    with ZipFile(path) as z:
        files = [name for name in z.namelist() if not name.endswith('/')]
        if len(files) != len(set(files)):
            raise ValueError("Duplicate ZIP members")
        return {name: digest(z.read(name)) for name in sorted(files)}


def sources(root: Path) -> dict[str, str]:
    return {str(p.relative_to(root)): digest(p.read_bytes())
            for folder in ['applications/chora', 'portable', 'src', 'geo-agent']
            for p in sorted((root / folder).rglob('*'))
            if p.is_file() and 'node_modules' not in p.parts and p.suffix in
            {'.mjs', '.css', '.html', '.json', '.md', '.in', '.py', '.jsx', '.ts', '.js'}}


def changed(a: dict[str, str], b: dict[str, str]) -> list[str]:
    return sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))


def verify(live: Path, tag: str, panel: str, observed: str, version: str, revision: int, log: str = 'panel.log') -> dict:
    root = live / 'preview' / tag
    receipt = json.loads((live / tag / ('managed-' + version + '.json')).read_text())
    readback = json.loads((live / observed / 'current.json').read_text()) if observed else None
    files = archive(root / 'new.zip')
    checksum = digest(json.dumps(list(files.items()), separators=(',', ':')).encode())
    if checksum != receipt['after'] or (readback and (checksum != readback['digest'] or readback['version'] != version)):
        raise ValueError('Workspace digest mismatch')
    content = json.loads((live / panel / 'panel-candidate.json').read_text()) if panel else {}
    if panel and not readback and f'verified {revision}' not in (live / panel / log).read_text().splitlines():
        raise ValueError('Panel verification absent')
    if readback and (content != readback['panel']['content'] or readback['panel']['revision'] != revision):
        raise ValueError('Panel mismatch')
    skill = {p.name: digest(p.read_bytes()) for p in sorted((root/'candidate/chora-spatial').iterdir()) if p.is_file()}
    if not (skill == dict(receipt['hashes']) == dict(receipt['afterFiles']) and len(skill) == 7):
        raise ValueError('Skill mismatch')
    return dict(version=version, digest=checksum, panelRevision=revision, evidence='snapshot' if observed else ('receipt and panel log' if panel else 'receipt only for panel revision'),
                panel={k: digest(v.encode()) for k, v in content.items()} or None, skill=skill,
                workspaceFiles=files, differentFromCandidate=changed(files, archive(Path('dist/m1/chora-workspace.zip'))))


def main(live: Path, local: Path) -> None:
    first = verify(live, 'speed31', 'speed31', 'publish31', '1.46.233', 31)
    last = verify(live, 'stable31', 'publish31', 'monitor31', '1.46.236', 32)
    latest = verify(live, 'monitor31', 'monitor31', 'monitor31/fix', '1.46.237', 33)
    near = verify(live, 'near31', 'monitor31/fix', '', '1.46.238', 34, 'pub.log')
    receipt = json.loads((live/'near31/managed-1.46.238.json').read_text())
    if receipt['before'] != latest['digest'] or receipt['panelRevision'] != near['panelRevision']:
        raise ValueError('Release chain mismatch')
    if not first['skill'] == last['skill'] == latest['skill'] == near['skill']:
        raise ValueError('Skill changed between releases')
    before = sources(live/'preview/speed31/work')
    after = sources(live/'preview/stable31/work')
    monitor = sources(live/'preview/monitor31/work')
    newest = sources(live/'preview/near31/work')
    current, plugin = sources(local), sources(Path('chora'))
    delta = changed(before, after)
    print(json.dumps(dict(releases=[first, last, latest, near],
          nearChanges=changed(monitor,newest), nearDelta=[k for k in changed(monitor,newest) if newest[k]!=plugin.get(k)], releaseSourceChanges=delta,
          monitorChanges=changed(after,monitor), monitorDelta=[k for k in changed(after,monitor) if monitor[k]!=plugin.get(k)],
          changedAgainLocally=[k for k in delta if after[k] != current.get(k)],
          changedAgainInPlugin=[k for k in delta if after[k] != plugin.get(k)],
          snapshotOnly=sorted(after.keys()-current.keys()),
          localFiles=len(current), missing=sorted(current.keys()-plugin.keys()),
          adapted=sorted(k for k in current.keys() & plugin.keys() if current[k]!=plugin[k]),
          releaseToLocal=changed(after,current)), indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
