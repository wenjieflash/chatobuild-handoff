#!/usr/bin/env python3
"""Verify test-vectors/source-fingerprint/v1/*.json (stdlib only).

Algorithm: jcs-sha256-v1 from protocol/v1/canonicalization.md and
protocol/v1/source-fingerprint.md. No network, no third-party modules.
"""

from __future__ import annotations

import hashlib
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent
VECTORS = ROOT / "v1"


def reject_float(value: str) -> None:
    raise ValueError(f"float is not allowed by jcs-sha256-v1: {value}")


def assert_strict(value: object, path: str = "$") -> None:
    if isinstance(value, float):
        raise ValueError(f"float at {path}")
    if isinstance(value, dict):
        for key, item in value.items():
            if not isinstance(key, str):
                raise ValueError(f"non-string key at {path}")
            if not key.isascii():
                raise ValueError(f"non-ASCII key at {path}.{key}")
            assert_strict(item, f"{path}.{key}")
        return
    if isinstance(value, list):
        for index, item in enumerate(value):
            assert_strict(item, f"{path}[{index}]")
        return
    if value is None or isinstance(value, (str, int, bool)):
        return
    raise ValueError(f"unsupported type at {path}: {type(value).__name__}")


def jcs(value: object) -> bytes:
    assert_strict(value)
    return json.dumps(
        value,
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")


def h(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def component_value(descriptor: dict, name: str):
    mapping = {
        "surface": "surface",
        "inbox": "inbox",
        "pending": "pending",
        "goal": "goal",
        "todos": "todos",
        "plan": "plan",
        "cwd": "cwd",
        "model": "model",
        "preset": "agentPreset",
        "agentPreset": "agentPreset",
        "permission": "permission",
    }
    key = mapping[name]
    return descriptor[key]


def verify_file(path: pathlib.Path) -> list[str]:
    vector = json.loads(path.read_text(encoding="utf-8"), parse_float=reject_float)
    descriptor = vector["descriptor"]
    expected = vector["expected"]
    messages: list[str] = []

    if vector.get("algorithm") != "jcs-sha256-v1":
        raise ValueError(f"{path.name}: algorithm is not jcs-sha256-v1")
    if descriptor.get("profile") != vector.get("profile"):
        raise ValueError(f"{path.name}: profile mismatch")

    fingerprint = h(jcs(descriptor))
    if fingerprint != expected["sourceFingerprint"]:
        raise ValueError(
            f"{path.name}: sourceFingerprint mismatch: {fingerprint} != {expected['sourceFingerprint']}"
        )
    messages.append(f"sourceFingerprint={fingerprint}")

    dependencies = vector.get("dependencies") or []
    if dependencies:
        entries = sorted(dependencies, key=lambda item: item["path"].encode("utf-8"))
        dependency_digest = h(
            b"chatobuild.handoff.dependency/v1\n" + jcs({"entries": entries})
        )
        if dependency_digest != expected["dependencyDigest"]:
            raise ValueError(
                f"{path.name}: dependencyDigest mismatch: {dependency_digest}"
            )
        messages.append(f"dependencyDigest={dependency_digest}")
    elif "dependencyDigest" in expected:
        raise ValueError(f"{path.name}: dependencyDigest expected without dependencies")

    for name, digest in (expected.get("componentDigests") or {}).items():
        value = component_value(descriptor, name)
        actual = h(
            b"chatobuild.handoff.source-component/v1\n"
            + name.encode("ascii")
            + b"\n"
            + jcs(value)
        )
        if actual != digest:
            raise ValueError(f"{path.name}: component {name} mismatch: {actual}")
    if expected.get("componentDigests"):
        messages.append("componentDigests=" + ",".join(sorted(expected["componentDigests"])))

    return messages


def main() -> int:
    files = sorted(VECTORS.glob("*.json"))
    if not files:
        print(f"no vectors under {VECTORS}", file=sys.stderr)
        return 1
    try:
        for path in files:
            details = verify_file(path)
            print(f"OK {path.name} " + " ".join(details))
    except Exception as error:  # noqa: BLE001 - CLI should print one diagnostic
        print(f"FAIL {error}", file=sys.stderr)
        return 1
    print(f"OK {len(files)} vector(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
