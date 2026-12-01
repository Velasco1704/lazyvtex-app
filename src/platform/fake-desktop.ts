import type { Desktop } from './desktop.js';

const missing = (name: string) => (): never => {
  throw new Error('The fake desktop has no ' + name);
};
const rejects = (name: string) => (): Promise<never> => Promise.reject(new Error('The fake desktop has no ' + name));
export function fakeDesktop(parts: Partial<Desktop> = {}): Desktop {
  const base: Desktop = {
    fs: {
      readFile: rejects('fs.readFile'),
      writeFile: rejects('fs.writeFile'),
      mkdir: rejects('fs.mkdir'),
      exists: rejects('fs.exists'),
      stat: rejects('fs.stat'),
      readdir: rejects('fs.readdir'),
      realpath: rejects('fs.realpath'),
      copyFile: rejects('fs.copyFile'),
    },
    os: { homedir: rejects('os.homedir'), tmpdir: rejects('os.tmpdir'), platform: rejects('os.platform') },
    shell: {
      trashItem: rejects('shell.trashItem'),
      openPath: rejects('shell.openPath'),
      showItemInFolder: rejects('shell.showItemInFolder'),
    },
    window: { show: rejects('window.show'), setOptions: rejects('window.setOptions') },
    notification: { show: rejects('notification.show') },
    permissions: {
      state: rejects('permissions.state'),
      request: rejects('permissions.request'),
      manage: rejects('permissions.manage'),
    },
    app: { dock: { setIcon: rejects('app.dock.setIcon') } },
    tray: { set: rejects('tray.set') },
    globalShortcut: { register: rejects('globalShortcut.register') },
    childProcess: {
      exec: rejects('childProcess.exec'),
      spawn: missing('childProcess.spawn'),
    },
  };
  return { ...base, ...parts };
}
