#!/usr/bin/env python3
"""Create a deterministic tar.gz from a Skill tree."""
import gzip
import os
import sys
import tarfile

source, target = sys.argv[1], sys.argv[2]
files = []
for root, dirnames, filenames in os.walk(source):
    dirnames.sort()
    for name in sorted(filenames):
        path = os.path.join(root, name)
        files.append(os.path.relpath(path, source))
files.sort()

with open(target, "wb") as raw:
    with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.USTAR_FORMAT) as archive:
            for relative in files:
                path = os.path.join(source, relative)
                info = archive.gettarinfo(path, arcname=relative)
                info.uid = 0
                info.gid = 0
                info.uname = ""
                info.gname = ""
                info.mtime = 0
                info.mode = 0o755 if info.isdir() else 0o644
                with open(path, "rb") as source_file:
                    archive.addfile(info, source_file)
