# Security

Please report vulnerabilities privately, with **Report a vulnerability** on the repository's Security
tab, not in a public issue. Include the version and the steps to reproduce it.

Only the latest version gets fixes.

What limits the damage a bug can do: the interface may only reach the map services in its
content security policy, and may only call the commands listed in `src-tauri/capabilities/main.json`.
Keys for map services are kept by the operating system, are only used by the Rust side, and never return
to the interface. Other data is one unencrypted SQLite file in your user folder.
