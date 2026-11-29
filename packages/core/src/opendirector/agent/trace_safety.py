"""Mask credential-shaped strings before exposing native troubleshooting output."""

import re


_TOKEN = re.compile(r'(?<![\w-])(?:sk-[A-Za-z0-9_-]{16,}|(?i:Bearer )[A-Za-z0-9._~-]{24,})')


def redact_trace_line(line: str) -> str:
    return _TOKEN.sub('[redacted]', line)
