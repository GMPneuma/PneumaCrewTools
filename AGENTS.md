# Crew Tools development

This checkout targets Foundry v13; its integration branch is `foundry-v13`.

- Preserve existing uncommitted work.
- Maintain v12 on main and develop v13 on foundry-v13 in separate D:/Git/PneumaCrewTools-v12 and D:/Git/PneumaCrewTools-v13 folders.
- V13 uses https://raw.githubusercontent.com/GMPneuma/PneumaCrewTools/foundry-v13/static/module.json as its update feed. The packaged v13 manifest must retain that same URL.
- Publish every new v13 build as a stable GitHub release and explicitly mark it Latest (`--latest` or `make_latest=true`). Verify the Latest manifest, ZIP and v13 update feed after publication. Use version-specific manifest URLs for v12 installs.
- Publish matching release assets before advancing an update manifest. Do not advertise a development manifest as installable until its ZIP contains the same manifest channel, version, and compatibility.
- Use unique release tags across both branches.
- Selectively port relevant v12 fixes from main to foundry-v13; never merge the v13 migration into main while main maintains v12.
- Keep compatibility minimum and maximum at 13.
- All Foundry v13 builds use matching 2.x versions in package.json and static/module.json.
- Run relevant tests and typecheck/build before releasing.
- Build with ./scripts/deploy-local.ps1. Deploy with -Deploy -ServerStopped only after confirming the matching server is stopped.
- crewtools-target.json binds this checkout to W:/data/foundry13; do not redirect it to the other version.
- Keep separate test worlds; never migrate a v12 test world in place for v13 testing.
