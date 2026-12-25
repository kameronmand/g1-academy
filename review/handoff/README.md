# G1 Academy — final review handover (24 December 2026)

**Implementation authorized in isolated staging only. Do not merge this branch or deploy it.** Base the implementation on the current `work` branch (reviewed HEAD `84ffc6eda7b7afecf054c248a17468c8f82f9446`), not main or this artifacts branch. Reconcile any changes to the actual current registry before applying the proposed import.

This public directory contains the exact original approved learning archive, exact final adaptive engine archive, practice integration data/concepts/asset/immutable-version crosswalk and general implementation contract. The original commissions and second-pass archive remain as provenance, superseded by final packages. **The reserved readiness bank is confidential, not in GitHub.** Obtain it from the owner via the PRIVATE combined ZIP. Never commit the private bundle, its readiness content, keys, assets, analysis, or review history to this public repository; extract outside the public repo and web root.

## Recover and verify the exact ZIPs
Run in this directory using Python 3:
```sh
python -c "from pathlib import Path; p=Path('G1-FINAL-VERIFIED-BANK.zip'); p.write_bytes(b''.join(Path(str(p)+'.part-'+i).read_bytes() for i in ('00','01')))"
python -c "from pathlib import Path; p=Path('G1-Adaptive-Engine-Final.zip'); p.write_bytes(b''.join(Path(str(p)+'.part-'+i).read_bytes() for i in ('00','01','02')))"
python -c "import hashlib,zipfile; d={'G1-FINAL-VERIFIED-BANK.zip':'9d72b544529d3b6045ca47eed77ce7c27207b47d850279e631fd3d906282a895','G1-Adaptive-Engine-Final.zip':'f68a27f15c64c29a6c89451702b520c32b9cdf02112a3774b05be76d2d327c5d','G1-Practice-Integration.zip':'1752d0eb84458be2d0452e6a4c7a8835c047f07065502bb96986383273f7fbf3'}; assert all(hashlib.sha256(open(p,'rb').read()).hexdigest()==h and zipfile.ZipFile(p).testzip() is None for p,h in d.items()); print('Verified exact archives')"
```

Read the practice integration ZIP's INTEGRATION-CONTRACT.md, IMPLEMENTATION-AND-ACCEPTANCE.md and RECONCILIATION.md. Owner's private combined package includes START-HERE.md and the full exact Codex prompt. Practice: 718 verified, 712 meet current two-variant gate before other checks; 246 existing published hashes preserved. Engine tests 34/34 and deterministic simulations rechecked. Learn Standard fixed spacing default + Targeted Practice adaptive option, shared history; ordinary balanced random mock; separate private readiness forms. No actual app/database changes made. Actual legal currency, live registry, integration/privacy tests and owner release approval remain required.
