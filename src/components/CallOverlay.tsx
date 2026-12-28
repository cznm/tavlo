import { useEffect, useRef } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, X } from 'lucide-react';
import { useCall } from '../contexts/CallContext';
import { Avatar } from './Avatar';

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CallOverlay() {
  const {
    callStatus,
    callType,
    peer,
    isMuted,
    isCameraOff,
    peerMuted,
    peerCameraOff,
    elapsedSeconds,
    localStream,
    remoteStream,
    callNotice,
    clearNotice,
    acceptCall,
    declineCall,
    endCall,
    toggleMute,
    toggleCamera,
  } = useCall();

  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, callStatus, peerCameraOff]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, callStatus, isCameraOff]);

  return (
    <>
      {/* Hidden audio element ensures audio plays cleanly in both voice & video calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Transient call notice / error toast */}
      {callNotice && (
        <div className="fixed inset-x-0 top-16 z-[90] mx-auto flex max-w-sm items-center justify-between gap-2.5 px-4">
          <div className="flex w-full items-center justify-between gap-2 rounded-2xl border border-zinc-700/80 bg-[#18181d]/95 px-4 py-2.5 text-xs text-zinc-100 shadow-2xl backdrop-blur">
            <span>{callNotice}</span>
            <button
              type="button"
              onClick={clearNotice}
              aria-label="Dismiss"
              className="shrink-0 rounded-full p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Incoming Call Modal (visible anywhere in the app) */}
      {callStatus === 'incoming' && peer && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Incoming call"
            className="w-full max-w-xs rounded-3xl border border-zinc-800 bg-[#111114] p-7 text-center shadow-2xl"
          >
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
              {callType === 'video' ? (
                <Video className="h-3.5 w-3.5" />
              ) : (
                <Phone className="h-3.5 w-3.5" />
              )}
              Incoming {callType === 'video' ? 'Video' : 'Voice'} Call
            </div>

            <div className="relative mx-auto mt-6 flex h-24 w-24 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-emerald-500/20" />
              <Avatar
                src={peer.avatar_url}
                displayName={peer.display_name}
                username={peer.username}
                color={peer.avatar_color}
                size="xl"
                className="relative ring-2 ring-emerald-500/50"
              />
            </div>

            <h2 className="mt-4 truncate text-lg font-semibold text-zinc-100">
              {peer.display_name}
            </h2>
            <p className="text-xs text-zinc-500">@{peer.username}</p>

            <div className="mt-7 flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={() => void declineCall()}
                className="flex flex-col items-center gap-1.5 focus:outline-none"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition hover:bg-red-500">
                  <PhoneOff className="h-6 w-6" />
                </span>
                <span className="text-[11px] text-zinc-400">Decline</span>
              </button>

              <button
                type="button"
                onClick={() => void acceptCall()}
                className="flex flex-col items-center gap-1.5 focus:outline-none"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg transition hover:bg-emerald-400">
                  {callType === 'video' ? (
                    <Video className="h-6 w-6" />
                  ) : (
                    <Phone className="h-6 w-6" />
                  )}
                </span>
                <span className="text-[11px] text-zinc-400">Accept</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Outgoing / Connecting / Connected Active Call Overlay */}
      {(callStatus === 'outgoing' ||
        callStatus === 'connecting' ||
        callStatus === 'connected') &&
        peer && (
          <div className="fixed inset-0 z-[80] flex flex-col bg-[#09090b] text-zinc-100">
            {/* Video stage */}
            {callType === 'video' ? (
              <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-950">
                {remoteStream &&
                callStatus === 'connected' &&
                !peerCameraOff &&
                remoteStream.getVideoTracks().length > 0 ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center text-center">
                    <Avatar
                      src={peer.avatar_url}
                      displayName={peer.display_name}
                      username={peer.username}
                      color={peer.avatar_color}
                      size="xl"
                    />
                    <p className="mt-4 text-lg font-semibold text-zinc-100">
                      {peer.display_name}
                    </p>
                    <p className="text-xs text-zinc-500">@{peer.username}</p>
                    <p className="mt-2 text-xs text-zinc-400">
                      {callStatus === 'outgoing'
                        ? 'Ringing...'
                        : callStatus === 'connecting'
                        ? 'Connecting...'
                        : peerCameraOff
                        ? 'Camera is off'
                        : formatDuration(elapsedSeconds)}
                    </p>
                  </div>
                )}

                {/* Top status overlay for video call */}
                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-5 pb-8 pt-5">
                  <div>
                    <p className="text-sm font-semibold text-white">@{peer.username}</p>
                    <p className="text-xs tabular-nums text-zinc-300">
                      {callStatus === 'connected'
                        ? formatDuration(elapsedSeconds)
                        : callStatus === 'outgoing'
                        ? 'Ringing...'
                        : 'Connecting...'}
                    </p>
                  </div>
                  {peerMuted && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-zinc-300 backdrop-blur">
                      <MicOff className="h-3 w-3 text-red-400" />
                      Muted
                    </span>
                  )}
                </div>

                {/* Local PiP preview */}
                {localStream && (
                  <div className="absolute bottom-4 right-4 h-36 w-24 overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl sm:h-44 sm:w-32">
                    {isCameraOff ? (
                      <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-500">
                        <VideoOff className="h-5 w-5" />
                      </div>
                    ) : (
                      <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full -scale-x-100 object-cover"
                      />
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Voice call centered dark stage */
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <div className="relative flex h-28 w-28 items-center justify-center">
                  {(callStatus === 'outgoing' || callStatus === 'connecting') && (
                    <span className="absolute inset-0 animate-ping rounded-full bg-zinc-500/20" />
                  )}
                  <Avatar
                    src={peer.avatar_url}
                    displayName={peer.display_name}
                    username={peer.username}
                    color={peer.avatar_color}
                    size="xl"
                    className="relative h-24 w-24 text-3xl ring-2 ring-zinc-700/80"
                  />
                </div>

                <h2 className="mt-6 text-xl font-semibold tracking-tight text-zinc-100">
                  {peer.display_name}
                </h2>
                <p className="mt-0.5 text-sm text-zinc-500">@{peer.username}</p>

                <p className="mt-4 text-sm font-medium tabular-nums text-zinc-300">
                  {callStatus === 'outgoing'
                    ? 'Ringing...'
                    : callStatus === 'connecting'
                    ? 'Connecting...'
                    : formatDuration(elapsedSeconds)}
                </p>

                {peerMuted && callStatus === 'connected' && (
                  <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-[11px] text-zinc-400">
                    <MicOff className="h-3 w-3 text-red-400" />
                    @{peer.username} is muted
                  </span>
                )}
              </div>
            )}

            {/* Bottom controls bar */}
            <div className="flex shrink-0 items-center justify-center gap-5 border-t border-zinc-800/70 bg-[#09090b]/95 px-6 py-6 pb-safe backdrop-blur">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                className="flex flex-col items-center gap-1.5 focus:outline-none"
              >
                <span
                  className={`flex h-13 w-13 items-center justify-center rounded-full transition ${
                    isMuted
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'border border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800'
                  }`}
                >
                  {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </span>
                <span className="text-[11px] text-zinc-400">{isMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              {callType === 'video' && (
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                  className="flex flex-col items-center gap-1.5 focus:outline-none"
                >
                  <span
                    className={`flex h-13 w-13 items-center justify-center rounded-full transition ${
                      isCameraOff
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'border border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800'
                    }`}
                  >
                    {isCameraOff ? (
                      <VideoOff className="h-5 w-5" />
                    ) : (
                      <Video className="h-5 w-5" />
                    )}
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    {isCameraOff ? 'Cam on' : 'Cam off'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void endCall()}
                aria-label="End call"
                className="flex flex-col items-center gap-1.5 focus:outline-none"
              >
                <span className="flex h-13 w-13 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition hover:bg-red-500">
                  <PhoneOff className="h-5 w-5" />
                </span>
                <span className="text-[11px] text-zinc-400">End</span>
              </button>
            </div>
          </div>
        )}
    </>
  );
}
