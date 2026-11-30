'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

export default function ChargingFilm({ src, poster }: { src: string; poster: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [requested, setRequested] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!video.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {threshold:.15});
    observer.observe(video.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      if (visible && (requested ?? !motion.matches)) void element.play().catch(() => {});
      else element.pause();
    };
    update();
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, [visible, requested]);

  return <>
    <video ref={video} src={src} poster={poster} muted playsInline loop preload="none" aria-hidden="true"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}/>
    <button className="gs-film-control" type="button" aria-label={playing ? 'Pause background video' : 'Play background video'}
      onClick={() => setRequested(!playing)}>{playing ? <Pause size={17}/> : <Play size={17}/>}</button>
  </>;
}
