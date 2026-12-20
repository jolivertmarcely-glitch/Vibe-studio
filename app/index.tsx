import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, FlatList, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { loadProjects, saveProject } from '../src/lib/projects';
import { useTheme } from '../src/lib/theme';
import { Project } from '../src/types/project';

const makeProject = (): Project => ({
  id: Date.now().toString(),
  name: 'Nouveau montage',
  updatedAt: Date.now(),
  clips: [],
  width: 1920,
  height: 1080,
  fps: 30,
});

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState('');
  const router = useRouter();
  const { colors, mode, toggle } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const refresh = useCallback(async () => setProjects(await loadProjects()), []);
  useEffect(() => { refresh(); }, [refresh]);

  const create = async () => {
    const project = { ...makeProject(), name: name.trim() || 'Mon premier montage' };
    await saveProject(project);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push({ pathname: '/editor', params: { id: project.id } });
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>V <Text style={styles.accent}>BLURRR STUDIO</Text></Text>
          <Text style={styles.sub}>MOBILE VIDEO WORKSPACE</Text>
        </View>
        <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel="Changer de thème" style={styles.themeButton}>
          <Text style={styles.themeIcon}>{mode === 'dark' ? '☀' : '☾'}</Text>
        </Pressable>
      </View>

      <View style={styles.hero}>
        <Text style={styles.kicker}>CREATE WITHOUT LIMITS</Text>
        <Text style={styles.title}>Donne vie à tes idées.</Text>
        <Text style={styles.desc}>Un espace de montage mobile multicouche, pensé pour les créateurs.</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Nom du projet" placeholderTextColor={colors.muted} style={styles.input} />
        <Pressable style={styles.primary} onPress={create}>
          <Text style={styles.primaryText}>＋  CRÉER UN PROJET</Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>PROJETS RÉCENTS</Text>
        <Text style={styles.sub}>{projects.length} projet(s) enregistré(s) sur cet appareil</Text>
      </View>
      <FlatList
        data={projects}
        keyExtractor={project => project.id}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyMark}>◆</Text>
            <Text style={styles.emptyTitle}>Ton prochain montage commence ici</Text>
            <Text style={styles.sub}>Crée un projet pour ouvrir l'éditeur.</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.project} onPress={() => router.push({ pathname: '/editor', params: { id: item.id } })}>
            <View style={styles.thumb}><Text style={styles.play}>▶</Text></View>
            <View style={styles.projectMeta}>
              <Text style={styles.projectName}>{item.name}</Text>
              <Text style={styles.sub}>{item.clips.length} média(s) · {new Date(item.updatedAt).toLocaleDateString()}</Text>
            </View>
            <Text style={styles.accent}>›</Text>
          </Pressable>
        )}
      />
      <Text style={styles.footer}>BLURRR STUDIO · BUILD 0.1.0</Text>
    </View>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background, padding: 20, paddingTop: 58 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28 },
    brand: { color: colors.text, fontSize: 22, fontWeight: '900', letterSpacing: 2 },
    accent: { color: colors.accent, fontWeight: '800' },
    sub: { color: colors.muted, fontSize: 11, marginTop: 5 },
    themeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.panel },
    themeIcon: { color: colors.accent, fontSize: 20 },
    hero: { backgroundColor: colors.panel, borderColor: colors.border, borderWidth: 1, borderRadius: 20, padding: 20, marginBottom: 26 },
    kicker: { color: colors.accentStrong, fontSize: 10, fontWeight: '800', letterSpacing: 2 },
    title: { color: colors.text, fontSize: 27, fontWeight: '900', marginTop: 9 },
    desc: { color: colors.muted, fontSize: 13, lineHeight: 20, marginTop: 8 },
    input: { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, borderRadius: 10, padding: 13, color: colors.text, marginTop: 18 },
    primary: { backgroundColor: colors.accentStrong, padding: 15, borderRadius: 11, alignItems: 'center', marginTop: 10 },
    primaryText: { color: colors.accentText, fontWeight: '900', letterSpacing: 1 },
    section: { marginBottom: 12 },
    sectionTitle: { color: colors.text, fontWeight: '800', letterSpacing: 1.5, fontSize: 12 },
    empty: { alignItems: 'center', padding: 30, marginTop: 20, backgroundColor: colors.panel, borderRadius: 16 },
    emptyMark: { color: colors.accent, fontSize: 24 },
    emptyTitle: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 3 },
    project: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 12, backgroundColor: colors.panel, borderRadius: 13, marginBottom: 9 },
    thumb: { width: 52, height: 52, backgroundColor: colors.panelAlt, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    play: { color: colors.accent, fontSize: 22 },
    projectMeta: { flex: 1 },
    projectName: { color: colors.text, fontWeight: '700' },
    footer: { textAlign: 'center', color: colors.muted, fontSize: 9, letterSpacing: 2, padding: 12 },
  });
}
