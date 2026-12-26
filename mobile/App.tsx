import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Alert,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import { supabase } from './src/lib/supabase';
import type { Note } from './src/types';

const DRAWER_WIDTH = Math.min(Dimensions.get('window').width * 0.84, 330);

function formatRelativeDate(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function createUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function App() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string>(() => createUuid());
  const [editorText, setEditorText] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savedVisible, setSavedVisible] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const drawerAnim = useRef(new Animated.Value(DRAWER_WIDTH)).current;
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, ms = 1600) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), ms);
  }, []);

  const flashSaved = useCallback(() => {
    setSavedVisible(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedVisible(false), 1100);
  }, []);

  const fetchNotes = useCallback(async () => {
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setNotes(data as Note[]);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    fetchNotes();

    const channel = supabase
      .channel('mobile-lookout-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notes' },
        (payload) => {
          const incoming = payload.new as Note;
          setNotes((prev) => (prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]));
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notes' },
        (payload) => {
          const updated = payload.new as Note;
          setNotes((prev) =>
            prev.map((n) => (n.id === updated.id ? { ...n, ...updated } : n))
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'notes' },
        (payload) => {
          const removedId = (payload.old as { id?: string })?.id;
          if (removedId) {
            setNotes((prev) => prev.filter((n) => n.id !== removedId));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [fetchNotes]);

  const persistNote = useCallback(
    async (id: string, text: string, showBadge: boolean) => {
      const cleaned = text.trim();
      if (!cleaned) return;

      const nowIso = new Date().toISOString();
      const platform = Platform.OS === 'ios' ? 'ios' : 'android';

      setNotes((prev) => {
        const idx = prev.findIndex((n) => n.id === id);
        if (idx !== -1) {
          const updated = { ...prev[idx], selected_text: cleaned, updated_at: nowIso };
          const copy = [...prev];
          copy.splice(idx, 1);
          return [updated, ...copy];
        }
        return [
          {
            id,
            user_id: null,
            selected_text: cleaned,
            source_title: null,
            source_url: null,
            platform,
            created_at: nowIso,
          },
          ...prev,
        ];
      });

      const { error } = await supabase.from('notes').upsert(
        {
          id,
          selected_text: cleaned,
          platform,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      );

      if (!error && showBadge) {
        flashSaved();
      }
    },
    [flashSaved]
  );

  const handleChangeText = (value: string) => {
    setEditorText(value);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      persistNote(activeNoteId, value, true);
    }, 500);
  };

  const handleAddNewNote = () => {
    if (editorText.trim().length > 0) {
      persistNote(activeNoteId, editorText, false);
    }
    setActiveNoteId(createUuid());
    setEditorText('');
    showToast('New note ready', 1300);
  };

  const openDrawer = () => {
    if (editorText.trim().length > 0) {
      persistNote(activeNoteId, editorText, false);
    }
    fetchNotes();
    setDrawerOpen(true);
    drawerAnim.setValue(DRAWER_WIDTH);
    Animated.timing(drawerAnim, {
      toValue: 0,
      duration: 280,
      useNativeDriver: true,
    }).start();
  };

  const closeDrawer = () => {
    Animated.timing(drawerAnim, {
      toValue: DRAWER_WIDTH,
      duration: 220,
      useNativeDriver: true,
    }).start(() => setDrawerOpen(false));
  };

  const handleOpenNote = (note: Note) => {
    closeDrawer();
    setActiveNoteId(note.id);
    setEditorText(note.selected_text);
  };

  const handleDeleteNote = (id: string) => {
    Alert.alert('Delete note?', 'This note will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const prev = notes;
          setNotes((curr) => curr.filter((n) => n.id !== id));
          if (activeNoteId === id) {
            setActiveNoteId(createUuid());
            setEditorText('');
          }
          const { error } = await supabase.from('notes').delete().eq('id', id);
          if (error) {
            setNotes(prev);
            Alert.alert('Delete failed', error.message);
          }
        },
      },
    ]);
  };

  const topInset =
    Platform.OS === 'android'
      ? (RNStatusBar.currentHeight ?? 24)
      : Math.max(Constants.statusBarHeight, 44);

  return (
    <View style={[styles.container, { paddingTop: topInset }]}>
      <StatusBar style="dark" />

      {/* Persistent Curio Header */}
      <View style={styles.header}>
        <View style={styles.brandLockup}>
          <Image
            source={require('./assets/brand-icon.png')}
            style={styles.brandIcon}
            resizeMode="contain"
          />
          <Text style={styles.brandName}>Curio</Text>
        </View>

        <TouchableOpacity style={styles.lookoutTrigger} onPress={openDrawer} activeOpacity={0.75}>
          <Image
            source={require('./assets/lookout-icon.png')}
            style={styles.lookoutIcon}
            resizeMode="contain"
          />
          <View style={styles.lookoutPill}>
            <Text style={styles.lookoutPillText}>Look out</Text>
          </View>
        </TouchableOpacity>
      </View>

      <View style={styles.headerDivider} />

      {/* Notes Top Bar */}
      <View style={styles.notesTopbar}>
        <TouchableOpacity onPress={handleAddNewNote} activeOpacity={0.65}>
          <Text style={styles.addNoteBtn}>Add a new note</Text>
        </TouchableOpacity>
      </View>

      {/* Main Editor Sheet */}
      <View style={styles.noteSheet}>
        <TextInput
          style={styles.noteEditor}
          multiline
          textAlignVertical="top"
          placeholder=""
          value={editorText}
          onChangeText={handleChangeText}
          autoCorrect
          spellCheck
        />
      </View>

      {savedVisible && (
        <View style={styles.saveIndicator}>
          <Text style={styles.saveIndicatorText}>Saved</Text>
        </View>
      )}

      {toastMsg && (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toastMsg}</Text>
        </View>
      )}

      {/* Look out Drawer */}
      <Modal
        visible={drawerOpen}
        transparent
        animationType="none"
        onRequestClose={closeDrawer}
      >
        <View style={styles.drawerOverlay}>
          <Pressable style={styles.drawerBackdrop} onPress={closeDrawer} />

          <Animated.View
            style={[
              styles.drawer,
              {
                paddingTop: topInset,
                transform: [{ translateX: drawerAnim }],
              },
            ]}
          >
            <View style={styles.drawerHeader}>
              <View style={styles.drawerTitleGroup}>
                <Image
                  source={require('./assets/lookout-icon.png')}
                  style={styles.drawerIcon}
                  resizeMode="contain"
                />
                <Text style={styles.drawerTitle}>Look out</Text>
              </View>

              <TouchableOpacity style={styles.drawerCloseBtn} onPress={closeDrawer}>
                <Text style={styles.drawerCloseText}>Close</Text>
              </TouchableOpacity>
            </View>

            <FlatList
              data={notes}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.drawerList}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  tintColor="#1b2233"
                  onRefresh={() => {
                    setRefreshing(true);
                    fetchNotes();
                  }}
                />
              }
              ListEmptyComponent={
                <Text style={styles.drawerEmpty}>
                  {'No saved notes yet.\nWrite something and it will show up here to recap quickly.'}
                </Text>
              }
              renderItem={({ item }) => {
                const isCurrent = item.id === activeNoteId;
                return (
                  <TouchableOpacity
                    style={[styles.noteCard, isCurrent && styles.noteCardCurrent]}
                    activeOpacity={0.8}
                    onPress={() => handleOpenNote(item)}
                  >
                    <View style={styles.noteCardTop}>
                      <Text style={styles.noteCardDate}>
                        {formatRelativeDate(item.created_at)}
                      </Text>
                      <TouchableOpacity
                        onPress={() => handleDeleteNote(item.id)}
                        hitSlop={8}
                      >
                        <Text style={styles.noteDeleteBtn}>Delete</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.noteCardPreview} numberOfLines={2}>
                      {item.selected_text.trim()}
                    </Text>
                  </TouchableOpacity>
                );
              }}
            />
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fafaf7',
  },
  header: {
    height: 70,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: 8,
  },
  brandName: {
    fontSize: 30,
    fontWeight: '700',
    color: '#1b2233',
    letterSpacing: -0.3,
  },
  lookoutTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  lookoutIcon: {
    width: 21,
    height: 21,
  },
  lookoutPill: {
    height: 26,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1.4,
    borderColor: '#111111',
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lookoutPillText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#111111',
  },
  headerDivider: {
    height: 1,
    marginHorizontal: 22,
    backgroundColor: '#5d5d5c',
  },
  notesTopbar: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 10,
  },
  addNoteBtn: {
    fontSize: 22,
    fontWeight: '600',
    color: '#1b2233',
    letterSpacing: -0.2,
  },
  noteSheet: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 6,
  },
  noteEditor: {
    flex: 1,
    fontSize: 17,
    lineHeight: 28,
    color: '#1b2233',
    paddingBottom: 36,
  },
  saveIndicator: {
    position: 'absolute',
    right: 22,
    bottom: 22,
    backgroundColor: 'rgba(250, 250, 247, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(27, 34, 51, 0.14)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  saveIndicatorText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#6e7582',
  },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 24,
    backgroundColor: '#1b2233',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  toastText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '500',
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  drawerBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(27, 34, 51, 0.24)',
  },
  drawer: {
    width: DRAWER_WIDTH,
    height: '100%',
    backgroundColor: '#fafaf7',
    borderLeftWidth: 1.5,
    borderLeftColor: '#111111',
  },
  drawerHeader: {
    height: 70,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#5d5d5c',
  },
  drawerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drawerIcon: {
    width: 20,
    height: 20,
  },
  drawerTitle: {
    fontSize: 25,
    fontWeight: '700',
    color: '#1b2233',
  },
  drawerCloseBtn: {
    height: 28,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1.4,
    borderColor: '#111111',
    backgroundColor: '#ffffff',
    justifyContent: 'center',
  },
  drawerCloseText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#111111',
  },
  drawerList: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 10,
  },
  drawerEmpty: {
    textAlign: 'center',
    marginTop: 48,
    color: '#6e7582',
    fontSize: 14,
    lineHeight: 21,
  },
  noteCard: {
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#111111',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  noteCardCurrent: {
    borderColor: '#111111',
    shadowColor: '#98d6fc',
    shadowOpacity: 0.9,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    elevation: 2,
  },
  noteCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  noteCardDate: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6e7582',
  },
  noteDeleteBtn: {
    fontSize: 11,
    fontWeight: '500',
    color: '#b91c1c',
  },
  noteCardPreview: {
    fontSize: 13.5,
    lineHeight: 19,
    color: '#1b2233',
  },
});
