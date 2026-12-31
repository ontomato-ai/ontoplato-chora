"""Package the platform's map validator without the legacy page renderers."""
import ast
import sys
from pathlib import Path

FUNCTIONS = {
    "validate_table_columns", "validate_info_fields", "member_spec", "validate_panels",
    "validate_config", "validate_map", "script_json", "chora_plan",
}


def build(source: Path, output: Path) -> None:
    tree = ast.parse(source.read_text(encoding="utf-8"))
    functions = {f.name: f for f in tree.body if isinstance(f, ast.FunctionDef)}
    # Preserve the platform entry's HTML escaping and script serialization verbatim.
    doc = functions["document"]
    entry = ast.parse("def document(plan: dict, *, query_only: bool = False) -> str: pass").body[0]
    assert isinstance(entry, ast.FunctionDef)
    doc.args = entry.args
    body: list[ast.stmt] = []
    for stmt in doc.body:
        if isinstance(stmt, ast.If):
            if isinstance(stmt.test, ast.Name) and stmt.test.id in ("inspection", "replay"):
                continue
            if isinstance(stmt.test, ast.Name) and stmt.test.id == "multi":
                stmt.orelse = ast.parse("raise ValueError('Expected a Chora map')").body
        body.append(stmt)
    doc.body = body
    if not any(isinstance(call, ast.Call) and isinstance(call.func, ast.Name) and
               call.func.id == "validate_map" for call in ast.walk(doc)):
        raise ValueError("Platform map validator no longer called")
    tree.body = [s for s in tree.body if isinstance(s, (ast.Import, ast.ImportFrom, ast.Assign))]
    tree.body.extend(functions[name] for name in sorted(FUNCTIONS))
    tree.body.append(doc)
    tree.body.extend(ast.parse("""
if __name__ == "__main__":
    if sys.argv[1:] != ["--composition-stdin"]:
        raise ValueError("Expected --composition-stdin")
    sys.stdout.buffer.write(document(json.load(sys.stdin)).encode("utf-8"))
""").body)
    output.write_text(ast.unparse(tree) + "\n", encoding="utf-8")


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(sys.argv[2]))
