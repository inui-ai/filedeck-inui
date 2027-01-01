# FileDeck 1.0.0 — Windows release testing

## Results

- TypeScript checks, the Electron and React builds, and 28 automated tests passed.
- The Windows x64 NSIS installer was built successfully.
- The application in `release/win-unpacked` opened on Windows.
- Language and theme switching worked. The original preferences were restored after testing.
- The search dialog, documentation, and empty sync queue opened successfully.
- Using a temporary test folder, adding a folder, creating a folder, renaming, switching between grid and table views, filtering, and previewing and applying automatic organization all worked.
- The test folder was removed from FileDeck's list and the temporary test data was cleaned up.

## Test limitations

- The installer was not run to test installation or uninstallation.
- Google Drive was disconnected during testing. Live sign-in and transfers were not tested.
- The package targets Windows x64. The build did not use a signing certificate.
- During dependency installation, npm reported 17 vulnerabilities, including 2 rated critical. Their impact on the release package was not determined.
