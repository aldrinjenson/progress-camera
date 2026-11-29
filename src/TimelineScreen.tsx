import { useEffect, useState } from 'react';
import { Alert, BackHandler, Dimensions, FlatList, Image, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Go } from '../App';
import { dayN, fmtDate, Photo, photosOf, photoUri, Store } from './store';
import { C, ui } from './ui';
import { pickFromGallery } from './importer';
import { openInPhotos } from './gallery';
import ZoomableImage from './ZoomableImage';

type Mode = 'grid' | 'compare' | 'flipbook';
const COLS = 3;
const W = Dimensions.get('window').width;
const TILE = (W - 4 * (COLS - 1)) / COLS;

export default function TimelineScreen({ store, go }: { store: Store; go: Go }) {
  const s = store.state!;
  const current = s.collections.find((c) => c.id === s.currentId)!;
  const photos = photosOf(s, current.id);
  const first = photos[0]?.takenAt ?? Date.now();
  const [mode, setMode] = useState<Mode>('grid');
  const [open, setOpen] = useState<Photo | null>(null);
  const [frame, setFrame] = useState(0);
  const [compareIdx, setCompareIdx] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);

  const importFromGallery = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const picked = await pickFromGallery();
      if (picked.length) await store.importPhotos(current.id, picked);
    } catch (e) {
      Alert.alert("Couldn't import", String(e));
    } finally {
      setImporting(false);
    }
  };

  useEffect(() => {
    if (mode !== 'flipbook' || photos.length < 2) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % photos.length), 400);
    return () => clearInterval(t);
  }, [mode, photos.length]);

  if (open) return <Viewer photo={open} day={dayN(first, open.takenAt)} store={store} close={() => setOpen(null)} />;

  const a = photos[0];
  const b = photos[compareIdx ?? photos.length - 1];

  return (
    <SafeAreaView style={ui.screen}>
      <View style={ui.bar}>
        <Pressable onPress={() => go('camera')}>
          <Text style={ui.link}>‹ Camera</Text>
        </Pressable>
        <Text style={ui.title}>{current.name}</Text>
        <Pressable onPress={importFromGallery} disabled={importing} style={{ width: 70, alignItems: 'flex-end' }}>
          <Text style={[ui.link, importing && { color: C.muted }]}>{importing ? 'Adding…' : '+ Add'}</Text>
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12 }}>
        {(['grid', 'compare', 'flipbook'] as Mode[]).map((m) => (
          <Pressable key={m} onPress={() => setMode(m)} style={[ui.pill, mode === m && { borderColor: C.signal }]}>
            <Text style={ui.text}>{m === 'grid' ? 'Timeline' : m === 'compare' ? 'Compare' : 'Flipbook'}</Text>
          </Pressable>
        ))}
      </View>

      {photos.length === 0 ? (
        <Text style={[ui.dim, { padding: 16 }]}>No photos yet. Take the first one (that's Day 1), or tap + Add to bring in older photos from your gallery.</Text>
      ) : mode === 'grid' ? (
        <FlatList
          data={[...photos].reverse()}
          numColumns={COLS}
          keyExtractor={(p) => p.id}
          columnWrapperStyle={{ gap: 4 }}
          contentContainerStyle={{ gap: 4 }}
          renderItem={({ item }) => (
            <Pressable onPress={() => setOpen(item)}>
              <Image source={{ uri: photoUri(item) }} style={{ width: TILE, height: TILE * 1.33 }} />
              <Text style={[ui.label, { position: "absolute", left: 6, bottom: 4, color: C.bone }]}>
                Day {dayN(first, item.takenAt)}
              </Text>
            </Pressable>
          )}
        />
      ) : mode === 'compare' ? (
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {[a, b].map((p, i) => (
              <View key={i} style={{ flex: 1 }}>
                <Image source={{ uri: photoUri(p) }} style={{ width: '100%', aspectRatio: 3 / 4 }} />
                <Text style={[ui.text, { padding: 8 }]}>
                  Day {dayN(first, p.takenAt)} <Text style={ui.dim}>{fmtDate(p.takenAt)}</Text>
                </Text>
              </View>
            ))}
          </View>
          <Text style={[ui.dim, { padding: 16 }]}>Tap a photo below to compare it with Day 1.</Text>
          <FlatList
            horizontal
            data={photos}
            keyExtractor={(p) => p.id}
            contentContainerStyle={{ gap: 4, paddingHorizontal: 16 }}
            renderItem={({ item, index }) => (
              <Pressable onPress={() => setCompareIdx(index)}>
                <Image
                  source={{ uri: photoUri(item) }}
                  style={{ width: 56, height: 75, opacity: item.id === b.id ? 1 : 0.5 }}
                />
              </Pressable>
            )}
          />
        </View>
      ) : (
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Image source={{ uri: photoUri(photos[frame % photos.length]) }} style={{ width: W, aspectRatio: 3 / 4 }} />
          <Text style={[ui.text, { padding: 12 }]}>
            Day {dayN(first, photos[frame % photos.length].takenAt)} · {frame % photos.length + 1}/{photos.length}
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}

function Viewer({ photo, day, store, close }: { photo: Photo; day: number; store: Store; close: () => void }) {
  const [note, setNote] = useState(photo.note ?? '');
  const [menu, setMenu] = useState(false);
  // read the live record: the gallery backup may finish while this screen is open
  const assetId = store.state?.photos.find((p) => p.id === photo.id)?.assetId;

  const openGallery = async () => {
    setMenu(false);
    if (!assetId) {
      store.backupPending();
      return Alert.alert('Not in the gallery yet', 'The gallery copy is still being saved. Try again in a moment.');
    }
    try {
      await openInPhotos(assetId);
    } catch (e) {
      Alert.alert("Couldn't open the gallery", String(e));
    }
  };
  const back = () => {
    store.setNote(photo.id, note);
    close();
  };

  // Back from a single photo returns to the grid (registered last, so it runs before App's handler).
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (back(), true));
    return () => sub.remove();
  }, [note]);
  const del = () =>
    Alert.alert('Delete this photo?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { store.deletePhoto(photo); close(); } },
    ]);

  return (
    <SafeAreaView style={ui.screen}>
      <View style={ui.bar}>
        <Pressable onPress={back}>
          <Text style={ui.link}>‹ Back</Text>
        </Pressable>
        <Text style={[ui.label, { color: C.bone }]}>Day {day} · {fmtDate(photo.takenAt)}</Text>
        <Pressable onPress={() => setMenu((m) => !m)} hitSlop={12}>
          <Text style={[ui.link, { fontSize: 22, paddingHorizontal: 8 }]}>⋯</Text>
        </Pressable>
      </View>
      <ZoomableImage uri={photoUri(photo)} />
      <TextInput
        value={note}
        onChangeText={setNote}
        onEndEditing={() => store.setNote(photo.id, note)}
        placeholder="Add a note (e.g. week 3, shedding)"
        placeholderTextColor="#666"
        style={{ color: C.bone, fontSize: 16, padding: 16, borderTopWidth: 1, borderTopColor: C.edge }}
      />
      {menu && (
        <>
          <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} onPress={() => setMenu(false)} />
          <View style={menuStyle}>
            <Pressable onPress={openGallery} style={{ padding: 14 }}>
              <Text style={ui.text}>Open in Google Photos</Text>
            </Pressable>
            <Pressable onPress={() => { setMenu(false); del(); }} style={{ padding: 14, borderTopWidth: 1, borderTopColor: C.edge }}>
              <Text style={[ui.text, { color: C.danger }]}>Delete photo</Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const menuStyle = {
  position: 'absolute' as const,
  top: 96,
  right: 12,
  backgroundColor: C.surface,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: C.edge,
  minWidth: 220,
  elevation: 8,
};
