import type { Project } from './model.ts'
export interface RenderSettings {
  name: string
  format: 'mp4' | 'mov' | 'webm' | 'gif' | 'wav' | 'm4a' | 'mp3' | 'png'
  vcodec: 'h264' | 'h265' | 'prores' | 'prores4444' | 'vp9'
  acodec: 'aac' | 'pcm'
  width: number; height: number; fps: number
  mode: 'qualidade' | 'bitrate'
  quality: 'rascunho' | 'boa' | 'alta' | 'maxima'
  bitrate: number // Mbps
  abitrate: number // kbps
  from: number; to: number // frames do projeto
  audio: boolean
  hw: boolean
  loudness: number // LUFS alvo; 0 = não normalizar
  alpha: boolean // fundo transparente (ProRes 4444, WebM VP9, PNG)
}
export const isAudioOnly = (f: RenderSettings['format']) => f === 'wav' || f === 'm4a' || f === 'mp3'
export function defRender(p: Project, dur: number): RenderSettings {
  return { name: p.name, format: 'mp4', vcodec: 'h264', acodec: 'aac', width: p.settings.width, height: p.settings.height, fps: p.settings.fps, mode: 'qualidade', quality: 'alta', bitrate: 12, abitrate: 256, from: 0, to: dur, audio: true, hw: false, loudness: p.master.target ?? 0, alpha: false }
}
export const RENDER_PRESETS: { id: string; name: string; note: string; s: Partial<RenderSettings>; res?: number }[] = [
  { id: 'social', name: 'Redes sociais', note: 'MP4 H.264 · 1080p · −14 LUFS', res: 1080, s: { format: 'mp4', vcodec: 'h264', quality: 'alta', mode: 'qualidade', loudness: -14, acodec: 'aac' } },
  { id: 'youtube4k', name: 'YouTube 4K', note: 'MP4 H.264 · 2160p · 45 Mbps', res: 2160, s: { format: 'mp4', vcodec: 'h264', mode: 'bitrate', bitrate: 45, abitrate: 320, loudness: -14, acodec: 'aac' } },
  { id: 'hevc', name: 'Arquivo compacto', note: 'MP4 H.265', s: { format: 'mp4', vcodec: 'h265', mode: 'qualidade', quality: 'alta', acodec: 'aac' } },
  { id: 'master', name: 'Master ProRes', note: 'MOV ProRes 422 HQ · PCM', s: { format: 'mov', vcodec: 'prores', acodec: 'pcm' } },
  { id: 'alpha', name: 'Motion com transparência', note: 'MOV ProRes 4444 + alfa', s: { format: 'mov', vcodec: 'prores4444', acodec: 'pcm', alpha: true } },
  { id: 'draft', name: 'Rascunho rápido', note: 'MP4 H.264 · 720p', res: 720, s: { format: 'mp4', vcodec: 'h264', mode: 'qualidade', quality: 'rascunho', acodec: 'aac' } },
  { id: 'wav', name: 'Somente áudio', note: 'WAV 48 kHz 24 bits', s: { format: 'wav' } },
]
