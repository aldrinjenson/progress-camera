import { launchImageLibraryAsync } from 'expo-image-picker';

// "2026:11:20 14:03:22" (EXIF DateTimeOriginal), local time.
const fromExif = (v: unknown): number | null => {
  const m = typeof v === 'string' && v.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
};

// Camera file names like "20261120_140322.jpg" or "IMG_20261120_140322.jpg".
const fromName = (name?: string | null): number | null => {
  const m = name?.match(/(\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
};

/**
 * Opens the system photo picker. quality: 1 with no editing hands back the
 * original bytes (no re-encode). Each photo is dated by when it was taken.
 */
export async function pickFromGallery(): Promise<{ uri: string; takenAt: number }[]> {
  const r = await launchImageLibraryAsync({
    mediaTypes: 'images',
    allowsMultipleSelection: true,
    allowsEditing: false,
    quality: 1,
    exif: true,
    orderedSelection: true,
  });
  if (r.canceled) return [];
  const now = Date.now();
  return r.assets.map((a) => ({
    uri: a.uri,
    takenAt:
      fromExif(a.exif?.DateTimeOriginal) ?? fromExif(a.exif?.DateTimeDigitized) ?? fromExif(a.exif?.DateTime) ?? fromName(a.fileName) ?? now,
  }));
}
