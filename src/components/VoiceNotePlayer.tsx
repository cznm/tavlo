import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

interface VoiceNotePlayerProps {
  src: string;
  durationSec?: number | null;
  isMine: boolean;
  onDarkBubble?: boolean;
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VoiceNotePlayer({
  src,
  durationSec,
  isMine,
  onDarkBubble = false,
}: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(durationSec ?? 0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onTime = () => setCurrentTime(audio.currentTime);
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
    };
  }, [src]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play();
    } else {
      audio.pause();
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const lightSurface = isMine && !onDarkBubble;

  return (
    <div className="flex min-w-[200px] max-w-[250px] items-center gap-2.5 py-0.5">
      <audio ref={audioRef} src={src} preload="metadata" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
          lightSurface
            ? 'bg-zinc-950 text-white hover:bg-zinc-800'
            : 'bg-white/20 text-white hover:bg-white/30'
        }`}
      >
        {playing ? (
          <Pause className="h-3.5 w-3.5 fill-current" />
        ) : (
          <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
          aria-valuenow={Math.floor(currentTime)}
          tabIndex={0}
          className={`h-1.5 w-full cursor-pointer overflow-hidden rounded-full ${
            lightSurface ? 'bg-zinc-300' : 'bg-white/20'
          }`}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-75 ${
              lightSurface ? 'bg-zinc-900' : 'bg-white'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div
          className={`mt-1 flex items-center justify-between text-[10px] tabular-nums ${
            lightSurface ? 'text-zinc-600' : 'text-white/75'
          }`}
        >
          <span>{playing || currentTime > 0 ? formatSec(currentTime) : 'Voice note'}</span>
          <span>{formatSec(duration || durationSec || 0)}</span>
        </div>
      </div>
    </div>
  );
}
