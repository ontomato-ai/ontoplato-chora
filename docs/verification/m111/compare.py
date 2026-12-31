"""Read the archived source without extracting site files or following links."""
from pathlib import Path
import tarfile, hashlib, json, sys
root=Path(__file__).resolve().parents[3]
def digest(data: bytes)->str:
    return hashlib.sha256(data).hexdigest()
def audit(source: Path, prefix: str, widgets: str) -> dict[str, list[str]]:
    result:dict[str,list[str]]={'same':[], 'changed':[], 'absent':[]}
    with tarfile.open(source,'r|gz') as archive:
        for f in archive:
            if not f.isfile() or not f.name.startswith(prefix + '/'):
                continue
            name = f.name.split('/', 1)[1]
            if name.startswith(widgets + '/'):
                name = 'widgets/' + name.split('/', 1)[1]
            path=root/'chora'/name
            if not path.resolve().is_relative_to(root/'chora'):
                raise ValueError('invalid path')
            status='absent'
            if path.is_file():
                stream=archive.extractfile(f)
                assert stream
                status='same' if digest(stream.read())==digest(path.read_bytes()) else 'changed'
            result[status].append(name)
    return result
if __name__=='__main__':
    data = audit(Path(sys.argv[1]), sys.argv[2], sys.argv[3])
    if not data['same'] or any(name.endswith('.test.mjs') for name in data['absent']):
        raise SystemExit('请核对归档根目录和缺失的测试文件')
    print(json.dumps(data,ensure_ascii=False))
