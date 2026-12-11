"""Check local paths in the tracked Markdown files under docs/."""

from html.parser import HTMLParser
from os.path import abspath
from pathlib import Path
import subprocess
import sys
from urllib.parse import unquote, urlsplit

from markdown_it import MarkdownIt


class HtmlLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag in {"a", "img", "source", "video", "audio"}:
            self.links.extend(value for key, value in attrs if key in {"href", "src", "poster"} and value)


def local_targets(markdown):
    environment = {}
    html = HtmlLinks()
    for token in MarkdownIt("commonmark", {"html": True}).parse(markdown, environment):
        if token.type == "html_block":
            html.feed(token.content)
        for child in token.children or ():
            if child.type == "link_open":
                yield child.attrGet("href")
            elif child.type == "image":
                yield child.attrGet("src")
            elif child.type == "html_inline":
                html.feed(child.content)
    for reference in environment.get("references", {}).values():
        yield reference["href"]
    yield from html.links


def invalid_targets(root):
    tracked = {
        root / name.decode("utf-8")
        for name in subprocess.check_output(["git", "ls-files", "-z"], cwd=root).split(b"\0")
        if name
    }
    tracked_dirs = {parent for path in tracked for parent in path.parents if parent.is_relative_to(root)}
    for doc in sorted(tracked):
        if not doc.is_relative_to(root / "docs") or doc.suffix.lower() != ".md":
            continue
        for link in dict.fromkeys(local_targets(doc.read_text(encoding="utf-8"))):
            url = urlsplit(link)
            if url.scheme == "file":
                yield doc, link
                continue
            if url.scheme or url.netloc or not url.path:
                continue
            path = Path(unquote(url.path))
            if path.is_absolute():
                yield doc, link
                continue
            target = Path(abspath(doc.parent / path))
            resolved = target.resolve()
            if not (
                target in tracked and resolved in tracked and resolved.is_file()
                or target in tracked_dirs and resolved in tracked_dirs and resolved.is_dir()
            ):
                yield doc, link


def main():
    root = Path(__file__).resolve().parents[1]
    invalid = list(invalid_targets(root))
    if invalid:
        print("Documentation links to missing or untracked local paths:", file=sys.stderr)
        for document, target in invalid:
            print(f"  {document.relative_to(root)} -> {target}", file=sys.stderr)
    return bool(invalid)


if __name__ == "__main__":
    raise SystemExit(main())
