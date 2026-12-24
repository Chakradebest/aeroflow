# Contributing

Thanks for helping. For anything larger than a fix, open an issue first, so the idea can be discussed
before the work is done.

1. Set up the project as described in the [README](README.md).
2. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DESIGN.md](docs/DESIGN.md).
3. Make one change per pull request, with a test where a test is possible.
4. Before opening it, run:

```powershell
cargo fmt --all --check
```
```powershell
cargo clippy --workspace --all-targets -- -D warnings
```
```powershell
cargo test --workspace
```
```powershell
npm run build
```
```powershell
npm test
```

If you touched the timer, the window or a screen, also run `npm run app:debug` and `npm run smoke`.

## Rules that matter most

- The timer lives in Rust and works from timestamps. Never count ticks or frames.
- Never show made-up data as real. An unfinished screen says that it's unfinished.
- Colors come from the theme. `npm test` checks that text stays readable.
- No analytics, and no network request without a setting that explains it.
- No keys or secrets in the repository.
- Assets follow [ASSETS.md](ASSETS.md).
