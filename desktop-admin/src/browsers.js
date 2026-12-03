'use strict';
const path = require('node:path');

const WEB_URL = 'https://itechroar.github.io/kagaz-pdf-pro/web/';

/** The browser version of the console, with the server being managed prefilled. */
function webUrl(serverOrigin) {
  return serverOrigin ? `${WEB_URL}?server=${encodeURIComponent(serverOrigin)}` : WEB_URL;
}

const WINDOWS = [
  ['Google Chrome', ['Google\\Chrome\\Application\\chrome.exe']],
  ['Microsoft Edge', ['Microsoft\\Edge\\Application\\msedge.exe']],
  ['Mozilla Firefox', ['Mozilla Firefox\\firefox.exe']],
  ['Brave', ['BraveSoftware\\Brave-Browser\\Application\\brave.exe']],
  ['Opera', ['Opera\\launcher.exe', 'Programs\\Opera\\launcher.exe']],
  ['Vivaldi', ['Vivaldi\\Application\\vivaldi.exe']],
];
const MAC = ['Google Chrome', 'Microsoft Edge', 'Firefox', 'Brave Browser', 'Safari', 'Opera', 'Vivaldi', 'Arc'];
const LINUX = [
  ['Google Chrome', ['google-chrome', 'google-chrome-stable']],
  ['Chromium', ['chromium', 'chromium-browser']],
  ['Microsoft Edge', ['microsoft-edge', 'microsoft-edge-stable']],
  ['Mozilla Firefox', ['firefox']],
  ['Brave', ['brave-browser', 'brave']],
  ['Opera', ['opera']],
  ['Vivaldi', ['vivaldi']],
];

/**
 * Browsers installed on this computer, each with how to start it on a URL.
 * `exists(path)` and `which(command)` are injected so detection can be tested without the machine.
 */
function detectBrowsers({ platform, exists, which, env = {} }) {
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
    return WINDOWS.flatMap(([name, rels]) => {
      const file = roots.flatMap((root) => rels.map((rel) => path.win32.join(root, rel))).find(exists);
      return file ? [{ name, command: file, args: [] }] : [];
    });
  }
  if (platform === 'darwin') {
    return MAC.filter((app) => exists(`/Applications/${app}.app`) || exists(`${env.HOME || ''}/Applications/${app}.app`))
      .map((app) => ({ name: app === 'Firefox' ? 'Mozilla Firefox' : app.replace(' Browser', ''), command: 'open', args: ['-a', app] }));
  }
  return LINUX.flatMap(([name, commands]) => {
    const command = commands.map(which).find(Boolean);
    return command ? [{ name, command, args: [] }] : [];
  });
}

/** Only web addresses may be handed to a browser; anything else is refused. */
function launchArgs(browser, url) {
  if (!/^https?:\/\//i.test(url)) throw new Error('Only http and https addresses can be opened.');
  return [...browser.args, url];
}

module.exports = { WEB_URL, webUrl, detectBrowsers, launchArgs };
