#!/usr/bin/env python3
"""Offline verifier for protocol/v1 canonical manifest vectors.

No third-party dependencies. Implements the v1 JCS subset defined by
protocol/v1/canonicalization.md and verifies:
  - canonical manifest bytes
  - manifest / artifact SHA-256
  - packageHash preimage
  - source fingerprint/input hashes
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
VECTOR_DIR = ROOT / "canonical"
DOMAIN = b"chatobuild.handoff.package/v1"
ARTIFACT_ORDER = ["content.json", "evidence.json", "handoff.md", "manifest.json"]


def utf16_key(value: str) -> bytes:
    return value.encode("utf-16-be")


def jcs_string(value: str) -> str:
    out = ['"']
    for ch in value:
        code = ord(ch)
        if ch == '"':
            out.append('\\"')
        elif ch == "\\":
            out.append("\\\\")
        elif ch == "\b":
            out.append("\\b")
        elif ch == "\t":
            out.append("\\t")
        elif ch == "\n":
            out.append("\\n")
        elif ch == "\f":
            out.append("\\f")
        elif ch == "\r":
            out.append("\\r")
        elif code < 0x20:
            out.append(f"\\u{code:04x}")
        else:
            out.append(ch)
    out.append('"')
    return "".join(out)


def jcs(value) -> str:
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, int):
        if not (-(2**53 - 1) <= value <= 2**53 - 1):
            raise ValueError("integer outside safe range")
        return str(value)
    if isinstance(value, float):
        raise ValueError("floats are forbidden in protocol v1")
    if isinstance(value, str):
        return jcs_string(value)
    if isinstance(value, list):
        return "[" + ",".join(jcs(item) for item in value) + "]"
    if isinstance(value, dict):
        items = []
        for key in sorted(value, key=utf16_key):
            if not isinstance(key, str):
                raise ValueError("object key is not a string")
            items.append(jcs_string(key) + ":" + jcs(value[key]))
        return "{" + ",".join(items) + "}"
    raise ValueError(f"unsupported JSON type: {type(value)!r}")


def h(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def u32(value: int) -> bytes:
    return value.to_bytes(4, "big")


def u64(value: int) -> bytes:
    return value.to_bytes(8, "big")


def package_hash(artifacts: dict[str, bytes]) -> str:
    preimage = DOMAIN + b"\x00"
    for path in ARTIFACT_ORDER:
        path_bytes = path.encode("utf-8")
        body = artifacts[path]
        preimage += u32(len(path_bytes)) + path_bytes + u64(len(body)) + body
    return h(preimage)


def verify_vector(path: Path) -> None:
    vector = json.loads(path.read_text(encoding="utf-8"))
    expected = vector["expected"]
    source = vector["sourceDescriptors"]
    input_obj = vector["input"]

    canonical = jcs(input_obj).encode("utf-8")
    assert canonical.decode("utf-8") == expected["canonicalManifestBytes"], "canonical bytes mismatch"
    assert h(canonical) == expected["manifestSha256"], "manifestSha256 mismatch"

    artifact_bytes = {
        name: body.encode("utf-8")
        for name, body in vector["artifactBytes"].items()
    }
    artifact_bytes["manifest.json"] = canonical
    for name, body in artifact_bytes.items():
        assert h(body) == expected["artifactSha256"][name], f"artifact hash mismatch: {name}"

    assert package_hash(artifact_bytes) == expected["packageHash"], "packageHash mismatch"

    for name in ("fingerprint", "input"):
        assert h(jcs(source[name]).encode("utf-8")) == input_obj["source"][name]["value"], (
            f"source.{name}.value mismatch"
        )

    print(
        f"OK {path.name} manifest={expected['manifestSha256'][:15]}… "
        f"package={expected['packageHash'][:15]}…"
    )


def main() -> int:
    vectors = sorted(VECTOR_DIR.glob("*.json"))
    if not vectors:
        print("no canonical vectors found", file=sys.stderr)
        return 1
    for path in vectors:
        verify_vector(path)
    print(f"OK {len(vectors)} canonical vector(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
