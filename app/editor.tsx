import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Dimensions, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { VideoView, useVideoPlayer } from 'expo-video';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { loadProjects, saveProject } from '../src/lib/projects';
import { useTheme } from '../src/lib/theme';
import { Clip, Keyframe, Project, TransformValues } from '../src/types/project';
import {
  clamp, makeKeyframe, rippleDeleteClip, sourceTimeAtTimelineTime, splitClipAtTimelineTime,
  speedAtTimelineTime, timelineDuration, timelineDurationForClip, timelineTimeAtSourceTime,
  upsertKeyframe, valueAt,
} from '../src/lib/timeline';
import { exportNativeTimeline, exportSingleClip, getNativeMediaInfo, saveNativeVideoToGallery } from '../src/engine/native-renderer';
import { createRenderPlan } from '../src/engine/render-plan';
import { analyzeAndroidCompositionSupport, analyzeIosCompositionSupport } from '../src/engine/composition-compatibility';
import { ThemeColors } from '../src/lib/theme';
import { CurveEditor } from '../src/components/CurveEditor';

const W = Dimensions.get('window').width;
const uid = () => Math.random().toString(36).slice(2, 10);
const fmt = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
const TRACKS = ['video', 'overlay', 'audio'] as const;
type TransformKey = keyof TransformValues;

export default function Editor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, mode, toggle } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const [project, setProject] = useState<Project | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState('Transform');
  const [playing, setPlaying] = useState(false);
  const [caption, setCaption] = useState('');
  const [playhead, setPlayhead] = useState(0);
  const [notice, setNotice] = useState('Prêt à monter.');
  const [zoom, setZoom] = useState(12);
  const timelineRef = useRef<ScrollView>(null);

  useEffect(() => {
    loadProjects().then(projects => {
      const current = projects.find(item => item.id === id);
      if (current) {
        setProject(current);
        setSelected(current.clips[0]?.id ?? null);
      }
    }).catch(() => setNotice('Impossible de charger ce projet.'));
  }, [id]);

  const active = project?.clips.find(clip => clip.id === selected) ?? null;
  const activeMedia = active?.kind === 'video' || active?.kind === 'audio' ? active : null;
  const activeVideo = activeMedia?.kind === 'video' ? activeMedia : null;
  const videoUri = activeMedia?.uri ?? null;
  const player = useVideoPlayer(videoUri, instance => {
    instance.loop = false;
    instance.timeUpdateEventInterval = 0.1;
  });
  const duration = project ? timelineDuration(project.clips) : 0;
  const activeLocalTime = active ? clamp(playhead - active.start, 0, timelineDurationForClip(active)) : 0;
  const sourceTime = active ? sourceTimeAtTimelineTime(active, activeLocalTime) : 0;
  const animated = active ? valueAt(active, sourceTime) : { scale: 100, rotation: 0, opacity: 100, x: 0, y: 0 };
  const previewVideo = activeVideo;
  const previewImage = active?.kind === 'image' && !active.text ? active : null;

  useEffect(() => {
    if (!activeMedia?.uri) {
      player.pause();
      setPlaying(false);
      return;
    }
    player.pause();
    setPlaying(false);
    player.replace(activeMedia.uri);
  }, [activeMedia?.uri, player]);

  useEffect(() => {
    if (!activeMedia) {
      player.pause();
      return;
    }
    player.currentTime = activeMedia.trimStart;
  }, [activeMedia?.id, activeMedia?.trimStart, player]);

  useEffect(() => {
    if (activeMedia) player.playbackRate = clamp(speedAtTimelineTime(activeMedia, activeLocalTime), 0.25, 3);
  }, [activeMedia, activeLocalTime, player]);

  useEffect(() => {
    const subscription = player.addListener('timeUpdate', ({ currentTime }) => {
      if (!activeMedia || !playing) return;
      const localSourceTime = currentTime - activeMedia.trimStart;
      const next = activeMedia.start + timelineTimeAtSourceTime(activeMedia, localSourceTime);
      const end = activeMedia.start + timelineDurationForClip(activeMedia);
      setPlayhead(clamp(next, activeMedia.start, end));
      if (next >= end) {
        player.pause();
        setPlaying(false);
      }
    });
    return () => subscription.remove();
  }, [activeMedia?.id, activeMedia?.start, activeMedia?.trimStart, activeMedia?.duration, playing, player]);

  useEffect(() => {
    if (!project) return;
    const timer = setTimeout(() => {
      saveProject({ ...project, updatedAt: Date.now() }).catch(() => setNotice('Sauvegarde automatique impossible.'));
    }, 650);
    return () => clearTimeout(timer);
  }, [project]);

  useEffect(() => {
    if (playing) timelineRef.current?.scrollTo({ x: playhead * zoom, animated: false });
  }, [playhead, playing, zoom]);

  const update = (patch: Partial<Clip>) => {
    if (!project || !active) return;
    setProject({
      ...project,
      updatedAt: Date.now(),
      clips: project.clips.map(clip => clip.id === active.id ? { ...clip, ...patch } : clip),
    });
  };

  const persist = async () => {
    if (!project) return;
    await saveProject({ ...project, updatedAt: Date.now() });
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setNotice('Projet sauvegardé sur cet appareil.');
  };

  const seek = (time: number) => {
    const next = clamp(time, 0, duration);
    setPlayhead(next);
    timelineRef.current?.scrollTo({ x: next * zoom, animated: false });
    if (activeMedia) player.currentTime = activeMedia.trimStart + sourceTimeAtTimelineTime(
      activeMedia, clamp(next - activeMedia.start, 0, timelineDurationForClip(activeMedia)),
    );
  };

  const togglePlayback = () => {
    if (!activeMedia) {
      setNotice('Sélectionne un clip audio ou vidéo pour le lire.');
      return;
    }
    if (playing) player.pause();
    else {
      if (playhead < activeMedia.start || playhead >= activeMedia.start + timelineDurationForClip(activeMedia)) seek(activeMedia.start);
      player.play();
    }
    setPlaying(!playing);
  };

  const addMedia = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission requise', 'Autorise l’accès à tes photos et vidéos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos', 'images'], allowsMultipleSelection: true, quality: 1,
    });
    if (result.canceled || !project) return;
    const start = timelineDuration(project.clips);
    const incoming: Clip[] = result.assets.map((asset, index) => {
      const assetDuration = asset.duration ? Math.max(0.1, asset.duration / 1000) : 5;
      const kind = asset.type === 'video' ? 'video' : 'image';
      return {
        id: uid(), name: asset.fileName || `Media ${project.clips.length + index + 1}`,
        uri: asset.uri, kind, duration: assetDuration, start: start + index * assetDuration,
        trimStart: 0, trimEnd: assetDuration, track: kind === 'video' ? 'video' : 'overlay',
        scale: 100, rotation: 0, opacity: 100, effects: [],
      };
    });
    setProject({ ...project, clips: [...project.clips, ...incoming], updatedAt: Date.now() });
    setSelected(incoming[0]?.id ?? null);
    seek(start);
    setNotice(`${incoming.length} média(s) ajouté(s).`);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const addAudio = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
    if (result.canceled || !project) return;
    const asset = result.assets[0];
    setNotice('Lecture de la durée réelle du fichier audio…');
    try {
      const info = await getNativeMediaInfo(asset.uri);
      const audio: Clip = {
        id: uid(), name: asset.name, uri: asset.uri, kind: 'audio', duration: info.duration,
        start: 0, trimStart: 0, trimEnd: info.duration, track: 'audio',
        scale: 100, rotation: 0, opacity: 100, effects: [],
      };
      setProject({ ...project, clips: [...project.clips, audio], updatedAt: Date.now() });
      setSelected(audio.id);
      setNotice(`Piste audio ajoutée · ${fmt(info.duration)}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Impossible de lire ce fichier audio.');
    }
  };

  const setTransform = (key: TransformKey, value: number) => {
    if (!active) return;
    update({ [key === 'x' ? 'x' : key === 'y' ? 'y' : key]: value } as Partial<Clip>);
  };

  const toggleKeyframe = (key: TransformKey) => {
    if (!active) return;
    const at = sourceTime;
    const existing = (active.keyframes ?? []).find(frame => Math.abs(frame.time - at) < 0.03 && frame.values[key] !== undefined);
    if (existing) {
      const values = { ...existing.values };
      delete values[key];
      update({ keyframes: values.scale === undefined && values.x === undefined && values.y === undefined
        && values.rotation === undefined && values.opacity === undefined
        ? (active.keyframes ?? []).filter(frame => frame.id !== existing.id)
        : (active.keyframes ?? []).map(frame => frame.id === existing.id ? { ...frame, values } : frame) });
      return;
    }
    const sameTimeFrame = (active.keyframes ?? []).find(frame => Math.abs(frame.time - at) < 0.03);
    if (sameTimeFrame) {
      update({
        keyframes: (active.keyframes ?? []).map(frame => frame.id === sameTimeFrame.id
          ? { ...frame, values: { ...frame.values, [key]: animated[key] } }
          : frame),
      });
      setNotice(`Image clé ${key} ajoutée à ${fmt(playhead)}.`);
      return;
    }
    const frame: Keyframe = {
      ...makeKeyframe(active, at),
      values: { [key]: animated[key] },
    };
    update({ keyframes: upsertKeyframe(active, frame) });
    setNotice(`Image clé ${key} ajoutée à ${fmt(playhead)}.`);
  };

  const split = () => {
    if (!project || !active) return;
    const result = splitClipAtTimelineTime(active, playhead, project.fps || 30);
    if (!result) {
      setNotice('Place la tête de lecture à au moins une image du début et de la fin du clip.');
      return;
    }
    const left = { ...result.left, id: uid(), name: `${active.name} A` };
    const right = { ...result.right, id: uid(), name: `${active.name} B` };
    const clips = [...project.clips];
    clips.splice(clips.findIndex(clip => clip.id === active.id), 1, left, right);
    setProject({ ...project, clips, updatedAt: Date.now() });
    setSelected(right.id);
    setNotice(`Clip divisé à ${fmt(playhead)}.`);
  };

  const duplicate = () => {
    if (!project || !active) return;
    const copy = { ...active, id: uid(), name: `${active.name} copie`, start: active.start + timelineDurationForClip(active) };
    setProject({ ...project, clips: [...project.clips, copy], updatedAt: Date.now() });
    setSelected(copy.id);
  };

  const remove = () => {
    if (!project || !active) return;
    const clips = rippleDeleteClip(project.clips, active.id);
    setProject({ ...project, clips, updatedAt: Date.now() });
    setSelected(clips[0]?.id ?? null);
    setNotice('Clip supprimé et espace refermé sur sa piste.');
  };

  const exportActiveClip = async () => {
    if (!active || active.kind !== 'video') return;
    setNotice('Export MP4 natif du clip en cours…');
    try {
      const result = await exportSingleClip(active.uri, active.trimStart, active.trimEnd);
      const savedUri = Platform.OS === 'android' ? await saveNativeVideoToGallery(result.uri) : result.uri;
      setNotice(Platform.OS === 'android' ? 'Clip MP4 enregistré dans la galerie.' : 'Clip MP4 exporté.');
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(savedUri, { mimeType: 'video/mp4', dialogTitle: 'Partager le clip MP4' });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Export MP4 impossible.');
    }
  };

  const exportTimelineMp4 = async () => {
    if (!project) return;
    const compatibility = Platform.OS === 'android'
      ? analyzeAndroidCompositionSupport(project)
      : analyzeIosCompositionSupport(project);
    if (!compatibility.supported) {
      setNotice(compatibility.errors.slice(0, 2).join(' '));
      return;
    }
    const fps = ([24, 25, 30, 50, 60] as number[]).includes(project.fps) ? project.fps as 24 | 25 | 30 | 50 | 60 : 30;
    const built = createRenderPlan({ project, format: 'mp4', quality: '1080p', fps, includeAudio: true });
    if (!built.plan) {
      setNotice(built.errors[0] || 'Plan de rendu invalide.');
      return;
    }
    setNotice('Composition multipiste en cours…');
    try {
      const result = await exportNativeTimeline(built.plan as unknown as Record<string, unknown>);
      const savedUri = Platform.OS === 'android' ? await saveNativeVideoToGallery(result.uri) : result.uri;
      setNotice(Platform.OS === 'android' ? 'Montage MP4 enregistré dans la galerie.' : 'Montage MP4 exporté.');
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(savedUri, { mimeType: 'video/mp4', dialogTitle: 'Partager le montage BLURRR' });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Export multipiste impossible.');
    }
  };

  const exportProject = async () => {
    if (!project) return;
    await persist();
    const path = `${FileSystem.documentDirectory}blurrr-${project.id}.json`;
    await FileSystem.writeAsStringAsync(path, JSON.stringify(project, null, 2));
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(path, { mimeType: 'application/json', dialogTitle: 'Exporter le projet BLURRR' });
  };

  const addText = () => {
    if (!project) return;
    const text = caption.trim() || 'Nouveau titre';
    const clip: Clip = {
      id: uid(), name: text, uri: '', kind: 'image', duration: 4, start: playhead, trimStart: 0, trimEnd: 4,
      track: 'overlay', scale: 100, rotation: 0, opacity: 100, effects: ['Text'],
      text, textColor: colors.text, textSize: 28,
    };
    setProject({ ...project, clips: [...project.clips, clip], updatedAt: Date.now() });
    setSelected(clip.id);
    setCaption('');
    setNotice('Calque texte ajouté à la tête de lecture.');
  };

  if (!project) return <View style={s.root}><Text style={s.text}>Chargement du projet…</Text></View>;
  const pxPerSecond = zoom;
  const timelineWidth = Math.max(W, (duration + 3) * pxPerSecond);
  const contentWidth = timelineWidth + W;
  const previewTransform = {
    transform: [
      { translateX: animated.x }, { translateY: animated.y },
      { scale: animated.scale / 100 }, { rotate: `${animated.rotation}deg` },
    ],
    opacity: animated.opacity / 100,
  };
  const toggleEffect = (name: string) => {
    if (!active) return;
    const effects = active.effects.includes(name) ? active.effects.filter(effect => effect !== name) : [...active.effects, name];
    update({ effects });
  };

  return (
    <View style={s.root}>
      <View style={s.top}>
        <Pressable onPress={() => router.back()}><Text style={s.accent}>‹ PROJETS</Text></Pressable>
        <View style={s.projectHeading}>
          <Text style={s.brand}>V BLURRR STUDIO</Text>
          <Text numberOfLines={1} style={s.muted}>{project.name}</Text>
        </View>
        <Pressable onPress={toggle} style={s.themeButton}><Text style={s.accent}>{mode === 'dark' ? '☀' : '☾'}</Text></Pressable>
        <Pressable onPress={persist} style={s.save}><Text style={s.text}>SAVE</Text></Pressable>
      </View>

      <View style={s.preview}>
        {previewImage
          ? <Image source={{ uri: previewImage.uri }} style={[s.video, previewTransform]} resizeMode="contain" />
          : previewVideo
            ? <VideoView player={player} style={[s.video, previewTransform]} contentFit="contain" nativeControls={false} />
            : <View style={s.previewInner}><Text style={s.logo}>BLURRR</Text><Text style={s.muted}>IMPORT MEDIA TO START</Text></View>}
        {active?.text ? (
          <View pointerEvents="none" style={s.titlePreview}>
            <Text style={[s.titlePreviewText, { color: active.textColor || colors.text, fontSize: active.textSize || 28, opacity: animated.opacity / 100 }]}>
              {active.text}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={s.playrow}>
        <Pressable style={s.round} onPress={togglePlayback}><Text style={s.playIcon}>{playing ? 'Ⅱ' : '▶'}</Text></Pressable>
        <Text style={s.muted}>{fmt(playhead)} / {fmt(duration)}</Text>
        <View style={s.spacer} />
        <Pressable style={s.smallBtn} onPress={addMedia}><Text style={s.text}>＋ MEDIA</Text></Pressable>
        <Pressable style={s.smallBtn} onPress={addAudio}><Text style={s.text}>＋ AUDIO</Text></Pressable>
      </View>

      <View style={s.panel}>
        <View style={s.panelHead}>
          <Text style={s.textBold}>TIMELINE</Text>
          <View style={s.zoomControls}>
            <Pressable onPress={() => setZoom(value => Math.max(5, value - 2))}><Text style={s.accent}>−</Text></Pressable>
            <Text style={s.muted}>{zoom}px/s</Text>
            <Pressable onPress={() => setZoom(value => Math.min(42, value + 2))}><Text style={s.accent}>＋</Text></Pressable>
          </View>
        </View>
        <View style={s.timelineViewport}>
          <ScrollView
            ref={timelineRef}
            horizontal
            showsHorizontalScrollIndicator
            onScroll={event => {
              const time = event.nativeEvent.contentOffset.x / pxPerSecond;
              setPlayhead(clamp(time, 0, duration));
            }}
            scrollEventThrottle={50}
          >
            <View style={{ width: contentWidth }}>
              <View style={[s.ruler, { width: contentWidth }]}>
                {Array.from({ length: Math.ceil(duration / 5) + 2 }, (_, index) => index * 5).map(time => (
                  <Text key={time} style={[s.tick, { left: W / 2 + time * pxPerSecond - 13 }]}>{fmt(time)}</Text>
                ))}
              </View>
              {TRACKS.map(track => {
                const clips = project.clips.filter(clip => clip.track === track);
                return (
                  <View key={track} style={[s.trackRow, { width: contentWidth }]}>
                    <Text style={[s.trackLabel, { left: 8 }]}>{track === 'overlay' ? 'OVERLAY' : track.toUpperCase()}</Text>
                    {clips.map(clip => {
                      const trackColor = track === 'video' ? colors.trackVideo : track === 'audio' ? colors.trackAudio : colors.trackOverlay;
                      return (
                        <Pressable
                          key={clip.id}
                          onPress={() => { setSelected(clip.id); seek(clip.start); }}
                          style={[
                            s.clip,
                            {
                              left: W / 2 + clip.start * pxPerSecond,
                              width: Math.max(32, timelineDurationForClip(clip) * pxPerSecond),
                              backgroundColor: clip.id === selected ? colors.accentStrong : trackColor,
                              borderColor: clip.id === selected ? colors.accent : colors.border,
                            },
                          ]}
                        >
                          <Text numberOfLines={1} style={[s.clipText, { color: clip.id === selected ? colors.accentText : colors.text }]}>
                            {clip.kind === 'audio' ? '♪ ' : ''}{clip.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                );
              })}
            </View>
          </ScrollView>
          <View pointerEvents="none" style={s.playheadLine} />
        </View>
        <View style={s.actions}>
          {[
            ['SPLIT', split], ['DUPLICATE', duplicate], ['DELETE', remove],
          ].map(([label, action]) => (
            <Pressable key={label as string} style={s.action} onPress={action as () => void}>
              <Text style={s.actionText}>{label as string}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={s.panel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabs}>
          {['Transform', 'Animation', 'VFX', 'Color', 'Velocity', 'Audio', 'Text'].map(item => (
            <Pressable key={item} onPress={() => setTab(item)} style={[s.tab, tab === item && s.tabActive]}>
              <Text style={[s.tabText, tab === item && s.accent]}>{item}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView style={s.controlsScroll} nestedScrollEnabled>
          {tab === 'Transform' && (
            <View style={s.controls}>
              {([
                ['Scale', 'scale', animated.scale, 10, 300, '%'],
                ['Position X', 'x', animated.x, -500, 500, ''],
                ['Position Y', 'y', animated.y, -500, 500, ''],
                ['Rotation', 'rotation', animated.rotation, -180, 180, '°'],
                ['Opacity', 'opacity', animated.opacity, 0, 100, '%'],
              ] as const).map(([label, key, value, min, max, suffix]) => (
                <View key={key} style={s.control}>
                  <View style={s.controlHeader}>
                    <Text style={s.muted}>{label} · {Math.round(value)}{suffix}</Text>
                    <Pressable onPress={() => toggleKeyframe(key)}><Text style={s.accent}>◆</Text></Pressable>
                  </View>
                  <View style={s.sliderRow}>
                    <Pressable onPress={() => setTransform(key, clamp(value - (key === 'rotation' || key === 'x' || key === 'y' ? 5 : 2), min, max))}><Text style={s.accent}>−</Text></Pressable>
                    <View style={s.fakeSlider}><View style={[s.fakeFill, { width: `${clamp((value - min) / (max - min) * 100, 0, 100)}%` }]} /></View>
                    <Pressable onPress={() => setTransform(key, clamp(value + (key === 'rotation' || key === 'x' || key === 'y' ? 5 : 2), min, max))}><Text style={s.accent}>＋</Text></Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}
          {tab === 'Animation' && (
            <View style={s.controls}>
              <Text style={s.muted}>{active?.keyframes?.length ?? 0} keyframe(s) · losange par propriété pour poser/retirer une image clé.</Text>
              {(active?.keyframes ?? []).map(frame => (
                <Text key={frame.id} style={s.keyline}>◆ {fmt(frame.time)} · {frame.easing ?? 'linear'}</Text>
              ))}
              {active?.keyframes?.length ? (
                <CurveEditor
                  points={active.keyframes[active.keyframes.length - 1].bezier ?? [0.25, 0.1, 0.25, 1]}
                  colors={colors}
                  onChange={bezier => {
                    const frame = active.keyframes![active.keyframes!.length - 1];
                    update({ keyframes: active.keyframes!.map(item => item.id === frame.id ? { ...item, easing: 'bezier', bezier } : item) });
                  }}
                />
              ) : null}
              {(['linear', 'easeIn', 'easeOut', 'easeInOut', 'elastic', 'bounce'] as const).map(easing => (
                <Pressable
                  key={easing}
                  style={[s.fx, active?.keyframes?.some(frame => frame.easing === easing) && s.fxOn]}
                  onPress={() => {
                    if (!active?.keyframes?.length) return;
                    const last = active.keyframes[active.keyframes.length - 1];
                    update({ keyframes: active.keyframes.map(frame => frame.id === last.id ? { ...frame, easing } : frame) });
                  }}
                ><Text style={s.text}>{easing}</Text></Pressable>
              ))}
            </View>
          )}
          {tab === 'VFX' && (
            <View style={s.fxgrid}>
              {['Glow', 'Shake', 'Motion Blur', 'Flash', 'RGB Split', 'Zoom Blur', 'Vignette'].map(effect => (
                <Pressable key={effect} style={[s.fx, active?.effects.includes(effect) && s.fxOn]} onPress={() => toggleEffect(effect)}>
                  <Text style={s.text}>{effect}</Text>
                </Pressable>
              ))}
              <Text style={s.muted}>Ces effets sont mémorisés dans le projet, mais ne sont pas encore appliqués au rendu vidéo ou à l’export natif.</Text>
            </View>
          )}
          {tab === 'Color' && (
            <View style={s.controls}>
              {(['brightness', 'contrast', 'saturation', 'temperature', 'vignette'] as const).map(key => {
                const value = active?.color?.[key] ?? 0;
                return (
                  <View key={key} style={s.control}>
                    <Text style={s.muted}>{key} · {Math.round(value)}</Text>
                    <View style={s.sliderRow}>
                      <Pressable onPress={() => update({ color: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, ...active?.color, [key]: clamp(value - 5, -100, 100) } })}><Text style={s.accent}>−</Text></Pressable>
                      <View style={s.fakeSlider}><View style={[s.fakeFill, { width: `${(value + 100) / 2}%` }]} /></View>
                      <Pressable onPress={() => update({ color: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, ...active?.color, [key]: clamp(value + 5, -100, 100) } })}><Text style={s.accent}>＋</Text></Pressable>
                    </View>
                  </View>
                );
              })}
              <Text style={s.muted}>Les réglages sont conservés dans le projet. Le rendu colorimétrique natif n’est pas encore disponible.</Text>
            </View>
          )}
          {tab === 'Velocity' && (
            <View style={s.controls}>
              <Text style={s.muted}>Vitesse · {active?.speed ?? 1}×</Text>
              <View style={s.fxgrid}>
                {[0.5, 1, 1.5, 2, 3].map(speed => (
                  <Pressable key={speed} style={[s.fx, (active?.speed ?? 1) === speed && s.fxOn]} onPress={() => update({ speed })}>
                    <Text style={s.text}>{speed}×</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                style={s.fx}
                onPress={() => {
                  if (!active) return;
                  const end = timelineDurationForClip(active);
                  update({ speedCurve: [{ time: 0, speed: 0.5, easing: 'easeInOut' }, { time: end, speed: 2, easing: 'easeInOut' }] });
                }}
              ><Text style={s.text}>Velocity Ramp · 0.5× → 2×</Text></Pressable>
              <Pressable
                style={s.fx}
                onPress={() => {
                  if (!active) return;
                  const point = { time: activeLocalTime, speed: active.speed ?? 1, easing: 'easeInOut' as const };
                  const speedCurve = [...(active.speedCurve ?? []).filter(item => Math.abs(item.time - point.time) > 0.03), point].sort((a, b) => a.time - b.time);
                  update({ speedCurve });
                }}
              ><Text style={s.text}>◆ Ajouter un point de vitesse à la tête de lecture</Text></Pressable>
              {active?.speedCurve?.length ? (
                <>
                  <CurveEditor
                    points={active.speedCurve[active.speedCurve.length - 1].bezier ?? [0.25, 0.1, 0.25, 1]}
                    colors={colors}
                    onChange={bezier => {
                      const curve = active.speedCurve ?? [];
                      const lastIndex = curve.length - 1;
                      update({ speedCurve: curve.map((point, index) => index === lastIndex ? { ...point, easing: 'bezier', bezier } : point) });
                    }}
                  />
                  <View style={s.fxgrid}>
                    {(['linear', 'easeIn', 'easeOut', 'easeInOut', 'elastic', 'bounce'] as const).map(easing => (
                      <Pressable
                        key={easing}
                        style={s.fx}
                        onPress={() => {
                          const curve = active.speedCurve ?? [];
                          const lastIndex = curve.length - 1;
                          update({ speedCurve: curve.map((point, index) => index === lastIndex ? { ...point, easing } : point) });
                        }}
                      ><Text style={s.text}>{easing}</Text></Pressable>
                    ))}
                  </View>
                </>
              ) : null}
              {(active?.speedCurve ?? []).map(point => <Text key={`${point.time}-${point.speed}`} style={s.keyline}>{fmt(point.time)} · {point.speed}×</Text>)}
            </View>
          )}
          {tab === 'Audio' && (
            <View style={s.controls}>
              {active?.kind === 'audio' || active?.kind === 'video' ? (
                <>
                  <Text style={s.muted}>Volume · {active.volume ?? 100}%</Text>
                  <View style={s.fxgrid}>{[0, 25, 50, 75, 100, 150, 200].map(volume => (
                    <Pressable key={volume} style={[s.fx, (active.volume ?? 100) === volume && s.fxOn]} onPress={() => update({ volume })}><Text style={s.text}>{volume}%</Text></Pressable>
                  ))}</View>
                  <Text style={s.muted}>Fondu d’entrée / sortie (secondes)</Text>
                  {[0, 0.5, 1, 2].map(value => (
                    <Pressable key={value} style={s.fx} onPress={() => update({ fadeIn: value, fadeOut: value })}><Text style={s.text}>{value}s</Text></Pressable>
                  ))}
                </>
              ) : <Text style={s.muted}>Sélectionne un clip audio ou vidéo pour régler le son.</Text>}
            </View>
          )}
          {tab === 'Text' && (
            <View style={s.controls}>
              <TextInput
                value={active?.text ?? caption}
                onChangeText={value => active?.text ? update({ text: value, name: value }) : setCaption(value)}
                placeholder="Écris ton titre…"
                placeholderTextColor={colors.muted}
                style={s.input}
              />
              {active?.text ? (
                <>
                  <Text style={s.muted}>Couleur du texte</Text>
                  <View style={s.fxgrid}>
                    {['#FFFFFF', '#00E676', '#FF5252', '#FFD740'].map(color => (
                      <Pressable key={color} style={[s.fx, { backgroundColor: color }]} onPress={() => update({ textColor: color })}>
                        <Text style={s.text}>{active.textColor === color ? '✓' : ' '}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={s.fxgrid}>
                    {[18, 28, 40, 56].map(size => (
                      <Pressable key={size} style={[s.fx, active.textSize === size && s.fxOn]} onPress={() => update({ textSize: size })}>
                        <Text style={s.text}>{size}px</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : (
                <Pressable style={s.primary} onPress={addText}><Text style={s.primaryText}>＋ AJOUTER UN CALQUE TEXTE</Text></Pressable>
              )}
            </View>
          )}
        </ScrollView>
      </View>

      <View style={s.bottom}>
        <Text numberOfLines={1} style={s.notice}>{notice}</Text>
        <View style={s.exportRow}>
          <Pressable style={s.exportButton} onPress={exportTimelineMp4}><Text style={s.primaryText}>EXPORT MP4</Text></Pressable>
          <Pressable style={s.secondaryButton} onPress={exportProject}><Text style={s.textBold}>JSON</Text></Pressable>
          {active?.kind === 'video' ? <Pressable style={s.secondaryButton} onPress={exportActiveClip}><Text style={s.textBold}>CLIP</Text></Pressable> : null}
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background, paddingTop: 48, paddingHorizontal: 12 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 },
    projectHeading: { flex: 1 },
    brand: { color: colors.text, fontSize: 14, fontWeight: '900', letterSpacing: 1 },
    accent: { color: colors.accent, fontWeight: '800' },
    text: { color: colors.text },
    textBold: { color: colors.text, fontWeight: '900', fontSize: 11 },
    muted: { color: colors.muted, fontSize: 10, marginTop: 3 },
    themeButton: { width: 34, height: 34, borderRadius: 9, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
    save: { backgroundColor: colors.panelAlt, padding: 9, borderRadius: 8 },
    preview: { height: W * 0.44, maxHeight: 205, backgroundColor: colors.panel, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
    video: { width: '100%', height: '100%' },
    previewInner: { alignItems: 'center' },
    logo: { color: colors.accent, fontWeight: '900', fontSize: 27, letterSpacing: 5 },
    titlePreview: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 18 },
    titlePreviewText: { fontWeight: '900', textAlign: 'center', textShadowColor: '#000000', textShadowRadius: 8 },
    playrow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
    round: { width: 34, height: 34, borderRadius: 18, backgroundColor: colors.accentStrong, alignItems: 'center', justifyContent: 'center' },
    playIcon: { color: colors.accentText, fontWeight: '900' },
    spacer: { flex: 1 },
    smallBtn: { backgroundColor: colors.panelAlt, padding: 8, borderRadius: 8 },
    panel: { backgroundColor: colors.panel, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 9, marginBottom: 8 },
    panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    zoomControls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    timelineViewport: { height: 139, overflow: 'hidden' },
    ruler: { height: 21, position: 'relative', borderBottomWidth: 1, borderBottomColor: colors.border },
    tick: { position: 'absolute', top: 3, color: colors.muted, fontSize: 9 },
    trackRow: { height: 38, position: 'relative', borderBottomWidth: 1, borderBottomColor: colors.border, justifyContent: 'center' },
    trackLabel: { position: 'absolute', zIndex: 2, top: 13, color: colors.muted, fontSize: 8, fontWeight: '900' },
    clip: { position: 'absolute', top: 5, height: 28, borderRadius: 5, borderWidth: 1, justifyContent: 'center', paddingHorizontal: 7 },
    clipText: { fontSize: 9, fontWeight: '700' },
    playheadLine: { position: 'absolute', left: W / 2 - 1, top: 20, bottom: 0, width: 2, backgroundColor: colors.accent },
    actions: { flexDirection: 'row', gap: 6, marginTop: 7 },
    action: { backgroundColor: colors.panelAlt, padding: 8, borderRadius: 7, flex: 1, alignItems: 'center' },
    actionText: { color: colors.accentStrong, fontSize: 9, fontWeight: '900' },
    tabs: { flexGrow: 0, marginBottom: 7 },
    tab: { paddingVertical: 7, paddingHorizontal: 11, borderBottomWidth: 2, borderBottomColor: 'transparent' },
    tabActive: { borderBottomColor: colors.accent },
    tabText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
    controlsScroll: { maxHeight: 150 },
    controls: { gap: 8, paddingBottom: 4 },
    control: { gap: 4 },
    controlHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    fakeSlider: { height: 5, backgroundColor: colors.panelAlt, borderRadius: 5, flex: 1, overflow: 'hidden' },
    fakeFill: { height: 5, backgroundColor: colors.accent },
    keyline: { color: colors.accentStrong, fontSize: 10 },
    fxgrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    fx: { padding: 8, borderRadius: 7, backgroundColor: colors.panelAlt, borderWidth: 1, borderColor: colors.border },
    fxOn: { backgroundColor: colors.accentStrong, borderColor: colors.accent },
    input: { color: colors.text, backgroundColor: colors.background, borderRadius: 8, padding: 10, borderWidth: 1, borderColor: colors.border },
    primary: { backgroundColor: colors.accentStrong, padding: 11, borderRadius: 8, alignItems: 'center' },
    primaryText: { color: colors.accentText, fontWeight: '900', fontSize: 11 },
    bottom: { marginTop: 'auto', paddingBottom: 11 },
    notice: { color: colors.muted, fontSize: 9, marginBottom: 5 },
    exportRow: { flexDirection: 'row', gap: 6 },
    exportButton: { flex: 1, backgroundColor: colors.accentStrong, padding: 12, borderRadius: 9, alignItems: 'center' },
    secondaryButton: { minWidth: 54, backgroundColor: colors.panelAlt, padding: 12, borderRadius: 9, alignItems: 'center' },
  });
}
