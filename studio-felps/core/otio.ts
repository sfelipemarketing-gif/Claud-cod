/** Exporta a timeline em OpenTimelineIO (.otio) para levar os cortes a Resolve/Premiere (via adaptadores OTIO). */
import { getMedia, isAudioTrack, type Project } from './model.ts'
import { onTrack, previous } from './ops.ts'

export function toOtio(p: Project) {
  const { fps } = p.settings
  const rt = (v: number) => ({ OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: v })
  const tr = (s: number, d: number) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: rt(s), duration: rt(d) })
  // OTIO empilha de baixo para cima
  const vis = p.tracks.filter((t) => !isAudioTrack(t)).reverse(), aud = p.tracks.filter(isAudioTrack)
  return {
    OTIO_SCHEMA: 'Timeline.1', name: p.name, metadata: { felps: { projectId: p.id, width: p.settings.width, height: p.settings.height } }, global_start_time: rt(0),
    tracks: {
      OTIO_SCHEMA: 'Stack.1', name: 'tracks', children: [...vis, ...aud].map((t) => {
        const children: unknown[] = []
        let at = 0
        for (const c of onTrack(p, t.id)) {
          if (c.start > at) children.push({ OTIO_SCHEMA: 'Gap.1', source_range: tr(0, c.start - at) })
          const m = getMedia(p, c.mediaId)
          if (c.transIn && previous(p, c)) children.push({ OTIO_SCHEMA: 'Transition.1', name: c.transIn.type, transition_type: 'SMPTE_Dissolve', in_offset: rt(0), out_offset: rt(c.transIn.dur) })
          children.push({
            OTIO_SCHEMA: 'Clip.2', name: c.name, enabled: c.enabled, source_range: tr(Math.round(c.in * fps), c.dur), active_media_reference_key: 'DEFAULT_MEDIA',
            effects: c.speed !== 1 ? [{ OTIO_SCHEMA: 'LinearTimeWarp.1', name: 'speed', effect_name: 'LinearTimeWarp', time_scalar: c.speed }] : [],
            media_references: { DEFAULT_MEDIA: m ? { OTIO_SCHEMA: 'ExternalReference.1', target_url: m.name, available_range: tr(0, Math.round(m.duration * fps)) } : { OTIO_SCHEMA: 'GeneratorReference.1', generator_kind: c.type, parameters: { text: c.text?.content ?? '' } } },
            metadata: { felps: { type: c.type, id: c.id } },
          })
          at = c.start + c.dur
        }
        return { OTIO_SCHEMA: 'Track.1', name: t.name, kind: isAudioTrack(t) ? 'Audio' : 'Video', children }
      }),
    },
  }
}
