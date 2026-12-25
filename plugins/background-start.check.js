// Run after every Expo upgrade: node plugins/background-start.check.js — does the plugin still fit the project template that Expo builds from?
const { execFileSync } = require('child_process')
const assert = require('assert')
const fs = require('fs'), os = require('os'), path = require('path')
const { appDelegate, sceneDelegate } = require('./background-start')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpl-'))
try {
  fs.copyFileSync(require.resolve('expo/template.tgz'), path.join(dir, 't.tgz'))
  execFileSync('tar', ['-xzf', 't.tgz'], { cwd: dir })   // relative: a drive letter means "remote host" to GNU tar
  const read = f => fs.readFileSync(path.join(dir, 'package/ios/HelloWorld', f), 'utf8').replace(/\r\n/g, '\n')
  const app = appDelegate(read('AppDelegate.swift')), scene = sceneDelegate(read('SceneDelegate.swift'))
  assert.ok(app.includes('var window: UIWindow?') && app.includes('var reactNativeFactory: RCTReactNativeFactory?'))
  if (process.argv[2] === 'print') console.log(app + '\n' + scene)
} finally { fs.rmSync(dir, { recursive: true, force: true }) }
console.log('background-start.check: ok')
