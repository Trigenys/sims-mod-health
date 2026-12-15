# Native Windows DPI acceptance

The existing Chromium tests cover effective 100%, 125%, 150% and 10k synthetic inventory. They do not prove native Windows/WebView2 behavior. On an actual Windows desktop, set Display > Scale to each value, restart or move the application to that monitor, obtain its PID in Task Manager, then run `scripts/release/verify-native-dpi.ps1 -ProcessId <PID> -ExpectedPercent 125 -OutputPath dpi-125.json` (repeat 100 and 150). Verify Library pagination, Health tabs, Discover, Mod Detail and onboarding at each actual scale; capture only the application window and omit private paths. Record layout pass/fail independently of the DPI probe. Do not mark the native gate passed based on browser DPR alone.

## Automated disposable runner qualification

The EA patch history collection workflow builds SetDPI from https://github.com/LesFerch/SetDPI at 5667fa04833ff1cbd64fd43977672b3a2e242700 (Unlicense, reused only in CI) and retrieves the exact delivered beta.11 MSI from run 49575051731 with pinned SHA-256. It changes display scale only on GitHub-hosted Windows, verifies both monitor scale and native window DPI, captures nonblank app screenshots and restores the original scale in finally. Unsupported interactive displays fail rather than claiming success. The MSI artifact expires; future native runs must pin the next qualified MSI and digest. Full visual acceptance still requires reviewing captured pages and user-specific installations.

First build failed on missing ATL cstringt.h. The pinned source uses standard strcmp and no ATL CString type; the workflow substitutes the standard C++ <cstring> header before compilation. No unreviewed binary downloaded. Native monitor evidence still pending.
