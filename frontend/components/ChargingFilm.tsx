'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

export default function ChargingFilm({ src, poster }: { src: string; poster: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [requested, setRequested] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(false);
  const [near, setNear] = useState(false);
  const [pageLoaded, setPageLoaded] = useState(false);

  useEffect(() => {
    const finish = () => setPageLoaded(true);
    if (document.readyState === 'complete') finish();
    else window.addEventListener('load', finish, { once: true });
    return () => window.removeEventListener('load', finish);
  }, []);

  useEffect(() => {
    if (!video.current) return;
    if (!window.IntersectionObserver) { setVisible(true); setNear(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {threshold:.15});
    const posterObserver = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {rootMargin:'300px 0px'});
    observer.observe(video.current);
    posterObserver.observe(video.current);
    return () => { observer.disconnect(); posterObserver.disconnect(); };
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const update = () => {
      const autoplay = pageLoaded && !motion.matches && !connection?.saveData;
      if (visible && (requested ?? autoplay)) {
        if (element.getAttribute('src') !== src) element.src = src;
        void element.play().catch(() => {});
      } else element.pause();
    };
    update();
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, [visible, requested, pageLoaded, src]);

  return <>
    <video ref={video} poster={near || requested ? poster : undefined} muted playsInline loop preload="none" aria-hidden="true"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}/>
    <button className="gs-film-control" type="button" aria-label={playing ? 'Pause background video' : 'Play background video'}
      onClick={() => setRequested(!playing)}>{playing ? <Pause size={17}/> : <Play size={17}/>}</button>
  </>;
}
