// Native navigation bar options, shared by the root stack and the tab stacks. Spec 2026-12-18 §4a.
// iOS 26+ draws Liquid Glass by itself; older versions need a blur behind a transparent bar.
import { isLiquidGlassAvailable } from 'expo-glass-effect'
import { colors, palette } from '../utils/tokens'

const base = {
  headerShown: true,
  headerTintColor: palette.runningStrong,
  headerTitleStyle: { color: palette.ink },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal',
  contentStyle: { backgroundColor: colors.bgApp },
} as const

const seeThrough = {
  headerTransparent: true,
  ...(isLiquidGlassAvailable() ? {} : { headerBlurEffect: 'systemChromeMaterialLight' as const }),
}

/** Pages whose content scrolls under the bar. The scroll view needs contentInsetAdjustmentBehavior="automatic". */
export const pageHeader = { ...base, ...seeThrough } as const

/** Home, More and list pages: large title that shrinks on scroll. */
export const largeHeader = {
  ...pageHeader,
  headerLargeTitleEnabled: true,
  headerLargeTitleShadowVisible: false,
  headerLargeTitleStyle: { color: palette.ink },
} as const

/** Opaque bar: tabs with a switch, and screens with something fixed under the bar. Content starts below it. */
export const solidHeader = { ...base, headerTransparent: false, headerStyle: { backgroundColor: colors.bgApp } } as const
