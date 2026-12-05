import { Ionicons } from "@/components/ui/VectorIcons";
import { SkeletonBlock, SkeletonPulse } from "@/components/ui/Skeleton";
import type { AppThemePalette } from "@/constants/theme";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

interface ThemeProps {
  colors: AppThemePalette;
  isDark: boolean;
}

interface ConversationListSkeletonProps extends ThemeProps {
  rows?: number;
}

/**
 * Replica la geometría de ChatRow para que el paso de skeleton a contenido
 * real no produzca saltos de layout.
 */
export function ConversationListSkeleton({
  colors,
  isDark,
  rows = 5,
}: ConversationListSkeletonProps) {
  const cardBorder = isDark ? "#374151" : "#F1F5F9";

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Cargando conversaciones"
    >
      <SkeletonPulse>
        {Array.from({ length: rows }).map((_, index) => (
          <View
            key={`conversation-skeleton-${index}`}
            style={[
              styles.conversationCard,
              {
                backgroundColor: colors.backgroundElement,
                borderColor: cardBorder,
              },
            ]}
          >
            <SkeletonBlock
              color={colors.backgroundSelected}
              width={52}
              height={52}
              borderRadius={26}
              style={styles.conversationAvatar}
            />

            <View style={styles.conversationContent}>
              <View style={styles.conversationTopRow}>
                <SkeletonBlock
                  color={colors.backgroundSelected}
                  width="58%"
                  height={14}
                />
                <SkeletonBlock
                  color={colors.backgroundSelected}
                  width={44}
                  height={12}
                />
              </View>

              <View style={styles.conversationBottomRow}>
                <SkeletonBlock
                  color={colors.backgroundSelected}
                  width="78%"
                  height={12}
                />
                <SkeletonBlock
                  color={colors.backgroundSelected}
                  width={78}
                  height={22}
                  borderRadius={11}
                />
              </View>
            </View>
          </View>
        ))}
      </SkeletonPulse>
    </View>
  );
}

interface MessageThreadSkeletonProps extends ThemeProps {
  rows?: number;
}

const THREAD_ROWS = [
  { own: false, width: "64%", lines: ["100%", "72%"] },
  { own: true, width: "52%", lines: ["100%"] },
  { own: false, width: "78%", lines: ["100%", "88%", "54%"] },
  { own: true, width: "42%", lines: ["86%"] },
  { own: false, width: "58%", lines: ["100%", "64%"] },
  { own: true, width: "70%", lines: ["100%", "78%"] },
  { own: false, width: "48%", lines: ["90%"] },
] as const;

/**
 * Burbujas placeholder con la misma alineación, radios y colores que los
 * mensajes reales de ActiveConversation.
 */
export function MessageThreadSkeleton({
  colors,
  isDark,
  rows = THREAD_ROWS.length,
}: MessageThreadSkeletonProps) {
  const otherBubbleBorder = isDark ? "#374151" : "#F1F5F9";
  const ownBubbleColor = isDark
    ? "rgba(255, 183, 77, 0.22)"
    : "rgba(255, 140, 0, 0.18)";
  const ownLineColor = isDark
    ? "rgba(255, 255, 255, 0.32)"
    : "rgba(255, 255, 255, 0.55)";

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Cargando mensajes"
      style={styles.threadContainer}
    >
      <SkeletonPulse style={styles.threadPulse}>
        {Array.from({ length: rows }).map((_, index) => {
          const row = THREAD_ROWS[index % THREAD_ROWS.length];

          return (
            <View
              key={`message-skeleton-${index}`}
              style={[
                styles.messageRow,
                row.own ? styles.messageRowRight : styles.messageRowLeft,
              ]}
            >
              {!row.own && (
                <SkeletonBlock
                  color={colors.backgroundSelected}
                  width={30}
                  height={30}
                  borderRadius={15}
                  style={styles.messageAvatar}
                />
              )}

              <View
                style={[
                  styles.bubble,
                  row.own
                    ? [
                        styles.bubbleOwn,
                        { backgroundColor: ownBubbleColor },
                      ]
                    : [
                        styles.bubbleOther,
                        {
                          backgroundColor: colors.backgroundElement,
                          borderColor: otherBubbleBorder,
                        },
                      ],
                  { width: row.width },
                ]}
              >
                {row.lines.map((lineWidth, lineIndex) => (
                  <SkeletonBlock
                    key={`message-line-${index}-${lineIndex}`}
                    color={
                      row.own ? ownLineColor : colors.backgroundSelected
                    }
                    width={lineWidth}
                    height={11}
                    style={lineIndex > 0 ? styles.bubbleLineSpacing : undefined}
                  />
                ))}

                <View style={styles.bubbleFooter}>
                  <SkeletonBlock
                    color={
                      row.own ? ownLineColor : colors.backgroundSelected
                    }
                    width={32}
                    height={9}
                  />
                </View>
              </View>
            </View>
          );
        })}
      </SkeletonPulse>
    </View>
  );
}

interface ChatErrorStateProps extends ThemeProps {
  icon: IoniconName;
  title: string;
  subtitle: string;
  onRetry?: () => void;
}

function ChatErrorState({
  colors,
  isDark,
  icon,
  title,
  subtitle,
  onRetry,
}: ChatErrorStateProps) {
  return (
    <View style={styles.errorStateCard}>
      <View
        style={[
          styles.errorIconCircle,
          {
            backgroundColor: isDark
              ? "rgba(255, 183, 77, 0.12)"
              : "rgba(255, 140, 0, 0.12)",
          },
        ]}
      >
        <Ionicons name={icon} size={42} color="#FF8C00" />
      </View>

      <Text style={[styles.errorTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.errorSubtitle, { color: colors.textSecondary }]}>
        {subtitle}
      </Text>

      {onRetry && (
        <TouchableOpacity
          style={styles.retryButton}
          onPress={onRetry}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Reintentar carga"
        >
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.retryButtonText}>Reintentar</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function ChatListErrorState({
  colors,
  isDark,
  onRetry,
}: ThemeProps & { onRetry?: () => void }) {
  return (
    <ChatErrorState
      colors={colors}
      isDark={isDark}
      icon="cloud-offline-outline"
      title="No pudimos cargar tus conversaciones"
      subtitle="Revisá tu conexión e intentá de nuevo."
      onRetry={onRetry}
    />
  );
}

export function ChatMessagesErrorState({
  colors,
  isDark,
  onRetry,
}: ThemeProps & { onRetry?: () => void }) {
  return (
    <ChatErrorState
      colors={colors}
      isDark={isDark}
      icon="chatbubble-ellipses-outline"
      title="No pudimos cargar los mensajes"
      subtitle="Revisá tu conexión e intentá de nuevo."
      onRetry={onRetry}
    />
  );
}

const styles = StyleSheet.create({
  conversationCard: {
    flexDirection: "row",
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
  },
  conversationAvatar: {
    marginRight: 14,
  },
  conversationContent: {
    flex: 1,
    justifyContent: "center",
  },
  conversationTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  conversationBottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  threadContainer: {
    flex: 1,
  },
  threadPulse: {
    flex: 1,
    justifyContent: "flex-end",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  messageRow: {
    flexDirection: "row",
    marginVertical: 6,
    alignItems: "flex-end",
  },
  messageRowLeft: {
    justifyContent: "flex-start",
    marginRight: 48,
  },
  messageRowRight: {
    justifyContent: "flex-end",
    marginLeft: 48,
  },
  messageAvatar: {
    marginRight: 8,
    marginBottom: 2,
  },
  bubble: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    maxWidth: "85%",
  },
  bubbleOther: {
    borderBottomLeftRadius: 4,
    borderWidth: 1,
  },
  bubbleOwn: {
    borderBottomRightRadius: 4,
  },
  bubbleLineSpacing: {
    marginTop: 8,
  },
  bubbleFooter: {
    alignItems: "flex-end",
    marginTop: 8,
  },
  errorStateCard: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 50,
    paddingHorizontal: 24,
  },
  errorIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  errorTitle: {
    fontSize: 19,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  errorSubtitle: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 21,
    marginBottom: 24,
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FF8C00",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14.5,
  },
});
