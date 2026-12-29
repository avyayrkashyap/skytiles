# SkyTiles

Switch between your windows on a Mac, and keep the ones you use together side by side.

- **Option+Tab** moves through your apps, and so do the up and down arrows. Left and right choose between an app's windows. Let go to switch.
- **Spaces** are windows that open together. Drag a window onto the plus to make one, and drag its windows onto each other to swap them.
- **Focus on One Window** hides everything behind the window you're using.

## Run it

There is no download yet. You need a Mac with Node.js and Xcode's command line tools.

```
npm install
npm start
```

SkyTiles then sits in the menu bar, and a short tutorial asks for the permissions it needs. Started this way, macOS gives them to your terminal app.

## Make the app

`npm run dist` puts SkyTiles.app, a disk image and a ZIP in `dist/`, for Macs with Apple silicon and macOS 26 or newer. They aren't signed with a developer certificate yet, so they are only for trying out on the Mac that built them, and macOS asks for the permissions again after each build. With a Developer ID certificate, take `identity` and `hardenedRuntime` out of `package.json`.

## Work on it

- `main.js` runs the menu bar, the windows and the permissions.
- `switcher.js` holds the Option+Tab and Spaces logic, and `overlay.*` is what you see.
- `windows.m` lists, focuses, arranges and photographs windows. `listener.c` reports when they change.

`npm test` checks the keys, the Spaces, the tutorial and that macOS still reports windows. Run it after a macOS update: SkyTiles relies on SkyLight, a private macOS framework that can change without notice.

Versions follow semver. The steps for a new one are in `news.html`.
