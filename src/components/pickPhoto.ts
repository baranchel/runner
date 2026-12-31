// RA-71: the iPhone's own picker with its square crop, shrunk for upload. The packages need build 1.7.0.
import { Alert, Linking } from 'react-native'

export async function pickPhoto(from: 'camera' | 'library'): Promise<string | null> {
  const Picker = await import('expo-image-picker')
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator')
  if (from === 'camera' && !(await Picker.requestCameraPermissionsAsync()).granted) {
    Alert.alert('Camera is off', 'Allow the camera for Soleprint in Settings to take a photo.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: () => Linking.openSettings() },
    ])
    return null
  }
  const options = { mediaTypes: ['images' as const], allowsEditing: true, aspect: [1, 1] as [number, number], quality: 1 }
  const res = from === 'camera' ? await Picker.launchCameraAsync(options) : await Picker.launchImageLibraryAsync(options)
  if (res.canceled) return null
  const { uri, width, height } = res.assets[0], side = Math.min(width, height)  // the library's crop may not be square
  const image = await ImageManipulator.manipulate(uri)
    .crop({ originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side })
    .resize({ width: 512, height: 512 }).renderAsync()
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri
}
