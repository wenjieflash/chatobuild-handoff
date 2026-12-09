# Security Policy

## Supported versions

Security fixes are provided for the `0.1.x` Portable RC line.

## Reporting a vulnerability

Use GitHub Security Advisories on this repository. Do not open a public issue for a suspected vulnerability.

Do not include live credentials, private conversation content, or personal data in a report. Redact reproduction material first.

## Security boundaries

- A package hash proves integrity and consistency, not source authenticity.
- L0 structural validation does not prove that every source claim was verified.
- Redaction is best-effort; review before publishing or sharing a package.
- The offline Skill does not install a DSH plugin, change a profile, or create a Session.
- Automatic Continue and DSH runtime integration are not part of this RC.

## Response

The maintainer will acknowledge a report, reproduce it, and publish a fixed release or a documented mitigation. No response-time SLO is claimed for this RC.
