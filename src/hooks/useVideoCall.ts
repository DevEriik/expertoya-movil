import { useState, useEffect, useRef, useCallback } from 'react';
import { AppState, AppStateStatus, Platform, PermissionsAndroid } from 'react-native';

let DailyCache: any;

// Se resuelve únicamente cuando la llamada se inicia (no al importar el hook).
function getDaily(): any {
  if (Platform.OS === 'web') return null;
  if (DailyCache !== undefined) return DailyCache;
  try {
    DailyCache =
      require('@daily-co/react-native-daily-js').default ||
      require('@daily-co/react-native-daily-js');
  } catch (e) {
    DailyCache = null;
    console.warn('[useVideoCall] @daily-co/react-native-daily-js no está instalado o no se encuentra en Expo Go.');
  }
  return DailyCache;
}

export type NetworkQuality = 'good' | 'low';
export type CallState = 'joining' | 'connected' | 'error' | 'disconnected';

interface UseVideoCallParams {
  roomUrl: string;
  token?: string | null;
  userName?: string;
  userRole?: 'cliente' | 'profesional';
  chatStatus?: string;
  onCallEnd?: (reason?: string) => void;
}

function getTrackKey(track: any): string | null {
  return (
    track?.persistentTrack?.id ??
    track?.track?.id ??
    track?.id ??
    null
  );
}

function getParticipantKey(participant: any): string {
  if (!participant) return 'null';
  return [
    participant.session_id ?? participant.id ?? '',
    getTrackKey(participant.tracks?.audio),
    participant.tracks?.audio?.state ?? '',
    getTrackKey(participant.tracks?.video),
    participant.tracks?.video?.state ?? '',
  ].join('|');
}

export function useVideoCall({
  roomUrl,
  token,
  userName = 'Usuario ExpertoYa',
  userRole = 'cliente',
  chatStatus = 'active',
  onCallEnd,
}: UseVideoCallParams) {
  const [callState, setCallState] = useState<CallState>('joining');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const [networkQuality, setNetworkQuality] = useState<NetworkQuality>('good');
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');

  const [localParticipant, setLocalParticipant] = useState<any>(null);
  const [remoteParticipant, setRemoteParticipant] = useState<any>(null);

  const callObjectRef = useRef<any>(null);
  const disconnectTimerRef = useRef<any>(null);
  const isHangingUpRef = useRef(false);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const isChatActive = chatStatus === 'active';
  const onCallEndRef = useRef(onCallEnd);
  useEffect(() => {
    onCallEndRef.current = onCallEnd;
  }, [onCallEnd]);

  /**
   * Limpieza exhaustiva de la llamada y liberación de recursos de hardware
   */
  const cleanupCall = useCallback(async () => {
    if (disconnectTimerRef.current) {
      clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }

    const Daily = DailyCache;
    const callInstance = callObjectRef.current || (Daily && typeof Daily.getCallInstance === 'function' ? Daily.getCallInstance() : null);

    if (callInstance) {
      try {
        if (typeof callInstance.leave === 'function') {
          await callInstance.leave();
        }
        if (typeof callInstance.destroy === 'function') {
          await callInstance.destroy();
        }
      } catch (e) {
        console.warn('[useVideoCall] Error al liberar instancia Daily:', e);
      }
      callObjectRef.current = null;
    }

    setLocalParticipant(null);
    setRemoteParticipant(null);
    setCallState('disconnected');
  }, []);

  /**
   * Actualiza el estado local de los participantes a partir del callObject
   */
  const syncParticipants = useCallback((call: any) => {
    if (!call || typeof call.participants !== 'function') return;

    try {
      const participants = call.participants();
      if (!participants) return;

      const local = participants.local ?? null;
      setLocalParticipant((prev: any) =>
        getParticipantKey(prev) === getParticipantKey(local) ? prev : local,
      );

      const remotes = Object.values(participants).filter((p: any) => !p.local);
      const remote = remotes.length > 0 ? remotes[0] : null;
      // Evita re-renders (y recreación del MediaStream) cuando Daily emite
      // participant-updated sin cambios reales en los tracks.
      setRemoteParticipant((prev: any) =>
        getParticipantKey(prev) === getParticipantKey(remote) ? prev : remote,
      );
    } catch (err) {
      console.warn('[useVideoCall] Error al sincronizar participantes:', err);
    }
  }, []);

  /**
   * Conmutar micrófono (Mute / Unmute)
   */
  const toggleAudio = useCallback(() => {
    const next = !isAudioMuted;
    const call = callObjectRef.current;
    if (call && typeof call.setLocalAudio === 'function') {
      try {
        call.setLocalAudio(!next);
      } catch (err) {
        console.warn('[useVideoCall] Error toggling audio:', err);
      }
    }
    setIsAudioMuted(next);
  }, [isAudioMuted]);

  /**
   * Conmutar cámara (Activar / Pausar video)
   */
  const toggleVideo = useCallback(() => {
    const next = !isVideoMuted;
    const call = callObjectRef.current;
    if (call && typeof call.setLocalVideo === 'function') {
      try {
        call.setLocalVideo(!next);
      } catch (err) {
        console.warn('[useVideoCall] Error toggling video:', err);
      }
    }
    setIsVideoMuted(next);
  }, [isVideoMuted]);

  /**
   * Alternar entre cámara frontal y trasera usando cycleCamera() de react-native-daily-js
   */
  const toggleCameraFacing = useCallback(async () => {
    const call = callObjectRef.current;
    const targetFacing = cameraFacing === 'user' ? 'environment' : 'user';

    if (call && typeof call.cycleCamera === 'function') {
      try {
        await call.cycleCamera();
        setCameraFacing(targetFacing);
      } catch (err) {
        console.warn('[useVideoCall] Error al ciclar cámara con cycleCamera():', err);
      }
    } else {
      setCameraFacing(targetFacing);
    }
  }, [cameraFacing]);

  /**
   * Cortar llamada activamente
   */
  const handleHangUp = useCallback(async () => {
    isHangingUpRef.current = true;
    await cleanupCall();
    if (onCallEndRef.current) {
      onCallEndRef.current('Llamada finalizada por el usuario');
    }
  }, [cleanupCall]);

  useEffect(() => {
    if (!isChatActive) return;

    if (!roomUrl) {
      setErrorMessage('URL de sala no proporcionada.');
      setCallState('error');
      return;
    }

    let cancelled = false;

    const initCall = async () => {
      if (Platform.OS === 'android') {
        try {
          const statuses = await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.CAMERA,
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          ]);
          const camOk = statuses[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED;
          const micOk = statuses[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
          if (!camOk || !micOk) {
            if (!cancelled) {
              setErrorMessage('Se requieren permisos de cámara y micrófono para la videollamada.');
              setCallState('error');
            }
            return;
          }
        } catch (err) {
          console.warn('[useVideoCall] Error ejecutando PermissionsAndroid:', err);
        }
      }

      if (cancelled) return;

      const Daily = getDaily();
      if (!Daily) {
        console.warn('[useVideoCall] @daily-co/react-native-daily-js no disponible.');
        setCallState('connected');
        return;
      }

      let call = typeof Daily.getCallInstance === 'function' ? Daily.getCallInstance() : null;

      if (!call) {
        try {
          call = Daily.createCallObject({
            dailyConfig: {
              useDevicePreferenceStorage: false,
            },
          });
        } catch (createErr) {
          console.warn('[useVideoCall] Daily call object ya instanciado:', createErr);
          call = Daily.getCallInstance();
        }
      }

      if (cancelled || !call || typeof call.on !== 'function') {
        if (!cancelled && call && typeof call.on !== 'function') {
          setCallState('connected');
        }
        return;
      }
      callObjectRef.current = call;

      call.on('joined-meeting', () => {
        if (Platform.OS !== 'web' && typeof call.setNativeInCallAudioMode === 'function') {
          try {
            call.setNativeInCallAudioMode('video');
          } catch {}
        }
        if (Platform.OS === 'android' && typeof call.setAudioDevice === 'function') {
          try {
            Promise.resolve(call.setAudioDevice('SPEAKER_PHONE')).catch(() => {});
          } catch {}
        }
        if (typeof call.setLocalAudio === 'function') {
          try {
            call.setLocalAudio(true);
          } catch {}
        }
        if (typeof call.setLocalVideo === 'function') {
          try {
            call.setLocalVideo(true);
          } catch {}
        }
        setCallState('connected');
        setErrorMessage(null);
        syncParticipants(call);
      });

      call.on('participant-joined', (evt: any) => {
        if (Platform.OS === 'android' && typeof call.setAudioDevice === 'function') {
          try {
            Promise.resolve(call.setAudioDevice('SPEAKER_PHONE')).catch(() => {});
          } catch {}
        }
        setRemoteParticipant(evt.participant);
        syncParticipants(call);
      });

      call.on('participant-updated', () => {
        syncParticipants(call);
      });

      call.on('track-started', () => {
        syncParticipants(call);
      });

      call.on('track-stopped', () => {
        syncParticipants(call);
      });

      call.on('participant-left', () => {
        setRemoteParticipant(null);
        syncParticipants(call);
        handleHangUp();
      });

      call.on('network-connection', (evt: any) => {
        if (evt?.event === 'interrupted') {
          setNetworkQuality('low');
          if (!disconnectTimerRef.current) {
            disconnectTimerRef.current = setTimeout(() => {
              console.warn('[useVideoCall] Corte por señal interrumpida prolongada');
              handleHangUp();
            }, 15000);
          }
        } else {
          setNetworkQuality('good');
          if (disconnectTimerRef.current) {
            clearTimeout(disconnectTimerRef.current);
            disconnectTimerRef.current = null;
          }
        }
      });

      call.on('left-meeting', () => {
        if (isHangingUpRef.current) {
          cleanupCall();
          if (onCallEndRef.current) onCallEndRef.current('left-meeting');
        }
      });

      call.on('error', (evt: any) => {
        console.error('[useVideoCall] Error en Daily:', evt);
        const rawMsg = evt?.errorMsg || evt?.error?.msg || '';
        let msg = 'Error de conexión multimedia.';
        if (rawMsg.includes('payment-method') || evt?.errorMsg === 'account-missing-payment-method') {
          msg = 'Daily.co requiere registrar una tarjeta en dashboard.daily.co/billing para activar la cuenta (10.000 min/mes gratis).';
        } else if (evt?.error?.type === 'no-room' || rawMsg.includes('does not exist')) {
          msg = 'La sala Daily.co no existe o expiró.';
        } else if (rawMsg) {
          msg = rawMsg;
        }
        setErrorMessage(msg);
        setCallState('error');
      });

      if (Platform.OS !== 'web' && typeof call.setNativeInCallAudioMode === 'function') {
        try {
          call.setNativeInCallAudioMode('video');
        } catch (e) {
          console.warn('[useVideoCall] Error configurando modo audio nativo:', e);
        }
      }

      const joinOptions: any = {
        url: roomUrl,
        userName: userName || 'Usuario ExpertoYa',
        audioSource: true,
        videoSource: true,
        startAudioOff: false,
        startVideoOff: false,
        subscribeToTracksAutomatically: true,
      };

      call.join(joinOptions).catch((err: any) => {
        console.warn('[useVideoCall] Error al unirse a la sala:', err);
        setErrorMessage('No se pudo establecer conexión con la sala de diagnóstico.');
        setCallState('error');
      });
    };

    void initCall();

    return () => {
      cancelled = true;
      cleanupCall();
    };
  }, [roomUrl, token, userName, isChatActive, cleanupCall, syncParticipants, handleHangUp]);

  const backgroundTimerRef = useRef<any>(null);

  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (Platform.OS === 'web') return;

      if (nextAppState === 'active') {
        if (backgroundTimerRef.current) {
          clearTimeout(backgroundTimerRef.current);
          backgroundTimerRef.current = null;
          if (__DEV__) {
            console.log(
              '[useVideoCall] App volvió a primer plano, cancelando corte.',
            );
          }
        }
      } else if (
        appStateRef.current === 'active' &&
        nextAppState === 'background' &&
        !isHangingUpRef.current
      ) {
        if (__DEV__) {
          console.log(
            '[useVideoCall] App en background -> Iniciando temporizador de corte (10s)',
          );
        }
        if (backgroundTimerRef.current) clearTimeout(backgroundTimerRef.current);
        backgroundTimerRef.current = setTimeout(() => {
          if (__DEV__) {
            console.log(
              '[useVideoCall] Tiempo en background excedido -> Ejecutando teardown automático',
            );
          }
          handleHangUp();
        }, 10000);
      }
      appStateRef.current = nextAppState;
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      if (backgroundTimerRef.current) clearTimeout(backgroundTimerRef.current);
      subscription.remove();
    };
  }, [handleHangUp]);

  return {
    callState,
    errorMessage,
    isAudioMuted,
    isVideoMuted,
    networkQuality,
    cameraFacing,
    localParticipant,
    remoteParticipant,
    toggleAudio,
    toggleVideo,
    toggleCameraFacing,
    handleHangUp,
    callObject: callObjectRef.current,
  };
}

