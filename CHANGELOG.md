# Changelog

## [0.1.0-beta.7](https://github.com/Trigenys/sims-mod-health/compare/v0.1.0-beta.6...v0.1.0-beta.7) (2026-12-15)


### Features

* assisted saved-source intake and target-patch regression tests ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([870386c](https://github.com/Trigenys/sims-mod-health/commit/870386c967f152c44bd837ecea8ccfb132f066a7))
* **bulk:** expose native batch suggestion, preview and execution commands ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([0571846](https://github.com/Trigenys/sims-mod-health/commit/0571846d51d646b1c37d5fe450cb2e8c0e7ae39b))
* **bulk:** persistent preparation queue with bounded workers and resumable checkpoints ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([cc99154](https://github.com/Trigenys/sims-mod-health/commit/cc9915416c4bc0c8f296b4a578711fc207682404))
* **bulk:** review persisted archive inspections without reinstalling ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([80a6cee](https://github.com/Trigenys/sims-mod-health/commit/80a6ceeca87605c6172308fa217d0ea24005a0ab))
* **bulk:** suggest reviewed ownership matches and coordinate independent mod installations ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([5ab1a5d](https://github.com/Trigenys/sims-mod-health/commit/5ab1a5d52f44c6134354060ded9983412d1044a3))
* **bulk:** wire persistent queue commands and schema migration ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([6977193](https://github.com/Trigenys/sims-mod-health/commit/697719391800009f8085ac511d52a9ff19312383))
* connect batch workers and archive/planning native commands ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([093a728](https://github.com/Trigenys/sims-mod-health/commit/093a72852244d664a4ea7b312b382be23b6e429c))
* cross-process SQLite operation gate and native rehearsal boundary ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([11d9cef](https://github.com/Trigenys/sims-mod-health/commit/11d9cef432d378c25280a190efa357103b411876))
* **downloads:** resolve and enqueue exact recommended registry assets ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([99b106f](https://github.com/Trigenys/sims-mod-health/commit/99b106f743e718d9b19d684eb42e6989b14816cc))
* evaluate target patch independently and persist download scope ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([c10e28f](https://github.com/Trigenys/sims-mod-health/commit/c10e28fe7408fae4bc5932232d81c7597d682452))
* expose parallel inspection and block unsafe destination collisions ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([4e301a3](https://github.com/Trigenys/sims-mod-health/commit/4e301a3470be189976b76d3b1dfcd5886778a755))
* **inbox:** bounded local import and persistent verified staging ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([664527e](https://github.com/Trigenys/sims-mod-health/commit/664527e92cc8bbd1633e71937d88c0f619bbbd0e))
* **inbox:** prepare selected local downloads from updates screen ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([ce64b38](https://github.com/Trigenys/sims-mod-health/commit/ce64b38a3c841e50c14008983af8aa9673d1306b))
* **inbox:** register bounded staging commands ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([ebb3a4d](https://github.com/Trigenys/sims-mod-health/commit/ebb3a4d76bbd2d66c5b229610e4ffeb901bc784d))
* **inbox:** wire FR/EN local intake into Health updates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([c619be0](https://github.com/Trigenys/sims-mod-health/commit/c619be08e04d365e508e6f40e463006ebb032eba))
* **inbox:** wire FR/EN local intake into Health updates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([017519c](https://github.com/Trigenys/sims-mod-health/commit/017519cd0fe3e28c39dcaf216b31e7d507d594a7))
* independent archive inspector, replacement planner and bounded local workers ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([fbf97e1](https://github.com/Trigenys/sims-mod-health/commit/fbf97e1f69b4f97955a49f27f7923f2ff8d978f1))
* **installer:** bind reviewed plan digest and atomic metadata commit hook ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([01066db](https://github.com/Trigenys/sims-mod-health/commit/01066dbfcc6384585bfe12bf2931a69dc790a851))
* **installer:** durable multifile journal and hash-based rollback core ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([eb5d5c4](https://github.com/Trigenys/sims-mod-health/commit/eb5d5c48a35ce4342ac8a1f44fd4b0930c60cbe2))
* **installer:** exercise verified plans on isolated copies, never active Mods ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([4c74b18](https://github.com/Trigenys/sims-mod-health/commit/4c74b1816aa530903f44c8fb1ed05f4037fe405f))
* **installer:** explicit reviewed live replacement and guarded recovery ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([d4021f3](https://github.com/Trigenys/sims-mod-health/commit/d4021f3dc69fa615bf8821ab01cfbd806c0a6b45))
* integrate bulk replacement UI, translations and conflict tests ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([53bea6f](https://github.com/Trigenys/sims-mod-health/commit/53bea6fde5a7ee48c87dc0cd1aa34f376c45f2b0))
* **library:** allow saving and forgetting creator links offline ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([690dd33](https://github.com/Trigenys/sims-mod-health/commit/690dd3310c5716e56849c04ce412402055fbf439))
* **library:** display separate installed compatibility and recommended release ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([a25205d](https://github.com/Trigenys/sims-mod-health/commit/a25205d2d4d9af87bf62fdd6f13caadc252aa7ae))
* **library:** display separate installed compatibility and recommended release ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([a4e88cb](https://github.com/Trigenys/sims-mod-health/commit/a4e88cb3bac15e327946d673d7b6601ab113a753))
* **library:** display separate installed compatibility and recommended release ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([bdf1bf3](https://github.com/Trigenys/sims-mod-health/commit/bdf1bf385de0d11616efce065d6e9c68b11ef123))
* **library:** display separate installed compatibility and recommended release ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([fb3e021](https://github.com/Trigenys/sims-mod-health/commit/fb3e0218f73baecd710d2a431e13edb5b5bd2203))
* **library:** enrich exact release identities with scoped health assessments ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([ea32cb0](https://github.com/Trigenys/sims-mod-health/commit/ea32cb05719fd0ce0aa3f8f8fec78374cb3883e2))
* **library:** enrich exact release identities with scoped health assessments ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([c88130f](https://github.com/Trigenys/sims-mod-health/commit/c88130f75b3bb449e9ec07ee35facf8f0f9bde03))
* **library:** enrich exact release identities with scoped health assessments ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([d6f10d6](https://github.com/Trigenys/sims-mod-health/commit/d6f10d69290cbb3d84b2533ca110c8816fa4e3bd))
* **library:** expose local source associations in mod detail ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([b7c4231](https://github.com/Trigenys/sims-mod-health/commit/b7c423100f83539777b26b28cca2e2dbfc7d370a))
* **library:** expose local source associations in mod detail ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([844bbf1](https://github.com/Trigenys/sims-mod-health/commit/844bbf1880cd731901c3f8ffccf35a0690cbe248))
* **library:** expose local source associations in mod detail ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([8d3ec52](https://github.com/Trigenys/sims-mod-health/commit/8d3ec5246770979dfda7009ceabbf8e3e2653537))
* **library:** expose local source associations in mod detail ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([577f622](https://github.com/Trigenys/sims-mod-health/commit/577f622061360fd91f62c32dd9aea8c4be3deb19))
* **library:** expose offline inventory for ownership review ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([23bc4c1](https://github.com/Trigenys/sims-mod-health/commit/23bc4c19b82d89544f632d6d21aaf259b601fdf8))
* **library:** persist user source bindings by content hash ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([487c55c](https://github.com/Trigenys/sims-mod-health/commit/487c55cd3b51e08f1c3df4ca5d15de47208323f9))
* **library:** persist user source bindings by content hash ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([bccd72a](https://github.com/Trigenys/sims-mod-health/commit/bccd72a5f20edc92e0fac6d5edd96c63405e068c))
* **library:** wire persistent source binding storage and native command ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([7a3ac04](https://github.com/Trigenys/sims-mod-health/commit/7a3ac046720d4f715263aabc617349789bab80c7))
* **library:** wire persistent source binding storage and native command ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([7447e50](https://github.com/Trigenys/sims-mod-health/commit/7447e5036fac12bb2925d6653d91438cf5ec1b9b))
* **library:** wire persistent source binding storage and native command ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([812d844](https://github.com/Trigenys/sims-mod-health/commit/812d84432f6a4a3b7038d6a08c85e521f62763ec))
* **ownership:** store explicit revisioned file manifests ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([9f5263e](https://github.com/Trigenys/sims-mod-health/commit/9f5263ef82e0f45c5a17e62f2b61c08ce9f20b5a))
* **ownership:** store explicit revisioned file manifests ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([8842380](https://github.com/Trigenys/sims-mod-health/commit/88423802600808eb5369cd078dc54e5319399d94))
* **ownership:** wire SQLite migration and narrow native commands ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([d64bec8](https://github.com/Trigenys/sims-mod-health/commit/d64bec8c8d12f0768574541bce6fed8da9565f1c))
* **ownership:** wire SQLite migration and narrow native commands ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([a7f4a98](https://github.com/Trigenys/sims-mod-health/commit/a7f4a98e9217d4fb8f365b85d4aeec0260684aeb))
* prevent premature installation of target-patch downloads and expose scope ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([ad86885](https://github.com/Trigenys/sims-mod-health/commit/ad868850cd41e490df7f750ce2f64d40fd776dcc))
* **recovery:** schema v12, startup detection and transaction fault fixtures ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([07adcbe](https://github.com/Trigenys/sims-mod-health/commit/07adcbeff0cf66c21e5aeb214dc6915f48cbe4e4))
* **registry:** add reliability controls, tests and operational contract ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([77280bd](https://github.com/Trigenys/sims-mod-health/commit/77280bde29b3c20b3e8aa8278bc065be6d69acea))
* **registry:** add reliability controls, tests and operational contract ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([bc8aa48](https://github.com/Trigenys/sims-mod-health/commit/bc8aa4838a147488cbda77880499cfce81094515))
* **registry:** add reliability controls, tests and operational contract ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([bdd9e60](https://github.com/Trigenys/sims-mod-health/commit/bdd9e60aae327207ce6e6a99614458025e61db44))
* **registry:** configure and test connection from settings ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([8f74fb3](https://github.com/Trigenys/sims-mod-health/commit/8f74fb3b69b257f93019156124c952473745ddef))
* **registry:** configure and test connection from settings ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([b20fc8f](https://github.com/Trigenys/sims-mod-health/commit/b20fc8fcd920061bb39a6c47aa94f80b786f680a))
* **registry:** configure and test connection from settings ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([780e9ac](https://github.com/Trigenys/sims-mod-health/commit/780e9ac9b9caf167497c5735f519d91200328cb7))
* **registry:** distinguish liveness, readiness and observed catalog coverage ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([b1b21a8](https://github.com/Trigenys/sims-mod-health/commit/b1b21a80cf4aca14b3f99dd689198d03f5be438e))
* **registry:** offer hashed public GitHub assets for compatible recommended releases ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([377347e](https://github.com/Trigenys/sims-mod-health/commit/377347ed08c840b31247791439e1f749992b2370))
* **registry:** persist explicit endpoint configuration ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([8c5739b](https://github.com/Trigenys/sims-mod-health/commit/8c5739bc56d6f08b0ada78bb9f83492817b38166))
* **registry:** retain historical Sims 4 patch catalog and verified platform builds ([9d680da](https://github.com/Trigenys/sims-mod-health/commit/9d680da6cebfbb10f4bca0c747ec1aa1829a710e))
* serialize native Mods scans and mutations without blocking staging workers ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([7da8161](https://github.com/Trigenys/sims-mod-health/commit/7da81615bcae8638cc14e29656344b58f9e08392))
* **ui:** approved Lavender Porcelain theme across desktop surfaces ([08eac9a](https://github.com/Trigenys/sims-mod-health/commit/08eac9ae03d1f52fdefd8b5b834b2fdc0103aec9))
* **ui:** connect live mod detail to localized ownership and plan review ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([439026b](https://github.com/Trigenys/sims-mod-health/commit/439026b45f00c8c5ae6b5cf0c5783a0f54079174))
* **ui:** persistent preparation queue and per-job retry/pause/resume ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([e4966b6](https://github.com/Trigenys/sims-mod-health/commit/e4966b624b2535317947637e64fa9efb18cd4656))
* **ui:** queue recommended downloads and refresh exact installation after writes ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([eaafbc1](https://github.com/Trigenys/sims-mod-health/commit/eaafbc1a1c5f7adf21ae2fd62696dc816bb5e1c1))
* **ui:** reuse pinned Lucide icons in navigation and library ([1d335e3](https://github.com/Trigenys/sims-mod-health/commit/1d335e339bfef87d633d0fdec9b5e6a35d45321a))
* **ui:** review and install selected mod replacements in one batch ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([937bd94](https://github.com/Trigenys/sims-mod-health/commit/937bd945b46d382b2c56e7d763c07118d705f941))
* **ui:** review ownership and archive replacement with native dry-run ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([8f64129](https://github.com/Trigenys/sims-mod-health/commit/8f64129c8683a53375b7ebad5fffd783dd3cd6ca))
* **ui:** UX/UI/CX redesign across Library, Mod Detail, Health, Updates, Recovery and Discover ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([7eb4a48](https://github.com/Trigenys/sims-mod-health/commit/7eb4a487d128d9eca5baf1c69bd2396b6a83ffda))
* **ui:** wire explicit manual installation and recovery actions ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([460ea49](https://github.com/Trigenys/sims-mod-health/commit/460ea4994a594828706fe1450b1f47d83846b69d))
* **ui:** wire isolated installation rehearsal and recovery status ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([c5d7b09](https://github.com/Trigenys/sims-mod-health/commit/c5d7b0901eeabd35b2964983ff2dfda8f1625f6d))
* **ux:** compact dashboard, live first-steps checklist and contextual setup ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([3f1b2d2](https://github.com/Trigenys/sims-mod-health/commit/3f1b2d29900289d001cdc0ce4d4b2ec353a88964))
* **ux:** compact menu pages, Overview action cockpit, Library quick filters & duplicate copies drawer ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([#143](https://github.com/Trigenys/sims-mod-health/issues/143)) ([a49fb45](https://github.com/Trigenys/sims-mod-health/commit/a49fb458263b3a0dd08aa5c5a175472d584f4ee5))
* **ux:** compact overview and tabular Health workspace for beta.9 ([cf44ab1](https://github.com/Trigenys/sims-mod-health/commit/cf44ab19a35ee7b417d678cb86826cec43e23935))
* **ux:** interactive first-run and upgrade guide, actionable overview ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([b54a97a](https://github.com/Trigenys/sims-mod-health/commit/b54a97ac5057208033b5c76362e5c07094eeb29e))
* **ux:** reveal mod files in Windows Explorer and add toast micro-feedback ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([#144](https://github.com/Trigenys/sims-mod-health/issues/144)) ([3dd799e](https://github.com/Trigenys/sims-mod-health/commit/3dd799ea7609e1a2930f1af5b57c8ffe4fb709b7))
* **windows:** conservative process observation for recovery readiness ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([fba145b](https://github.com/Trigenys/sims-mod-health/commit/fba145b58164275dbaf8b6ab6460ff4e62119c42))


### Bug Fixes

* **beta9:** restore first-run setup and pin beta.8 upgrade contract; cover compact UX ([5d3bbda](https://github.com/Trigenys/sims-mod-health/commit/5d3bbdab29e05a439f144d937374f648db9b4b56))
* **ci:** apply logged formatting and prevent mock reset returning teardown callback ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([5fdfba4](https://github.com/Trigenys/sims-mod-health/commit/5fdfba452dccd112b581da6ecc9804b96188ffb1))
* **ci:** preserve literal PowerShell regex anchors in workflow ([4b695c8](https://github.com/Trigenys/sims-mod-health/commit/4b695c84fbaa1f13e71372c53781dd27616a21b8))
* **ci:** support historical macOS patch records and constrain Babel resolution ([3be5896](https://github.com/Trigenys/sims-mod-health/commit/3be5896f23f463fa94afc398d063e782b22407ac))
* **identity:** align registry wire contract and expose identity metadata ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([ce4445d](https://github.com/Trigenys/sims-mod-health/commit/ce4445dded9bc5d3a59cbc6a8d62d1dd2fb5588b))
* **identity:** align registry wire contract and expose identity metadata ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([eb194c1](https://github.com/Trigenys/sims-mod-health/commit/eb194c17b370df36c8970e39ae0c1d0e75240970))
* **identity:** align registry wire contract and expose identity metadata ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([2a19f69](https://github.com/Trigenys/sims-mod-health/commit/2a19f692e3a4b833dbb5943bbdc5554e1657f9b6))
* **identity:** align registry wire contract and expose identity metadata ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([d1d1bf0](https://github.com/Trigenys/sims-mod-health/commit/d1d1bf0aad816662a486532f637a11b527fe5ed5))
* **integration:** address CI formatting and SQLite advisory ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([e6bcd3d](https://github.com/Trigenys/sims-mod-health/commit/e6bcd3da78f4ba097f311f5c90016ecfd3ac16bf))
* **integration:** address CI formatting and SQLite advisory ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([b908a6f](https://github.com/Trigenys/sims-mod-health/commit/b908a6fc9bec394fb8e92dfc8ebaf842426602f5))
* **integration:** address CI formatting and SQLite advisory ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([a639fcc](https://github.com/Trigenys/sims-mod-health/commit/a639fcce499c7424945bf7f488487544177d906d))
* **integration:** address CI formatting and SQLite advisory ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([9615acc](https://github.com/Trigenys/sims-mod-health/commit/9615acc9a7d468bec317b48a99c59fb53a629598))
* **integration:** address CI formatting and SQLite advisory ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([5a1fb9d](https://github.com/Trigenys/sims-mod-health/commit/5a1fb9d6d138a619c0e26f350026bc5b273d331a))
* **integration:** address CI formatting and SQLite advisory ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([e40fe74](https://github.com/Trigenys/sims-mod-health/commit/e40fe74eae4294336e83009191759e03cde8bef8))
* **integration:** address CI formatting and SQLite advisory ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([3ff14f0](https://github.com/Trigenys/sims-mod-health/commit/3ff14f068d1b21a249d459f1994b9ad7444186be))
* **library:** display real registry state ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([4c64251](https://github.com/Trigenys/sims-mod-health/commit/4c64251fc1578dba11ffc4ecc0c886961c253d28))
* **library:** enrich local inventory with registry matches ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([553112a](https://github.com/Trigenys/sims-mod-health/commit/553112a07d6b2b22390807893d4a69abee06fe5e))
* **library:** enrich local inventory with registry matches ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([39af3ec](https://github.com/Trigenys/sims-mod-health/commit/39af3ec9ba99ca70cf5c1156a3252f6af0aa4b2a))
* **library:** enrich local inventory with registry matches ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([2cd79b3](https://github.com/Trigenys/sims-mod-health/commit/2cd79b3f4c119c99da3d22e2cd5d1a536cf6a5f6))
* **library:** explain missing fingerprints for source linking ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([3887559](https://github.com/Trigenys/sims-mod-health/commit/3887559b6fa794ef184b7fcb5f95f01338d2f1d5))
* **library:** group exact release files without merging uncertain identities ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([8979936](https://github.com/Trigenys/sims-mod-health/commit/8979936941b053350b910fbd795df9e76779087c))
* **msi:** version personal beta 7 and qualify direct upgrade from beta 6 ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([e231310](https://github.com/Trigenys/sims-mod-health/commit/e2313102f9124b5ec7b9f9e0ffc94228149087e7))
* **registry:** explicit endpoint, safe errors and readiness probe ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([f26b056](https://github.com/Trigenys/sims-mod-health/commit/f26b056276e8e3fb2161d3995fc5a0d3249e8352))
* **registry:** patch-specific replacement selection ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([b2d367a](https://github.com/Trigenys/sims-mod-health/commit/b2d367a7909373e30a54ef781f25bb7edd3a974c))
* **registry:** patch-specific replacement selection ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([ad029c7](https://github.com/Trigenys/sims-mod-health/commit/ad029c7030e24f9f50b49180dc5197f691d26573))
* **registry:** patch-specific replacement selection ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([5aa2e18](https://github.com/Trigenys/sims-mod-health/commit/5aa2e181df19ade1fddd7f625bcbb6d45796f3ab))
* **registry:** patch-specific replacement selection ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([4bd73f4](https://github.com/Trigenys/sims-mod-health/commit/4bd73f4fdc9ab9ab0f6a09d23979107b4c68ca25))
* **registry:** share endpoint policy and preserve local inventory on outage ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([710ca5c](https://github.com/Trigenys/sims-mod-health/commit/710ca5c79ec0132a3eb2dc4a30986cc8f22b8035))
* **registry:** share endpoint policy and preserve local inventory on outage ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([0b26de9](https://github.com/Trigenys/sims-mod-health/commit/0b26de93f3756f7a10f6ed85338ff32cddd74359))
* **registry:** share endpoint policy and preserve local inventory on outage ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([c8dcd6d](https://github.com/Trigenys/sims-mod-health/commit/c8dcd6dd39784dac90b8aad864b44e4cc2f1310b))
* **registry:** share endpoint policy and preserve local inventory on outage ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([6bc9fd7](https://github.com/Trigenys/sims-mod-health/commit/6bc9fd723a89dbc50f4ea2a03388d85d96a754d6))
* **release:** preserve pre-upgrade SQLite snapshot and qualify published beta migration and Authenticode ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([7a30b8f](https://github.com/Trigenys/sims-mod-health/commit/7a30b8f9b009cb5b8a3381a9e615733ec513e1ed))
* **release:** qualify redesign as beta.11 against delivered beta.10 MSI ([b73fb5b](https://github.com/Trigenys/sims-mod-health/commit/b73fb5bb644eb66535d4d1704697163f6e152e0a))
* **setup:** honor selected program in all lookups and migrate guide state ([d60248d](https://github.com/Trigenys/sims-mod-health/commit/d60248dab84e41238368f5f8b626069542908c52))
* **setup:** persist game and user paths across upgrades - beta.10 ([0496cc8](https://github.com/Trigenys/sims-mod-health/commit/0496cc8651b936a3a60c30aecfa2cb149ad6a05d))
* **setup:** remove duplicated source tail before beta10 qualification ([e02a750](https://github.com/Trigenys/sims-mod-health/commit/e02a75038f783517851956258e6e261a1e034050))
* **setup:** restore SQLite paths and durable onboarding across MSI upgrades ([102abd4](https://github.com/Trigenys/sims-mod-health/commit/102abd49b7d8a83f6afa8a055dfa4ce27f401df7))
* **ui:** invalidate rehearsal results on every plan change ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([d61bcd0](https://github.com/Trigenys/sims-mod-health/commit/d61bcd0679b682e5668c6eb6112f73b2d1275e2d))
* **ui:** preserve original green brand palette and approved layout ([46be176](https://github.com/Trigenys/sims-mod-health/commit/46be1767c1d2031ea7b350352d4f277b65121ea8))
* **ui:** restore orange logo accent alongside emerald brand palette ([91e9249](https://github.com/Trigenys/sims-mod-health/commit/91e9249bae32394c63575da4047bbf460039ea48))
* **ux:** accessible checklist labels, localized counts and compact onboarding ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([de43c17](https://github.com/Trigenys/sims-mod-health/commit/de43c174b34a0afb6d7ae78552a5de3ebd429724))
* **ux:** restore closing parenthesis in compact setup props ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([eb33849](https://github.com/Trigenys/sims-mod-health/commit/eb3384963f1ea371cba3fb8a5d046911b1efc884))


### Performance

* **bulk:** index path claims and short-circuit ambiguous associations ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([4c5c4ba](https://github.com/Trigenys/sims-mod-health/commit/4c5c4bac9cd397b501d692b7b9c9fc5e084cb255))


### Documentation

* **bulk:** queue guarantees and remaining installation gates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([bcbdfaa](https://github.com/Trigenys/sims-mod-health/commit/bcbdfaa478dc84a5a44c5730aa20c5c2798b0ad5))
* define bulk review, concurrency and remaining acceptance gates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([c6671f4](https://github.com/Trigenys/sims-mod-health/commit/c6671f4cf8d92eaaf279caa05ad61f6ae0fddb63))
* define durable recovery contract and activation gates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([7b76c1b](https://github.com/Trigenys/sims-mod-health/commit/7b76c1bb41f8695ac65f9d234c54f98a0b0dd2e5))
* **inbox:** document intake guarantees and remaining gates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([bc132f1](https://github.com/Trigenys/sims-mod-health/commit/bc132f13f8de59a5d918b6956787b8b66f33fc19))
* **library:** define source link identity and safety boundaries ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([d295d9f](https://github.com/Trigenys/sims-mod-health/commit/d295d9ff2e671a7808ea0bdf8c31808c8c22a85c))
* **library:** document evidence boundaries and integration gates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([24d22f4](https://github.com/Trigenys/sims-mod-health/commit/24d22f4aed1650fc2f20edad17e9cb3631ef3b18))
* **ownership:** define explicit membership and safe replacement boundary ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([cb30a86](https://github.com/Trigenys/sims-mod-health/commit/cb30a86fcdbd2e4deb1919be966f19c416539e74))
* record concurrent archive/planner contract and open qualification gates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([53a8b8e](https://github.com/Trigenys/sims-mod-health/commit/53a8b8e627b8f79aaabe3432905659be71cf229f))
* record exact green baseline and trigger cumulative qualification ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([221651b](https://github.com/Trigenys/sims-mod-health/commit/221651b871988ba29002b360f35274631a2288ac))
* record manual activation and remaining release gates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([fe2c2b6](https://github.com/Trigenys/sims-mod-health/commit/fe2c2b6983f7cebd84e74e2193240e042600163b))
* record rehearsal proof boundaries and Windows activation gates ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([cdb8da7](https://github.com/Trigenys/sims-mod-health/commit/cdb8da7ed1f04d2fa61442b4b983e903e3dba814))
* record target-patch scope and assisted source qualification limits ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([c0581ee](https://github.com/Trigenys/sims-mod-health/commit/c0581eed10777ab6332cf5bf5741ddd6bac32c60))
* **security:** finish P2 README and patch TS4Script ZIP dependency ([#121](https://github.com/Trigenys/sims-mod-health/issues/121)) ([7906e43](https://github.com/Trigenys/sims-mod-health/commit/7906e432c3e050d45f6fc3972f1f1d6bbf154053))


### Refactoring

* **download:** reuse allowlisted bounded transport for inbox ([#124](https://github.com/Trigenys/sims-mod-health/issues/124)) ([5f14594](https://github.com/Trigenys/sims-mod-health/commit/5f145940d0dfe20d883b01e4beafe0944691ea94))

## [0.1.0-beta.6](https://github.com/Trigenys/sims-mod-health/compare/v0.1.0-beta.5...v0.1.0-beta.6) (2026-09-30)


### Features

* finish actionable conflict groups on current main ([#115](https://github.com/Trigenys/sims-mod-health/issues/115)) ([fe6ef65](https://github.com/Trigenys/sims-mod-health/commit/fe6ef65674cbfe6cb40789d0cd86e7b8e071c3e9))
* group conflict evidence into actionable clusters ([#110](https://github.com/Trigenys/sims-mod-health/issues/110)) ([0467381](https://github.com/Trigenys/sims-mod-health/commit/0467381cc09e59e07a52a32a2e3f57de72718507))
* make desktop app bilingual FR/EN ([#98](https://github.com/Trigenys/sims-mod-health/issues/98)) ([e994fa5](https://github.com/Trigenys/sims-mod-health/commit/e994fa5c9cd6408e12265f2b0cb50a4341f6a3af))
* make Discover explain prerequisites and useful recommendations ([#116](https://github.com/Trigenys/sims-mod-health/issues/116)) ([80461b6](https://github.com/Trigenys/sims-mod-health/commit/80461b61a4b555cc1eec31944f27ffd46295f370)), closes [#105](https://github.com/Trigenys/sims-mod-health/issues/105) [#99](https://github.com/Trigenys/sims-mod-health/issues/99)
* replace Mods-only onboarding with complete Sims setup ([#111](https://github.com/Trigenys/sims-mod-health/issues/111)) ([8e0a809](https://github.com/Trigenys/sims-mod-health/commit/8e0a809667810e332eb9958def9b325873ecec81))


### Bug Fixes

* unify landing and desktop brand logo ([#109](https://github.com/Trigenys/sims-mod-health/issues/109)) ([d5643da](https://github.com/Trigenys/sims-mod-health/commit/d5643daed1f9b8945a36cb65be64fcb6572d7757))

## [0.1.0-beta.5](https://github.com/Trigenys/sims-mod-health/compare/v0.1.0-beta.4...v0.1.0-beta.5) (2026-09-28)


### Features

* add official provider update handoff and post-update verification ([#90](https://github.com/Trigenys/sims-mod-health/issues/90)) ([a10844f](https://github.com/Trigenys/sims-mod-health/commit/a10844fb09fbcd703309058c441964a0d8339f0f))
* add provenance-bearing Game/DLC manifest health engine ([#89](https://github.com/Trigenys/sims-mod-health/issues/89)) ([8f7ec1e](https://github.com/Trigenys/sims-mod-health/commit/8f7ec1e352039aa00f63cf1bf94f9cd67bcc5a1d))
* detect local game build provider and DLC inventory ([#84](https://github.com/Trigenys/sims-mod-health/issues/84)) ([7d27131](https://github.com/Trigenys/sims-mod-health/commit/7d271310d96bf1ca8c0d0f00078de9ec3f70c3c3))
* unify Game, DLC and Mod health UI ([#92](https://github.com/Trigenys/sims-mod-health/issues/92)) ([d8ef2a5](https://github.com/Trigenys/sims-mod-health/commit/d8ef2a5f9aa98cfd5a4dc25cf06af7bfb73b509e))


### Documentation

* define unified Game + DLC health architecture ([#83](https://github.com/Trigenys/sims-mod-health/issues/83)) ([d390153](https://github.com/Trigenys/sims-mod-health/commit/d39015356616b9f26c6a8cbe42b9369c8900a167))

## [0.1.0-beta.4](https://github.com/Trigenys/sims-mod-health/compare/v0.1.0-beta.3...v0.1.0-beta.4) (2026-09-27)


### Features

* scan a real Mods folder and load the real library ([#71](https://github.com/Trigenys/sims-mod-health/issues/71)) ([9c1c660](https://github.com/Trigenys/sims-mod-health/commit/9c1c6600fe61a25acd0f8fdf89fb834a70fc32b8))
* standardize canonical product navigation ([#68](https://github.com/Trigenys/sims-mod-health/issues/68)) ([8e025bd](https://github.com/Trigenys/sims-mod-health/commit/8e025bdbe5c994cda3bfaee1b1eb343f4aa465c0))

## [0.1.0-beta.3](https://github.com/Trigenys/sims-mod-health/compare/v0.1.0-beta.2...v0.1.0-beta.3) (2026-09-27)


### Bug Fixes

* promote reliable AppFactory MSI validation ([#65](https://github.com/Trigenys/sims-mod-health/issues/65)) ([10d8ba1](https://github.com/Trigenys/sims-mod-health/commit/10d8ba1bf532a223bc50b0e55f25abac360ccc81))

## [0.1.0-beta.2](https://github.com/Trigenys/sims-mod-health/compare/v0.1.0-beta.1...v0.1.0-beta.2) (2026-09-27)


### Features

* add public beta download landing ([#48](https://github.com/Trigenys/sims-mod-health/issues/48)) ([0a66f4f](https://github.com/Trigenys/sims-mod-health/commit/0a66f4f127451bcbbbb21463c5a2f891dd60acdf))
* adopt five-surface desktop product architecture ([#58](https://github.com/Trigenys/sims-mod-health/issues/58)) ([7dbd54e](https://github.com/Trigenys/sims-mod-health/commit/7dbd54e6c53418bcbf44eb231c7efc1fbbe0ba00))
* make public landing bilingual EN / FR ([#54](https://github.com/Trigenys/sims-mod-health/issues/54)) ([299c7e0](https://github.com/Trigenys/sims-mod-health/commit/299c7e015d457d1de116232b2cc94031c791f830))
* replace landing with approved Stitch design ([#50](https://github.com/Trigenys/sims-mod-health/issues/50)) ([8b9b584](https://github.com/Trigenys/sims-mod-health/commit/8b9b584ad476b175a3708357cacf8f7d821ed79e))
* route public links through professional site pages ([#56](https://github.com/Trigenys/sims-mod-health/issues/56)) ([f559544](https://github.com/Trigenys/sims-mod-health/commit/f559544c62e6244e5b8bad654a2f3294a69e548a))


### Bug Fixes

* expand landing on wide desktop screens ([#52](https://github.com/Trigenys/sims-mod-health/issues/52)) ([acecebd](https://github.com/Trigenys/sims-mod-health/commit/acecebd2c9af7cd2a6bfcdb4ebd986cd7bff7c40))
* make release contract compatible with beta bumps ([#63](https://github.com/Trigenys/sims-mod-health/issues/63)) ([0b2582c](https://github.com/Trigenys/sims-mod-health/commit/0b2582cf78aae812b982d39cd55c3946ea27ec34))
