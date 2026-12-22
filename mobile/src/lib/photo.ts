import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

const DOCUMENT_SIDE = 1600;
const AVATAR_SIDE = 512;

export type PhotoSource = 'camera' | 'gallery';
export type PhotoResult = { kind: 'ok'; uri: string } | { kind: 'cancelled' } | { kind: 'denied' };

/** Фото документа: до 1600 px по длинной стороне, JPEG 0.8. */
export const pickDocumentPhoto = (source: PhotoSource): Promise<PhotoResult> => pickPhoto(source, DOCUMENT_SIDE, {});

/** Аватар: квадрат, который пользователь выбирает сам, до 512 px. */
export const pickAvatar = (source: PhotoSource): Promise<PhotoResult> =>
  pickPhoto(source, AVATAR_SIDE, { allowsEditing: true, aspect: [1, 1] });

async function pickPhoto(source: PhotoSource, maxSide: number, extra: ImagePicker.ImagePickerOptions): Promise<PhotoResult> {
  if (source === 'camera') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) return { kind: 'denied' };
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, ...extra };
  const picked =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (asset === undefined) return { kind: 'cancelled' };

  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > maxSide) {
    context.resize(asset.width >= asset.height ? { width: maxSide } : { height: maxSide });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return { kind: 'ok', uri: saved.uri };
}
