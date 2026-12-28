import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { useAuth } from './AuthContext';

export type CallType = 'audio' | 'video';
export type CallStatus = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'connected';

export interface CallPeer {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
}

interface IncomingPayload {
  callId: string;
  conversationId: string;
  callType: CallType;
  from: CallPeer;
}

interface CallContextValue {
  callStatus: CallStatus;
  callType: CallType;
  peer: CallPeer | null;
  isMuted: boolean;
  isCameraOff: boolean;
  peerMuted: boolean;
  peerCameraOff: boolean;
  elapsedSeconds: number;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  callNotice: string | null;
  clearNotice: () => void;
  startCall: (target: Profile, conversationId: string, type: CallType) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleCamera: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

const RING_TIMEOUT_MS = 45_000;

function getFriendlyMediaError(err: unknown, type: CallType): string {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return 'Your browser does not support audio/video calls here. Try Chrome, Safari, or Edge over HTTPS/localhost.';
  }
  const name = err instanceof DOMException ? err.name : (err as { name?: string })?.name ?? '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return type === 'video'
        ? 'Camera and microphone access was denied. Enable permissions in your browser settings and try again.'
        : 'Microphone access was denied. Enable microphone permission in your browser settings and try again.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return type === 'video'
        ? 'No camera or microphone was found on this device.'
        : 'No microphone was found on this device.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Your microphone or camera is already in use by another app.';
    default:
      return type === 'video'
        ? 'Could not access your camera or microphone.'
        : 'Could not access your microphone.';
  }
}

function getPrivacyMessage(target: Profile): string {
  switch (target.call_privacy) {
    case 'nobody':
      return `@${target.username} has calls turned off.`;
    case 'following':
      return `@${target.username} only accepts calls from people they follow.`;
    case 'close_friends':
      return `@${target.username} only accepts calls from Close Friends.`;
    default:
      return `You aren't allowed to call @${target.username}.`;
  }
}

function waitForSubscribed(channel: RealtimeChannel): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Signaling connection timed out.'));
      }
    }, 8000);

    channel.subscribe((status) => {
      if (settled) return;
      if (status === 'SUBSCRIBED') {
        settled = true;
        clearTimeout(timeout);
        resolve();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        settled = true;
        clearTimeout(timeout);
        reject(new Error('Could not connect to call signaling channel.'));
      }
    });
  });
}

function sendInboxSignal(
  targetUserId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  return new Promise((resolve) => {
    const ch = supabase.channel(`call-inbox:${targetUserId}`, {
      config: { broadcast: { self: false } },
    });
    const timer = setTimeout(() => {
      void supabase.removeChannel(ch);
      resolve();
    }, 4000);

    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.send({ type: 'broadcast', event, payload });
        clearTimeout(timer);
        setTimeout(() => {
          void supabase.removeChannel(ch);
          resolve();
        }, 250);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer);
        void supabase.removeChannel(ch);
        resolve();
      }
    });
  });
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

export function CallProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();

  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [callType, setCallType] = useState<CallType>('audio');
  const [peer, setPeer] = useState<CallPeer | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [peerMuted, setPeerMuted] = useState(false);
  const [peerCameraOff, setPeerCameraOff] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [callNotice, setCallNotice] = useState<string | null>(null);

  const statusRef = useRef<CallStatus>('idle');
  const activeCallIdRef = useRef<string | null>(null);
  const activePeerRef = useRef<CallPeer | null>(null);
  const callTypeRef = useRef<CallType>('audio');
  const isCallerRef = useRef(false);
  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    statusRef.current = callStatus;
  }, [callStatus]);

  const showNotice = useCallback((msg: string) => {
    setCallNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setCallNotice(null);
    }, 5000);
  }, []);

  const clearNotice = useCallback(() => {
    setCallNotice(null);
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  }, []);

  const cleanupCall = useCallback(() => {
    if (ringTimerRef.current) {
      clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }

    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => t.stop());
      remoteStreamRef.current = null;
    }

    if (roomChannelRef.current) {
      const ch = roomChannelRef.current;
      roomChannelRef.current = null;
      void supabase.removeChannel(ch);
    }

    pendingIceRef.current = [];
    activeCallIdRef.current = null;
    activePeerRef.current = null;
    isCallerRef.current = false;

    setLocalStream(null);
    setRemoteStream(null);
    setPeer(null);
    setIsMuted(false);
    setIsCameraOff(false);
    setPeerMuted(false);
    setPeerCameraOff(false);
    setElapsedSeconds(0);
    setCallStatus('idle');
    statusRef.current = 'idle';
  }, []);

  // Call timer when connected
  useEffect(() => {
    if (callStatus !== 'connected') return;
    setElapsedSeconds(0);
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [callStatus]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      cleanupCall();
    };
  }, [cleanupCall]);

  const flushIceCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queue = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('Ignored ICE candidate error:', err);
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (stream: MediaStream, channel: RealtimeChannel, callId: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const remote = new MediaStream();
      remoteStreamRef.current = remote;
      setRemoteStream(remote);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((t) => {
            if (!remote.getTracks().some((existing) => existing.id === t.id)) {
              remote.addTrack(t);
            }
          });
        } else if (!remote.getTracks().some((existing) => existing.id === event.track.id)) {
          remote.addTrack(event.track);
        }
        // Trigger re-render with updated MediaStream reference if needed
        setRemoteStream(new MediaStream(remote.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void channel.send({
            type: 'broadcast',
            event: 'ice',
            payload: { callId, candidate: event.candidate.toJSON() },
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          if (ringTimerRef.current) {
            clearTimeout(ringTimerRef.current);
            ringTimerRef.current = null;
          }
          setCallStatus('connected');
          statusRef.current = 'connected';
        } else if (pc.connectionState === 'failed') {
          showNotice('Call connection failed. Networks may be blocking peer-to-peer traffic.');
          cleanupCall();
        }
      };

      return pc;
    },
    [cleanupCall, showNotice]
  );

  const attachRoomHandlers = useCallback(
    (channel: RealtimeChannel, callId: string, myUserId: string) => {
      channel
        .on('broadcast', { event: 'accept' }, async ({ payload }) => {
          if (payload?.callId !== callId || !isCallerRef.current) return;
          if (ringTimerRef.current) {
            clearTimeout(ringTimerRef.current);
            ringTimerRef.current = null;
          }
          setCallStatus('connecting');
          statusRef.current = 'connecting';

          const stream = localStreamRef.current;
          if (!stream) return;

          try {
            const pc = pcRef.current ?? createPeerConnection(stream, channel, callId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await channel.send({
              type: 'broadcast',
              event: 'offer',
              payload: { callId, sdp: offer },
            });
          } catch (err) {
            console.error('Failed to create offer:', err);
            showNotice('Failed to establish the call.');
            cleanupCall();
          }
        })
        .on('broadcast', { event: 'offer' }, async ({ payload }) => {
          if (payload?.callId !== callId || isCallerRef.current) return;
          const stream = localStreamRef.current;
          if (!stream) return;

          try {
            const pc = pcRef.current ?? createPeerConnection(stream, channel, callId);
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            await flushIceCandidates(pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await channel.send({
              type: 'broadcast',
              event: 'answer',
              payload: { callId, sdp: answer },
            });
          } catch (err) {
            console.error('Failed to handle offer:', err);
            showNotice('Failed to connect the call.');
            cleanupCall();
          }
        })
        .on('broadcast', { event: 'answer' }, async ({ payload }) => {
          if (payload?.callId !== callId || !isCallerRef.current) return;
          const pc = pcRef.current;
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            await flushIceCandidates(pc);
          } catch (err) {
            console.error('Failed to handle answer:', err);
          }
        })
        .on('broadcast', { event: 'ice' }, async ({ payload }) => {
          if (payload?.callId !== callId || !payload?.candidate) return;
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
            } catch (err) {
              console.warn('Ignored ICE error:', err);
            }
          } else {
            pendingIceRef.current.push(payload.candidate);
          }
        })
        .on('broadcast', { event: 'decline' }, ({ payload }) => {
          if (payload?.callId !== callId || payload?.fromId === myUserId) return;
          showNotice('Call declined.');
          cleanupCall();
        })
        .on('broadcast', { event: 'cancel' }, ({ payload }) => {
          if (payload?.callId !== callId || payload?.fromId === myUserId) return;
          showNotice('Call cancelled.');
          cleanupCall();
        })
        .on('broadcast', { event: 'hangup' }, ({ payload }) => {
          if (payload?.callId !== callId || payload?.fromId === myUserId) return;
          showNotice('Call ended.');
          cleanupCall();
        })
        .on('broadcast', { event: 'media-state' }, ({ payload }) => {
          if (payload?.callId !== callId || payload?.fromId === myUserId) return;
          if (typeof payload.muted === 'boolean') setPeerMuted(payload.muted);
          if (typeof payload.cameraOff === 'boolean') setPeerCameraOff(payload.cameraOff);
        });
    },
    [cleanupCall, createPeerConnection, flushIceCandidates, showNotice]
  );

  // Subscribe to personal incoming-call inbox while logged in
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;

    const inbox = supabase.channel(`call-inbox:${user.id}`, {
      config: { broadcast: { self: false } },
    });

    inbox
      .on('broadcast', { event: 'incoming-call' }, ({ payload }) => {
        const data = payload as IncomingPayload | undefined;
        if (!data?.callId || !data.from?.id) return;

        // If already in a call or ringing, notify caller we're busy
        if (statusRef.current !== 'idle') {
          void sendInboxSignal(data.from.id, 'call-busy', { callId: data.callId });
          return;
        }

        clearNotice();
        activeCallIdRef.current = data.callId;
        activePeerRef.current = data.from;
        callTypeRef.current = data.callType;
        isCallerRef.current = false;

        setCallType(data.callType);
        setPeer(data.from);
        setCallStatus('incoming');
        statusRef.current = 'incoming';
      })
      .on('broadcast', { event: 'call-cancelled' }, ({ payload }) => {
        if (payload?.callId && payload.callId === activeCallIdRef.current) {
          if (statusRef.current === 'incoming') {
            showNotice('Missed call.');
            cleanupCall();
          }
        }
      })
      .on('broadcast', { event: 'call-busy' }, ({ payload }) => {
        if (payload?.callId && payload.callId === activeCallIdRef.current) {
          showNotice(`${activePeerRef.current?.username ? `@${activePeerRef.current.username}` : 'User'} is on another call.`);
          cleanupCall();
        }
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(inbox);
    };
  }, [user, cleanupCall, clearNotice, showNotice]);

  const startCall = useCallback(
    async (target: Profile, conversationId: string, type: CallType) => {
      if (!user || !profile) return;
      if (statusRef.current !== 'idle') {
        showNotice('You are already in a call.');
        return;
      }

      clearNotice();

      // 1. Enforce recipient's call_privacy setting via RPC
      const { data: allowed, error: rpcErr } = await supabase.rpc('can_call_user', {
        caller_id: user.id,
        target_id: target.id,
      });

      if (rpcErr) {
        showNotice(
          rpcErr.message.includes('function')
            ? 'Run supabase/migration_phase1.sql in Supabase SQL Editor to enable calls.'
            : 'Could not check call privacy settings.'
        );
        return;
      }

      if (!allowed) {
        showNotice(getPrivacyMessage(target));
        return;
      }

      // 2. Request local mic/camera permissions
      if (!navigator.mediaDevices?.getUserMedia) {
        showNotice(getFriendlyMediaError(null, type));
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === 'video' ? { facingMode: 'user' } : false,
        });
      } catch (err) {
        showNotice(getFriendlyMediaError(err, type));
        return;
      }

      const callId = crypto.randomUUID();
      const targetPeer: CallPeer = {
        id: target.id,
        username: target.username,
        display_name: target.display_name || target.username,
        avatar_url: target.avatar_url,
        avatar_color: target.avatar_color,
      };

      activeCallIdRef.current = callId;
      activePeerRef.current = targetPeer;
      callTypeRef.current = type;
      isCallerRef.current = true;
      localStreamRef.current = stream;

      setLocalStream(stream);
      setCallType(type);
      setPeer(targetPeer);
      setIsMuted(false);
      setIsCameraOff(false);
      setCallStatus('outgoing');
      statusRef.current = 'outgoing';

      // 3. Join room channel FIRST so we never miss the callee's accept signal
      const room = supabase.channel(`call-room:${callId}`, {
        config: { broadcast: { self: false } },
      });
      roomChannelRef.current = room;
      attachRoomHandlers(room, callId, user.id);

      try {
        await waitForSubscribed(room);
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'Could not start call.');
        cleanupCall();
        return;
      }

      // 4. Ring recipient on their personal inbox channel
      await sendInboxSignal(target.id, 'incoming-call', {
        callId,
        conversationId,
        callType: type,
        from: {
          id: user.id,
          username: profile.username,
          display_name: profile.display_name || profile.username,
          avatar_url: profile.avatar_url,
          avatar_color: profile.avatar_color,
        },
      });

      // Auto-cancel if unanswered after 45s
      ringTimerRef.current = setTimeout(() => {
        if (statusRef.current === 'outgoing' && activeCallIdRef.current === callId) {
          void sendInboxSignal(target.id, 'call-cancelled', { callId });
          showNotice('No answer.');
          cleanupCall();
        }
      }, RING_TIMEOUT_MS);
    },
    [user, profile, attachRoomHandlers, cleanupCall, clearNotice, showNotice]
  );

  const acceptCall = useCallback(async () => {
    const callId = activeCallIdRef.current;
    const type = callTypeRef.current;
    if (!user || !callId || statusRef.current !== 'incoming') return;

    if (!navigator.mediaDevices?.getUserMedia) {
      showNotice(getFriendlyMediaError(null, type));
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video' ? { facingMode: 'user' } : false,
      });
    } catch (err) {
      showNotice(getFriendlyMediaError(err, type));
      return;
    }

    localStreamRef.current = stream;
    setLocalStream(stream);
    setIsMuted(false);
    setIsCameraOff(false);
    setCallStatus('connecting');
    statusRef.current = 'connecting';

    const room = supabase.channel(`call-room:${callId}`, {
      config: { broadcast: { self: false } },
    });
    roomChannelRef.current = room;
    attachRoomHandlers(room, callId, user.id);

    try {
      await waitForSubscribed(room);
      createPeerConnection(stream, room, callId);
      await room.send({
        type: 'broadcast',
        event: 'accept',
        payload: { callId, fromId: user.id },
      });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not join call.');
      cleanupCall();
    }
  }, [user, attachRoomHandlers, cleanupCall, createPeerConnection, showNotice]);

  const declineCall = useCallback(async () => {
    const callId = activeCallIdRef.current;
    const caller = activePeerRef.current;
    if (!user || !callId) {
      cleanupCall();
      return;
    }

    // Send decline directly to the caller's room channel briefly
    const ch = supabase.channel(`call-room:${callId}`, {
      config: { broadcast: { self: false } },
    });
    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.send({
          type: 'broadcast',
          event: 'decline',
          payload: { callId, fromId: user.id },
        });
        setTimeout(() => void supabase.removeChannel(ch), 200);
      }
    });

    if (caller?.id) {
      // Room signal is enough for active caller
    }
    cleanupCall();
  }, [user, cleanupCall]);

  const endCall = useCallback(async () => {
    const callId = activeCallIdRef.current;
    const currentPeer = activePeerRef.current;
    const currentStatus = statusRef.current;

    if (user && callId) {
      if (currentStatus === 'outgoing' && currentPeer) {
        await sendInboxSignal(currentPeer.id, 'call-cancelled', { callId });
      }
      if (roomChannelRef.current) {
        await roomChannelRef.current.send({
          type: 'broadcast',
          event: currentStatus === 'outgoing' ? 'cancel' : 'hangup',
          payload: { callId, fromId: user.id },
        });
      }
    }

    cleanupCall();
  }, [user, cleanupCall]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setIsMuted((prev) => {
      const next = !prev;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
      if (roomChannelRef.current && activeCallIdRef.current && user) {
        void roomChannelRef.current.send({
          type: 'broadcast',
          event: 'media-state',
          payload: {
            callId: activeCallIdRef.current,
            fromId: user.id,
            muted: next,
            cameraOff: isCameraOff,
          },
        });
      }
      return next;
    });
  }, [user, isCameraOff]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream || callTypeRef.current !== 'video') return;
    setIsCameraOff((prev) => {
      const next = !prev;
      stream.getVideoTracks().forEach((t) => {
        t.enabled = !next;
      });
      if (roomChannelRef.current && activeCallIdRef.current && user) {
        void roomChannelRef.current.send({
          type: 'broadcast',
          event: 'media-state',
          payload: {
            callId: activeCallIdRef.current,
            fromId: user.id,
            muted: isMuted,
            cameraOff: next,
          },
        });
      }
      return next;
    });
  }, [user, isMuted]);

  const value = useMemo<CallContextValue>(
    () => ({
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
      startCall,
      acceptCall,
      declineCall,
      endCall,
      toggleMute,
      toggleCamera,
    }),
    [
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
      startCall,
      acceptCall,
      declineCall,
      endCall,
      toggleMute,
      toggleCamera,
    ]
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used inside CallProvider');
  return ctx;
}
