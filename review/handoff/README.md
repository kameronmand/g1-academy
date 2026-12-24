# G1 Academy — review handover (24 December 2026)

**Handover only — do not merge into main or deploy.** Agent 1's final learning bank is present. Agents 2 and 3 have commissioning packages only; their final deliverables are outstanding. Project owner wants Codex to wait until all three final packages are reconciled. The second-pass archive is retained for provenance, superseded by Agent 1's final bank.

All ZIPs preserve the exact original bytes. The final bank is split into two binary parts solely to accommodate the upload limit. In this directory, reconstruct it using Python 3 (portable across Windows/macOS/Linux):

```sh
python -c "from pathlib import Path; p=Path('G1-FINAL-VERIFIED-BANK.zip'); p.write_bytes(b''.join(Path(str(p)+'.part-'+i).read_bytes() for i in ('00','01')))"
python -c "import hashlib,zipfile; p='G1-FINAL-VERIFIED-BANK.zip'; assert hashlib.sha256(open(p,'rb').read()).hexdigest()=='9d72b544529d3b6045ca47eed77ce7c27207b47d850279e631fd3d906282a895'; assert zipfile.ZipFile(p).testzip() is None; print('Verified exact archive')"
```

The final archive contains 718 approved practice questions, complete audit history, excluded records and validator. Run its included validation after extracting; still reconcile against the live repository and final readiness/engine artifacts before integration. No official certification claimed.

This repository is public. Do not commit the eventual unseen readiness assessment question/answer bank here; use a private repository or private server-side storage.

SHA-256 of original ZIP files:
- G1-FINAL-VERIFIED-BANK.zip: 9d72b544529d3b6045ca47eed77ce7c27207b47d850279e631fd3d906282a895
- G1-Adaptive-Engine-Commission.zip: 0b80ea9be908c2227fb50ae5c38f37129bf4639d1e0c2f611a3d7ff76be25f5d
- G1-Readiness-Commission.zip: 2fcb1ed7dc4eeef73768ddc679138a47c95877d4d7156781471d7ef57a7e7415
- G1-Second-Pass-Examiner.zip: ad455b8534fc48a2cb88408277e3e23f0d99dae3402fef18de0701b4607254b9
