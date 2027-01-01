// RA-71 / RA-70: the iPhone's own picker (square crop for a profile photo, the whole photo for a run), shrunk for upload. The packages need build 1.7.0.
import { Alert, Linking } from 'react-native'

export async function pickPhoto(from: 'camera' | 'library', square = true): Promise<string | null> {
  const Picker = await import('expo-image-picker')
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator')
  if (from === 'camera' && !(await Picker.requestCameraPermissionsAsync()).granted) {
    Alert.alert('Camera is off', 'Allow the camera for Soleprint in Settings to take a photo.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: () => Linking.openSettings() },
    ])
    return null
  }
  const options = { mediaTypes: ['images' as const], quality: 1,
    ...(square ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}) }
  const res = from === 'camera' ? await Picker.launchCameraAsync(options) : await Picker.launchImageLibraryAsync(options)
  if (res.canceled) return null
  const { uri, width, height } = res.assets[0], side = Math.min(width, height)
  let work = ImageManipulator.manipulate(uri)
  if (square) work = work.crop({ originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side })  // the library's crop may not be square
    .resize({ width: 512, height: 512 })
  else if (Math.max(width, height) > 1600) work = work.resize(width >= height ? { width: 1600 } : { height: 1600 })
  const image = await work.renderAsync()
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri
}
