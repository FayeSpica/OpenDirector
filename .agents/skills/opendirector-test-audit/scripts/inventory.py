"""List repeated test blocks for inspection. No repository writes or thresholds for CI."""
from collections import Counter, defaultdict
from pathlib import Path
import subprocess


def sources():
    tracked = subprocess.check_output(['git', 'ls-files', '-z']).decode().split('\0')
    for name in tracked:
        path = Path(name)
        if path.suffix not in {'.py', '.ts', '.tsx', '.js', '.mjs', '.cjs', '.sh'}:
            continue
        if {'test', 'tests'}.intersection(path.parts) or '.test.' in name or '.spec.' in name:
            if path.is_file() and not path.is_symlink():
                yield path


def main():
    counts = Counter()
    blocks = defaultdict(list)
    width = 8
    for path in sources():
        counts['/'.join(path.parts[:2])] += 1
        lines = path.read_text(encoding='utf-8').splitlines()
        for start in range(len(lines) - width + 1):
            block = tuple(lines[start:start + width])
            if sum(len(line.strip()) for line in block) >= 160:
                blocks[block].append((path, start))
    print('Source files:', sum(counts.values()), dict(sorted(counts.items())))
    repeated = {tuple(locations) for locations in blocks.values() if len(locations) > 1}
    runs = []
    for locations in repeated:
        if tuple((p, i - 1) for p, i in locations) in repeated:
            continue
        size = width
        while tuple((p, i + size - width + 1) for p, i in locations) in repeated:
            size += 1
        runs.append((size, locations))
    for size, locations in sorted(runs, key=lambda row: (-row[0], row[1])):
        print(size, *(f'{p}:{i + 1}' for p, i in locations))


if __name__ == '__main__':
    main()
