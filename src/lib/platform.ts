/** What differs between the systems AeroFlow runs on. */
const agent = navigator.userAgent;

/** Windows shows the app with Chromium, macOS and Linux with WebKit. */
export const CHROMIUM = /Chrome\//.test(agent);
export const SYSTEM: 'windows' | 'mac' | 'linux' = /Windows/.test(agent) ? 'windows' : /Mac OS/.test(agent) ? 'mac' : 'linux';
export const SYSTEM_NAME = { windows: 'Windows', mac: 'macOS', linux: 'Linux' }[SYSTEM];
export const KEY_STORE = { windows: 'Windows Credential Manager', mac: 'your keychain', linux: 'your system keyring' }[SYSTEM];

document.documentElement.dataset.engine = CHROMIUM ? 'chromium' : 'webkit';
document.documentElement.dataset.system = SYSTEM;
