import React, { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { IncomingCallModal } from '@/components/chat/IncomingCallModal';
import { useAuth } from '@/context/AuthContext';
import type { VideoCallInvitation } from '@/types/chat';
import { API_URL } from '@/utils/api';

let activeChatSolicitudId: string | null = null;
export function setActiveChatSolicitudId(id: string | null): void {
  activeChatSolicitudId = id;
}

interface GlobalIncomingCallListenerProps {
  currentRouteName?: string;
  onAcceptCall: (params: {
    solicitudId: string;
    roomUrl: string;
    otherName?: string;
    otherAvatar?: string | null;
    role: string;
  }) => void;
}

export const GlobalIncomingCallListener: React.FC<GlobalIncomingCallListenerProps> = ({
  currentRouteName,
  onAcceptCall,
}) => {
  const { usuario, token } = useAuth();
  const [incomingCall, setIncomingCall] = useState<VideoCallInvitation | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const currentRouteRef = useRef<string | undefined>(currentRouteName);

  useEffect(() => {
    currentRouteRef.current = currentRouteName;
  }, [currentRouteName]);

  useEffect(() => {
    if (Platform.OS === 'web' || !usuario?.id || !token) {
      setIncomingCall(null);
      return;
    }

    const socket = io(API_URL, {
      auth: { token },
      transports: ['websocket'],
    });
    socketRef.current = socket;

    socket.on('call:invite', (invitation: VideoCallInvitation) => {
      if (!invitation?.solicitud_id || !invitation?.roomUrl) return;
      if (invitation.caller?.id === usuario.id) return;
      if (invitation.recipient_id && invitation.recipient_id !== usuario.id) return;

      // Si ya está en la pantalla de llamada o dentro del chat de esa solicitud, ese flujo lo maneja
      if (currentRouteRef.current === 'call/[id]') return;
      if (activeChatSolicitudId === invitation.solicitud_id) return;

      setIncomingCall(invitation);
    });

    socket.on('call:ended', (data: { solicitud_id?: string }) => {
      setIncomingCall((prev) =>
        prev && (!data?.solicitud_id || prev.solicitud_id === data.solicitud_id)
          ? null
          : prev,
      );
    });

    socket.on('call:rejected', (data?: { solicitud_id?: string }) => {
      setIncomingCall((prev) =>
        prev && (!data?.solicitud_id || prev.solicitud_id === data.solicitud_id)
          ? null
          : prev,
      );
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [usuario?.id, token]);

  const handleAccept = (invitation: VideoCallInvitation) => {
    socketRef.current?.emit('call:accept', {
      solicitud_id: invitation.solicitud_id,
    });
    setIncomingCall(null);
    onAcceptCall({
      solicitudId: invitation.solicitud_id,
      roomUrl: invitation.roomUrl,
      otherName: invitation.caller?.name,
      otherAvatar: invitation.caller?.avatar ?? null,
      role: usuario?.rol || 'cliente',
    });
  };

  const handleReject = (invitation: VideoCallInvitation) => {
    socketRef.current?.emit('call:reject', {
      solicitud_id: invitation.solicitud_id,
      reason: 'Llamada rechazada por el usuario',
    });
    setIncomingCall(null);
  };

  return (
    <IncomingCallModal
      visible={!!incomingCall}
      invitation={incomingCall}
      onAccept={handleAccept}
      onReject={handleReject}
    />
  );
};
