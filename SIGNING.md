# Signing the installers (so Windows and Mac stop showing warnings)

I have not switched this on, because it needs certificates that only the ministry can buy, and I could not test a signed build without one.

## What to buy
| For | What | About |
|---|---|---|
| Windows | A code-signing certificate from a certificate authority (look for "Azure Trusted Signing" or an "OV/EV code signing certificate") | US$10 per month to roughly US$300 per year |
| Mac | Apple Developer Program membership (needed to sign and notarize) | US$99 per year |

Until the Windows certificate has built up reputation, Windows may still show a short warning for a while. An EV certificate removes it at once.

## What to give me
1. Windows: the certificate as a `.pfx` file and its password.
2. Mac: the Developer ID Application certificate as a `.p12` file, its password, your Apple ID, an app-specific password and your Team ID.

Put them in the GitHub repository under Settings → Secrets and variables → Actions (never in a chat or in the code):
`WIN_CSC_LINK` (the .pfx file as base64), `WIN_CSC_KEY_PASSWORD`, `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`.

## What I will change
- `.github/workflows/build-electron.yml`: pass those secrets to the build, and stop forcing `CSC_IDENTITY_AUTO_DISCOVERY: "false"` when a certificate is present.
- `electron/package.json`: remove `"identity": null` for the Mac build and add notarization.
- Then build once and check on a clean Windows computer and on a Mac that the warning is gone.
