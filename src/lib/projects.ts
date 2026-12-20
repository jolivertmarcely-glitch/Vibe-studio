import AsyncStorage from '@react-native-async-storage/async-storage';
import { Project } from '../types/project';
const KEY = 'blurrr.projects.v1';
export async function loadProjects(): Promise<Project[]> { try { return JSON.parse((await AsyncStorage.getItem(KEY)) || '[]'); } catch { return []; } }
export async function saveProject(project: Project) { const all = await loadProjects(); const next = [project, ...all.filter(p => p.id !== project.id)]; await AsyncStorage.setItem(KEY, JSON.stringify(next)); }
export async function removeProject(id: string) { await AsyncStorage.setItem(KEY, JSON.stringify((await loadProjects()).filter(p => p.id !== id))); }
