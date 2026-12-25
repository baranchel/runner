// RA-59: since SDK 58 Expo starts React Native only when a screen (UIScene) connects. When iOS wakes a closed app for a new workout there may be none,
// and then no JavaScript runs. This starts the app without a screen in that case, and the screen takes over the same window when the user opens it.
// Release builds only: a dev build waits for the dev launcher. Check: node plugins/background-start.check.js
const fs = require('fs')
const path = require('path')
const { withAppDelegate, withDangerousMod } = require('expo/config-plugins')

function replace(source, anchor, text, file) {
  if (source.split(anchor).length !== 2) throw new Error(`background-start: ${file} has changed, "${anchor.trim()}" was not found exactly once`)
  return source.replace(anchor, () => text)
}

const appDelegate = source => replace(source,
  '    return super.application(application, didFinishLaunchingWithOptions: launchOptions)\n',
  `#if !DEBUG
    // An opened app gets its screen at once; still none after this time = iOS woke us in the background.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
      guard let self = self, self.window == nil, application.applicationState == .background,
        let factory = self.reactNativeFactory else { return }
      let window = UIWindow(frame: UIScreen.main.bounds)
      self.window = window
      windowWithoutScene = window
      factory.startReactNative(withModuleName: "main", in: window, initialProperties: nil, launchOptions: nil)
    }
#endif
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
`, 'AppDelegate.swift') + `
/// The running app while it has no screen yet; SceneDelegate takes it.
var windowWithoutScene: UIWindow?
`

const sceneDelegate = source => 'import UIKit\n' + replace(source, '  // Extension point for config plugins.\n',
  `  override func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
    guard let window = windowWithoutScene, let windowScene = scene as? UIWindowScene else {
      super.scene(scene, willConnectTo: session, options: connectionOptions)
      return
    }
    // Woken in the background before: show the app that is already running instead of starting a second one.
    windowWithoutScene = nil
    window.windowScene = windowScene
    window.frame = windowScene.coordinateSpace.bounds
    self.window = window
    window.makeKeyAndVisible()
    if !connectionOptions.urlContexts.isEmpty {
      self.scene(scene, openURLContexts: connectionOptions.urlContexts)
    }
    connectionOptions.userActivities.forEach { self.scene(scene, continue: $0) }
  }
`, 'SceneDelegate.swift')

module.exports = config => withDangerousMod(
  withAppDelegate(config, c => { c.modResults.contents = appDelegate(c.modResults.contents); return c }),
  ['ios', c => {
    const file = path.join(c.modRequest.platformProjectRoot, c.modRequest.projectName, 'SceneDelegate.swift')
    fs.writeFileSync(file, sceneDelegate(fs.readFileSync(file, 'utf8')))
    return c
  }])
module.exports.appDelegate = appDelegate
module.exports.sceneDelegate = sceneDelegate
