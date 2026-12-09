
import { AppAlert } from "@/context/AlertContext";
import { useState, useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { Platform } from 'react-native';
import { apiClient, API_URL } from '@/utils/api';
import { createFormDataFile } from '@/utils/fileUpload';
import { MensajeChatModel, VideoCallInvitation } from '@/types/chat';
import { setActiveChatSolicitudId } from '@/components/GlobalIncomingCallListener';
import {
  getCachedChatMessagesSync,
  readCachedChatMessages,
  writeCachedChatMessages,
} from '@/utils/chatMessageCache';
import { notifyConversationActivity } from '@/utils/chatStorage';

type ImagePickerModule = typeof import('@/utils/mediaPicker').ImagePicker;

// El selector de imágenes se carga solo al adjuntar una foto en el chat.
function loadImagePicker(): ImagePickerModule {
  return require('@/utils/mediaPicker').ImagePicker;
}

interface UseChatSocketParams {
  solicitudId: string;
  userId: string;
  token?: string | null;
}

const isUUID = (str: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

export const useChatSocket = ({ solicitudId, userId, token }: UseChatSocketParams) => {
  // La caché en memoria permite pintar el chat al instante dentro de la misma
  // sesión. Si no existe, el skeleton permanece hasta resolver la carga.
  const [initialCache] = useState<MensajeChatModel[] | null>(() =>
    getCachedChatMessagesSync(userId, solicitudId),
  );
  const [mensajes, setMensajes] = useState<MensajeChatModel[]>(
    () => initialCache ?? [],
  );
  const [cargando, setCargando] = useState<boolean>(() => initialCache === null);
  const [actualizando, setActualizando] = useState<boolean>(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [bloqueado, setBloqueado] = useState<boolean>(false);
  const [bloqueoInfo, setBloqueoInfo] = useState<{
    id?: string;
    motivo?: string;
    es_bloqueador?: boolean;
    fecha_bloqueo?: string;
  } | null>(null);
  const [estadoSolicitud, setEstadoSolicitud] = useState<string>('');
  const [subiendoFoto, setSubiendoFoto] = useState<boolean>(false);
  const [otroUsuarioEscribiendo, setOtroUsuarioEscribiendo] = useState<boolean>(false);
  const [llamadaEntrante, setLlamadaEntrante] = useState<VideoCallInvitation | null>(null);
  const [llamadaSaliente, setLlamadaSaliente] = useState<boolean>(false);
  const [salaUrlActiva, setSalaUrlActiva] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const typingSafetyTimeoutRef = useRef<any>(null);
  const typingDebounceTimeoutRef = useRef<any>(null);
  const mensajesRef = useRef<MensajeChatModel[]>(initialCache ?? []);
  const solicitudIdRef = useRef(solicitudId);

  const esSolicitudReal = isUUID(solicitudId);

  useEffect(() => {
    mensajesRef.current = mensajes;
  }, [mensajes]);

  useEffect(() => {
    solicitudIdRef.current = solicitudId;
  }, [solicitudId]);

  // Al cambiar de conversación se descarta el estado anterior antes de leer
  // caché o pedir el historial, evitando mensajes o vacíos de otro chat.
  useEffect(() => {
    const cached = getCachedChatMessagesSync(userId, solicitudId);
    const next = cached ?? [];
    mensajesRef.current = next;
    setMensajes(next);
    setCargando(cached === null);
    setActualizando(false);
    setErrorCarga(null);
  }, [solicitudId, userId]);

  const cargarHistorial = useCallback(async (options?: { mostrarCargando?: boolean }) => {
    if (!solicitudId) return;

    if (!esSolicitudReal) {
      setCargando(false);
      setActualizando(false);
      return;
    }

    const requestSolicitudId = solicitudId;
    const mostrarCargando =
      options?.mostrarCargando ?? mensajesRef.current.length === 0;

    try {
      if (mostrarCargando) {
        setCargando(true);
      } else {
        setActualizando(true);
      }
      setErrorCarga(null);

      const res = await apiClient(`/api/chat/${solicitudId}/mensajes`);
      if (solicitudIdRef.current !== requestSolicitudId) return;

      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        throw new Error(errorData?.error || 'Error al obtener mensajes');
      }

      const data = await res.json();
      if (solicitudIdRef.current !== requestSolicitudId) return;

      const { mensajes: histMensajes, bloqueado: estaBloqueado, estado_solicitud } = data;

      const formateados: MensajeChatModel[] = (histMensajes || []).map((m: MensajeChatModel) => ({
        ...m,
        status: m.leido ? 'LEIDO' : 'ENTREGADO',
      }));

      // Conservamos los envíos optimistas que todavía no llegaron al backend
      // para no hacerlos desaparecer al revalidar el historial.
      setMensajes((prev) => {
        const pendientes = prev.filter(
          (m) =>
            m.status === 'ENVIANDO' &&
            !formateados.some((hist) => hist.id === m.id),
        );
        return pendientes.length > 0 ? [...formateados, ...pendientes] : formateados;
      });
      setBloqueado(Boolean(estaBloqueado));
      if (data.bloqueo_info) {
        setBloqueoInfo(data.bloqueo_info);
      }
      setEstadoSolicitud(estado_solicitud || '');
      setErrorCarga(null);
    } catch (err: any) {
      if (solicitudIdRef.current !== requestSolicitudId) return;

      console.error('Error al cargar historial del chat:', err.message);
      setErrorCarga(
        mensajesRef.current.length === 0
          ? 'No pudimos cargar los mensajes.'
          : 'No se pudieron actualizar los mensajes.',
      );
    } finally {
      if (solicitudIdRef.current === requestSolicitudId) {
        setCargando(false);
        setActualizando(false);
      }
    }
  }, [solicitudId, esSolicitudReal]);

  useEffect(() => {
    if (!solicitudId || !token || !userId) {
      setCargando(false);
      setActualizando(false);
      return;
    }

    if (!esSolicitudReal) {
      setCargando(false);
      setActualizando(false);
      return;
    }

    // Si la caché síncrona no existe, el skeleton debe seguir visible incluso
    // cuando el efecto se re-ejecuta al hidratarse el token.
    const cachedSync = getCachedChatMessagesSync(userId, solicitudId);
    setCargando(cachedSync === null && mensajesRef.current.length === 0);
    setActualizando(false);
    setErrorCarga(null);

    let cancelled = false;

    // Apertura instantánea: los últimos mensajes guardados se pintan antes de
    // revalidar el historial en segundo plano.
    const hydrateFromCache = async () => {
      const cached = await readCachedChatMessages(userId, solicitudId);
      if (cancelled) return;

      if (cached.length > 0) {
        setMensajes((prev) => (prev.length > 0 ? prev : cached));
        setCargando(false);
        setErrorCarga(null);
      }

      await cargarHistorial({
        mostrarCargando:
          cached.length === 0 && mensajesRef.current.length === 0,
      });
    };

    void hydrateFromCache();

    const socket = io(API_URL, {
      auth: { token },
      transports: ['websocket'],
    });

    socketRef.current = socket;
    setActiveChatSolicitudId(solicitudId);

    socket.on('connect', () => {
      if (__DEV__) {
        console.log('🟢 Socket conectado a la sala de chat');
      }
      socket.emit('join_solicitud', { solicitud_id: solicitudId });
    });

    socket.on('chat_unido', (data: { solicitud_id: string; bloqueado: boolean; estado_solicitud: string; bloqueo?: any }) => {
      if (data.bloqueado) {
        setBloqueado(true);
      }
      if (data.bloqueo) {
        setBloqueoInfo(data.bloqueo);
      }
      setEstadoSolicitud(data.estado_solicitud);
    });

    socket.on('nuevo_mensaje', (nuevoMsg: MensajeChatModel & { temp_id?: string }) => {
      setMensajes((prev) => {
        if (nuevoMsg.remitente_id === userId) {
          const matchIndex = prev.findIndex(
            (m) =>
              (nuevoMsg.temp_id && m.id === nuevoMsg.temp_id) ||
              m.id === nuevoMsg.id ||
              (m.status === 'ENVIANDO' && m.contenido === nuevoMsg.contenido)
          );

          if (matchIndex !== -1) {
            const updated = [...prev];
            updated[matchIndex] = {
              id: nuevoMsg.id,
              solicitud_id: nuevoMsg.solicitud_id,
              remitente_id: nuevoMsg.remitente_id,
              contenido: nuevoMsg.contenido,
              adjunto_url: nuevoMsg.adjunto_url,
              enviado_en: nuevoMsg.enviado_en,
              leido: nuevoMsg.leido,
              status: nuevoMsg.leido ? 'LEIDO' : 'ENVIADO',
            };
            return updated;
          }

          if (prev.some((m) => m.id === nuevoMsg.id)) return prev;

          return [
            ...prev,
            {
              id: nuevoMsg.id,
              solicitud_id: nuevoMsg.solicitud_id,
              remitente_id: nuevoMsg.remitente_id,
              contenido: nuevoMsg.contenido,
              adjunto_url: nuevoMsg.adjunto_url,
              enviado_en: nuevoMsg.enviado_en,
              leido: nuevoMsg.leido,
              status: 'ENVIADO',
            },
          ];
        }

        setOtroUsuarioEscribiendo(false);
        if (typingSafetyTimeoutRef.current) clearTimeout(typingSafetyTimeoutRef.current);

        socket.emit('confirmar_entrega', {
          mensaje_id: nuevoMsg.id,
          solicitud_id: solicitudId,
        });

        socket.emit('marcar_leido', { solicitud_id: solicitudId });

        if (prev.some((m) => m.id === nuevoMsg.id)) return prev;

        return [...prev, { ...nuevoMsg, status: 'ENTREGADO' }];
      });

      if (nuevoMsg.remitente_id !== userId) {
        notifyConversationActivity({
          chatId: solicitudId,
          kind: 'read',
        });
      }

      notifyConversationActivity({
        chatId: nuevoMsg.solicitud_id || solicitudId,
        kind: 'message',
        text: nuevoMsg.contenido,
        timestamp: nuevoMsg.enviado_en,
        senderId: nuevoMsg.remitente_id,
      });
    });

    socket.on('usuario_escribiendo', (data: { solicitud_id: string; usuario_id: string }) => {
      if (data.solicitud_id === solicitudId && data.usuario_id !== userId) {
        setOtroUsuarioEscribiendo(true);
        if (typingSafetyTimeoutRef.current) clearTimeout(typingSafetyTimeoutRef.current);
        typingSafetyTimeoutRef.current = setTimeout(() => {
          setOtroUsuarioEscribiendo(false);
        }, 4000);
      }
    });

    socket.on('usuario_detuvo_escribiendo', (data: { solicitud_id: string; usuario_id: string }) => {
      if (data.solicitud_id === solicitudId && data.usuario_id !== userId) {
        setOtroUsuarioEscribiendo(false);
        if (typingSafetyTimeoutRef.current) clearTimeout(typingSafetyTimeoutRef.current);
      }
    });

    socket.on('mensaje_entregado', ({ mensaje_id }: { mensaje_id: string }) => {
      setMensajes((prev) =>
        prev.map((m) =>
          m.id === mensaje_id && m.status !== 'LEIDO'
            ? { ...m, status: 'ENTREGADO' }
            : m
        )
      );
    });

    socket.on('mensajes_leidos', ({ leido_por }: { solicitud_id: string; leido_por: string }) => {
      if (leido_por !== userId) {
        setMensajes((prev) =>
          prev.map((m) =>
            m.remitente_id === userId ? { ...m, leido: true, status: 'LEIDO' } : m
          )
        );
      }
    });

    socket.on('chat_bloqueado', (data: { solicitud_id: string; motivo: string; bloqueador_id?: string }) => {
      setBloqueado(true);
      setEstadoSolicitud('BLOQUEADO');
      setBloqueoInfo({
        motivo: data.motivo,
        es_bloqueador: data.bloqueador_id === userId,
      });
      setLlamadaSaliente(false);
      setLlamadaEntrante(null);
      setSalaUrlActiva(null);
    });

    socket.on('propuesta_actualizada', (data: { mensaje_id: string; contenido: string; nuevo_estado: string }) => {
      setMensajes((prev) =>
        prev.map((m) =>
          m.id === data.mensaje_id ? { ...m, contenido: data.contenido } : m
        )
      );
    });

    socket.on('call:invite', (invitation: VideoCallInvitation) => {
      if (!invitation?.solicitud_id || invitation.solicitud_id !== solicitudId) return;
      if (invitation.caller?.id === userId) return;
      if (invitation.recipient_id && invitation.recipient_id !== userId) return;

      if (__DEV__) {
        console.log(
          '📞 [useChatSocket] Invitación de llamada recibida:',
          invitation,
        );
      }
      setLlamadaEntrante(invitation);
    });

    socket.on('call:ringing', (data?: { solicitud_id?: string }) => {
      if (data?.solicitud_id && data.solicitud_id !== solicitudId) return;
      setLlamadaSaliente(true);
    });

    socket.on('call:accepted', (data: { solicitud_id?: string; roomUrl: string }) => {
      if (data?.solicitud_id && data.solicitud_id !== solicitudId) return;
      setLlamadaSaliente(false);
      if (data?.roomUrl) setSalaUrlActiva(data.roomUrl);
    });

    socket.on('call:rejected', (data: { solicitud_id?: string; reason?: string }) => {
      if (data?.solicitud_id && data.solicitud_id !== solicitudId) return;
      setLlamadaSaliente(false);
      setLlamadaEntrante(null);
      setSalaUrlActiva(null);
      AppAlert.alert('Llamada Rechazada', data?.reason || 'El usuario no pudo responder.');
    });

    socket.on('call:ended', (data?: { solicitud_id?: string }) => {
      if (data?.solicitud_id && data.solicitud_id !== solicitudId) return;
      setLlamadaSaliente(false);
      setLlamadaEntrante(null);
      setSalaUrlActiva(null);
    });

    socket.on('call:error', (data: { mensaje?: string }) => {
      setLlamadaSaliente(false);
      AppAlert.alert('Videollamada', data.mensaje || 'Error al iniciar videollamada.');
    });

    socket.on('error_chat', (err: { mensaje: string }) => {
      console.warn('Socket error_chat:', err.mensaje);
    });

    return () => {
      cancelled = true;
      setActiveChatSolicitudId(null);
      if (typingSafetyTimeoutRef.current) clearTimeout(typingSafetyTimeoutRef.current);
      if (typingDebounceTimeoutRef.current) clearTimeout(typingDebounceTimeoutRef.current);
      socket.disconnect();
    };
  }, [solicitudId, token, userId, esSolicitudReal, cargarHistorial]);

  // Persistimos solo los últimos mensajes de forma diferida para no escribir
  // en cada actualización de estado del socket.
  useEffect(() => {
    if (!esSolicitudReal || !userId || !solicitudId) return;

    const timeout = setTimeout(() => {
      void writeCachedChatMessages(userId, solicitudId, mensajes);
    }, 400);

    return () => clearTimeout(timeout);
  }, [mensajes, userId, solicitudId, esSolicitudReal]);

  const notificarEscribiendo = useCallback(() => {
    if (!socketRef.current || bloqueado || !esSolicitudReal) return;

    socketRef.current.emit('escribiendo', { solicitud_id: solicitudId });

    if (typingDebounceTimeoutRef.current) clearTimeout(typingDebounceTimeoutRef.current);
    typingDebounceTimeoutRef.current = setTimeout(() => {
      if (socketRef.current?.connected) {
        socketRef.current.emit('detener_escribiendo', { solicitud_id: solicitudId });
      }
    }, 2500);
  }, [solicitudId, bloqueado, esSolicitudReal]);

  const notificarDetuvoEscribiendo = useCallback(() => {
    if (typingDebounceTimeoutRef.current) clearTimeout(typingDebounceTimeoutRef.current);
    if (socketRef.current?.connected && esSolicitudReal) {
      socketRef.current.emit('detener_escribiendo', { solicitud_id: solicitudId });
    }
  }, [solicitudId, esSolicitudReal]);

  const enviarMensaje = (texto: string) => {
    if (bloqueado) {
      AppAlert.alert('Chat Cerrado', 'No se pueden enviar mensajes en este estado.');
      return;
    }

    if (!texto.trim()) return;

    const tempId = `temp-${Date.now()}`;
    const nuevoMensajeLocal: MensajeChatModel = {
      id: tempId,
      solicitud_id: solicitudId,
      remitente_id: userId,
      contenido: texto.trim(),
      adjunto_url: null,
      enviado_en: new Date().toISOString(),
      leido: false,
      status: esSolicitudReal ? 'ENVIANDO' : 'ENVIADO',
    };

    setMensajes((prev) => [...prev, nuevoMensajeLocal]);

    if (!esSolicitudReal || !socketRef.current) return;

    socketRef.current.emit(
      'enviar_mensaje',
      {
        solicitud_id: solicitudId,
        contenido: texto.trim(),
        temp_id: tempId,
      },
      (ack: any) => {
        if (ack?.error) {
          AppAlert.alert('Error', ack.error);
          setMensajes((prev) => prev.filter((m) => m.id !== tempId));
        } else if (ack?.status === 'ENVIADO') {
          setMensajes((prev) =>
            prev.map((m) =>
              m.id === tempId ? { ...ack.mensaje, status: 'ENVIADO' } : m
            )
          );
        }
      }
    );
  };

  const seleccionarYSubirFoto = async () => {
    if (bloqueado) {
      AppAlert.alert('Chat Cerrado', 'No se pueden adjuntar imágenes.');
      return;
    }

    try {
      const ImagePicker = loadImagePicker();
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        AppAlert.alert('Permiso requerido', 'Se requiere acceso al carrete de fotos.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });

      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];

      if (!esSolicitudReal) {
        const nuevoMsg: MensajeChatModel = {
          id: `temp-${Date.now()}`,
          solicitud_id: solicitudId,
          remitente_id: userId,
          contenido: '📷 Fotografía adjunta',
          adjunto_url: asset.uri,
          enviado_en: new Date().toISOString(),
          leido: false,
          status: 'ENVIADO',
        };
        setMensajes((prev) => [...prev, nuevoMsg]);
        return;
      }

      setSubiendoFoto(true);

      const filename = asset.uri.split('/').pop() || 'adjunto.jpg';
      const match = /\.(\w+)$/.exec(filename);
      const mimeType = match ? `image/${match[1]}` : 'image/jpeg';

      const filePart = await createFormDataFile(asset.uri, filename, mimeType);
      const formData = new FormData();
      if (Platform.OS === 'web') {
        formData.append('foto', filePart, filename);
      } else {
        formData.append('foto', filePart as any);
      }

      const response = await apiClient(`/api/chat/${solicitudId}/adjunto`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Error al subir la imagen');
      }

      const data = await response.json();
      const { adjunto_url } = data;

      const tempId = `temp-${Date.now()}`;
      const mensajeOptimista: MensajeChatModel = {
        id: tempId,
        solicitud_id: solicitudId,
        remitente_id: userId,
        contenido: '📷 Fotografía adjunta',
        adjunto_url,
        enviado_en: new Date().toISOString(),
        leido: false,
        status: 'ENVIANDO',
      };
      setMensajes((prev) => [...prev, mensajeOptimista]);

      if (socketRef.current?.connected) {
        socketRef.current.emit(
          'enviar_mensaje',
          {
            solicitud_id: solicitudId,
            contenido: '📷 Fotografía adjunta',
            adjunto_url,
            temp_id: tempId,
          },
          (ack: any) => {
            if (ack?.error) {
              AppAlert.alert('Error', ack.error);
              setMensajes((prev) => prev.filter((m) => m.id !== tempId));
            } else if (ack?.status === 'ENVIADO' || ack?.status === 'ok') {
              const realMsg = ack.mensaje || ack;
              setMensajes((prev) =>
                prev.map((m) =>
                  m.id === tempId ? { ...m, id: realMsg.id || m.id, status: 'ENVIADO' } : m
                )
              );
            }
          }
        );
      }
    } catch (err: any) {
      console.error('Error al subir adjunto:', err.message);
      AppAlert.alert('Error', err.message || 'No se pudo subir la fotografía.');
    } finally {
      setSubiendoFoto(false);
    }
  };

  const responderPropuesta = useCallback(
    async (
      mensajeId: string,
      nuevoEstado: 'ACEPTADA' | 'REPROGRAMAR',
      respuestaTexto?: string
    ) => {
      if (!mensajeId || bloqueado) return;

      if (socketRef.current?.connected) {
        socketRef.current.emit('responder_propuesta', {
          solicitud_id: solicitudId,
          mensaje_id: mensajeId,
          nuevo_estado: nuevoEstado,
          respuesta_texto: respuestaTexto,
        });
      }

      try {
        const res = await apiClient(`/api/chat/${solicitudId}/propuesta/${mensajeId}`, {
          method: 'PUT',
          body: JSON.stringify({
            nuevo_estado: nuevoEstado,
            respuesta_texto: respuestaTexto,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.mensaje_actualizado?.contenido) {
            setMensajes((prev) =>
              prev.map((m) =>
                m.id === mensajeId
                  ? { ...m, contenido: data.mensaje_actualizado.contenido }
                  : m
              )
            );
          }
        }
      } catch (err: any) {
        console.warn('Error en fallback REST de responderPropuesta:', err?.message);
      }
    },
    [solicitudId, bloqueado]
  );

  const subirNotaAudio = async (audioUriOrBlob: any, durationSeconds?: number) => {
    if (bloqueado) return;
    try {
      setSubiendoFoto(true);

      const durStr = durationSeconds ? ` (${Math.floor(durationSeconds / 60)}:${String(Math.floor(durationSeconds % 60)).padStart(2, '0')})` : '';
      const msgLabel = `🎤 Mensaje de voz${durStr}`;

      if (!esSolicitudReal) {
        let localAudioUrl = '';
        if (Platform.OS === 'web' && audioUriOrBlob instanceof Blob) {
          localAudioUrl = URL.createObjectURL(audioUriOrBlob);
        } else if (typeof audioUriOrBlob === 'string') {
          localAudioUrl = audioUriOrBlob;
        } else if (audioUriOrBlob?.uri) {
          localAudioUrl = audioUriOrBlob.uri;
        }

        const nuevoMsg: MensajeChatModel = {
          id: `temp-${Date.now()}`,
          solicitud_id: solicitudId,
          remitente_id: userId,
          contenido: msgLabel,
          adjunto_url: localAudioUrl || null,
          enviado_en: new Date().toISOString(),
          leido: false,
          status: 'ENVIADO',
        };
        setMensajes((prev) => [...prev, nuevoMsg]);
        return;
      }

      const filename = typeof audioUriOrBlob === 'string' ? audioUriOrBlob.split('/').pop() || 'audio-nota.m4a' : 'audio-nota.m4a';
      const mimeType = Platform.OS === 'web' ? 'audio/webm' : 'audio/m4a';

      const audioPart = await createFormDataFile(audioUriOrBlob, filename, mimeType);
      const formData = new FormData();
      if (Platform.OS === 'web') {
        formData.append('audio', audioPart, filename);
      } else {
        formData.append('audio', audioPart as any);
      }

      const response = await apiClient(`/api/chat/${solicitudId}/adjunto`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Error al subir la nota de voz');
      }

      const data = await response.json();
      const { adjunto_url } = data;

      const tempId = `temp-${Date.now()}`;
      const mensajeOptimista: MensajeChatModel = {
        id: tempId,
        solicitud_id: solicitudId,
        remitente_id: userId,
        contenido: msgLabel,
        adjunto_url,
        enviado_en: new Date().toISOString(),
        leido: false,
        status: 'ENVIANDO',
      };
      setMensajes((prev) => [...prev, mensajeOptimista]);

      if (socketRef.current?.connected) {
        socketRef.current.emit(
          'enviar_mensaje',
          {
            solicitud_id: solicitudId,
            contenido: msgLabel,
            adjunto_url,
            temp_id: tempId,
          },
          (ack: any) => {
            if (ack?.error) {
              AppAlert.alert('Error', ack.error);
              setMensajes((prev) => prev.filter((m) => m.id !== tempId));
            } else if (ack?.status === 'ENVIADO' || ack?.status === 'ok') {
              const realMsg = ack.mensaje || ack;
              setMensajes((prev) =>
                prev.map((m) =>
                  m.id === tempId ? { ...m, id: realMsg.id || m.id, status: 'ENVIADO' } : m
                )
              );
            }
          }
        );
      }
    } catch (err: any) {
      console.error('Error al subir nota de audio:', err?.message);
      AppAlert.alert('Error', err?.message || 'No se pudo enviar la nota de audio.');
    } finally {
      setSubiendoFoto(false);
    }
  };

  const iniciarVideollamada = useCallback(() => {
    if (bloqueado) {
      AppAlert.alert(
        'Chat Cerrado',
        'No es posible iniciar videollamada porque la conversación está cerrada.'
      );
      return;
    }
    if (!socketRef.current || !esSolicitudReal) return;
    setLlamadaSaliente(true);
    socketRef.current.emit(
      'call:invite',
      { solicitud_id: solicitudId },
      (res: any) => {
        if (res?.error) {
          setLlamadaSaliente(false);
          AppAlert.alert('Videollamada', res.error);
        }
      }
    );
  }, [bloqueado, esSolicitudReal, solicitudId]);

  const aceptarVideollamada = useCallback((invitation: VideoCallInvitation) => {
    if (!socketRef.current) return;
    socketRef.current.emit('call:accept', { solicitud_id: invitation.solicitud_id });
    setSalaUrlActiva(invitation.roomUrl);
    setLlamadaEntrante(null);
  }, []);

  const rechazarVideollamada = useCallback((invitation: VideoCallInvitation, reason?: string) => {
    if (!socketRef.current) return;
    socketRef.current.emit('call:reject', {
      solicitud_id: invitation.solicitud_id,
      reason: reason || 'Llamada rechazada por el usuario',
    });
    setLlamadaEntrante(null);
  }, []);

  const cancelarLlamadaSaliente = useCallback(() => {
    if (socketRef.current && esSolicitudReal) {
      socketRef.current.emit('call:end', { solicitud_id: solicitudId });
    }
    setLlamadaSaliente(false);
    setSalaUrlActiva(null);
  }, [esSolicitudReal, solicitudId]);

  return {
    llamadaEntrante,
    llamadaSaliente,
    salaUrlActiva,
    iniciarVideollamada,
    aceptarVideollamada,
    rechazarVideollamada,
    cancelarLlamadaSaliente,
    setLlamadaEntrante,
    setSalaUrlActiva,
    mensajes,
    cargando,
    actualizando,
    errorCarga,
    bloqueado,
    bloqueoInfo,
    estadoSolicitud,
    subiendoFoto,
    otroUsuarioEscribiendo,
    notificarEscribiendo,
    notificarDetuvoEscribiendo,
    enviarMensaje,
    seleccionarYSubirFoto,
    subirNotaAudio,
    responderPropuesta,
    recargarHistorial: cargarHistorial,
  };
};
