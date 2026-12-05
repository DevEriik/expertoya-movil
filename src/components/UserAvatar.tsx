import React, { useEffect, useMemo, useState } from "react";
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";

const AVATAR_COLORS = [
  "#FF8C00",
  "#283593",
  "#0E9F6E",
  "#7E22CE",
  "#1A73E8",
  "#D97706",
  "#0F766E",
  "#DC2626",
];

function getInitials(name?: string | null): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function isRenderableUri(uri?: string | null): uri is string {
  if (typeof uri !== "string") return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  if (
    Platform.OS === "web" &&
    (trimmed.startsWith("file://") || trimmed.startsWith("blob:"))
  ) {
    return false;
  }
  return true;
}

export interface UserAvatarProps {
  uri?: string | null;
  name?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}

function UserAvatarComponent({
  uri,
  name,
  size = 48,
  style,
  textStyle,
  accessibilityLabel,
}: UserAvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = useMemo(() => getInitials(name), [name]);
  const backgroundColor = useMemo(
    () => getAvatarColor(name || "Usuario"),
    [name],
  );

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showImage = isRenderableUri(uri) && !failed;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        accessibilityLabel ?? `Avatar de ${name || "usuario"}`
      }
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: showImage ? "#E2E8F0" : backgroundColor,
        },
        style,
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri }}
          style={styles.image}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Text
          numberOfLines={1}
          style={[
            styles.initials,
            { fontSize: Math.max(10, Math.round(size * 0.4)) },
            textStyle,
          ]}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}

export const UserAvatar = React.memo(UserAvatarComponent);

export default UserAvatar;

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  initials: {
    color: "#FFFFFF",
    fontWeight: "800",
    letterSpacing: 0.5,
  },
});
