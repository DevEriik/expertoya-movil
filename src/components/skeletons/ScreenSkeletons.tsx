import type { AppThemePalette } from "@/constants/theme";
import {
  SkeletonBlock,
  SkeletonCardShell,
  SkeletonCircle,
  SkeletonPulse,
  SkeletonText,
  useReducedMotion,
} from "@/components/ui/Skeleton";
import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

export interface SkeletonThemeProps {
  colors: AppThemePalette;
  isDark: boolean;
  highContrast?: boolean;
}

interface SkeletonSurface {
  block: string;
  surface: string;
  border: string;
  reducedMotion: boolean;
}

function useSkeletonSurface({
  colors,
  isDark,
  highContrast = false,
}: SkeletonThemeProps): SkeletonSurface {
  const reducedMotion = useReducedMotion();

  return {
    block: colors.backgroundSelected,
    surface: colors.backgroundElement,
    border: highContrast
      ? colors.border
      : isDark
        ? "#374151"
        : "#F1F5F9",
    reducedMotion,
  };
}

interface SkeletonSectionProps extends SkeletonThemeProps {
  children: React.ReactNode;
  label: string;
  style?: StyleProp<ViewStyle>;
}

/** Envuelve un grupo de skeletons con un único pulso y semántica accesible. */
export function SkeletonSection({
  children,
  label,
  style,
  ...theme
}: SkeletonSectionProps) {
  const { reducedMotion } = useSkeletonSurface(theme);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={style}
    >
      <SkeletonPulse enabled={!reducedMotion}>{children}</SkeletonPulse>
    </View>
  );
}

interface SkeletonListRowProps extends SkeletonThemeProps {
  avatarSize?: number;
  avatarRadius?: number;
  lines?: number;
  trailing?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Fila genérica: avatar/ícono + líneas de texto + accesorio final. */
export function SkeletonListRow({
  avatarSize = 40,
  avatarRadius,
  lines = 2,
  trailing = false,
  style,
  ...theme
}: SkeletonListRowProps) {
  const s = useSkeletonSurface(theme);

  return (
    <View style={[styles.row, style]}>
      <SkeletonBlock
        color={s.block}
        width={avatarSize}
        height={avatarSize}
        borderRadius={avatarRadius ?? avatarSize / 2}
      />
      <View style={styles.rowBody}>
        <SkeletonBlock color={s.block} width="62%" height={13} />
        <View style={styles.rowSub}>
          <SkeletonBlock color={s.block} width="38%" height={10} />
          {lines >= 3 && <SkeletonBlock color={s.block} width="24%" height={10} />}
        </View>
        {lines >= 2 && (
          <SkeletonBlock color={s.block} width="82%" height={10} />
        )}
      </View>
      {trailing && (
        <SkeletonBlock color={s.block} width={18} height={18} borderRadius={9} />
      )}
    </View>
  );
}

interface SkeletonNotificationListProps extends SkeletonThemeProps {
  rows?: number;
  style?: StyleProp<ViewStyle>;
}

/** Lista de notificaciones con encabezado de sección. */
export function SkeletonNotificationList({
  rows = 4,
  style,
  ...theme
}: SkeletonNotificationListProps) {
  const s = useSkeletonSurface(theme);

  return (
    <SkeletonSection label="Cargando notificaciones" style={style} {...theme}>
      <View style={styles.listGap}>
        <SkeletonBlock color={s.block} width="36%" height={11} />
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonCardShell
            key={index}
            backgroundColor={s.surface}
            borderColor={s.border}
            padding={14}
            borderRadius={14}
          >
            <View style={styles.notificationRow}>
              <SkeletonBlock
                color={s.block}
                width={40}
                height={40}
                borderRadius={12}
              />
              <View style={styles.flex}>
                <View style={styles.between}>
                  <SkeletonBlock color={s.block} width="58%" height={13} />
                  <SkeletonBlock color={s.block} width={34} height={10} />
                </View>
                <SkeletonText
                  color={s.block}
                  lines={2}
                  lineHeight={10}
                  gap={6}
                  lastLineWidth="72%"
                />
              </View>
            </View>
          </SkeletonCardShell>
        ))}
      </View>
    </SkeletonSection>
  );
}

export type SkeletonSolicitudVariant = "recibida" | "enviada" | "trabajo";

interface SkeletonSolicitudCardProps extends SkeletonThemeProps {
  variant?: SkeletonSolicitudVariant;
}

export function SkeletonSolicitudCard({
  variant = "recibida",
  ...theme
}: SkeletonSolicitudCardProps) {
  const s = useSkeletonSurface(theme);
  const isTrabajo = variant === "trabajo";

  return (
    <SkeletonCardShell
      backgroundColor={s.surface}
      borderColor={s.border}
      padding={isTrabajo ? 14 : 16}
      borderRadius={16}
    >
      <View style={styles.between}>
        <View style={styles.headerLeft}>
          {isTrabajo && (
            <SkeletonBlock
              color={s.block}
              width={44}
              height={44}
              borderRadius={22}
            />
          )}
          <View style={styles.flex}>
            <SkeletonBlock color={s.block} width="58%" height={15} />
            <SkeletonBlock color={s.block} width="42%" height={10} />
          </View>
        </View>
        <SkeletonBlock color={s.block} width={82} height={22} borderRadius={11} />
      </View>

      {!isTrabajo && (
        <View style={styles.metaGap}>
          <View style={styles.metaRow}>
            <SkeletonCircle color={s.block} size={14} />
            <SkeletonBlock color={s.block} width="46%" height={10} />
          </View>
          <View style={styles.metaRow}>
            <SkeletonCircle color={s.block} size={14} />
            <SkeletonBlock color={s.block} width="58%" height={10} />
          </View>
        </View>
      )}

      <SkeletonBlock
        color={s.block}
        width="100%"
        height={isTrabajo ? 10 : 52}
        borderRadius={isTrabajo ? 5 : 12}
        style={styles.blockSpacing}
      />

      {!isTrabajo && (
        <View style={styles.actionsRow}>
          <SkeletonBlock
            color={s.block}
            width="47%"
            height={36}
            borderRadius={10}
          />
          <SkeletonBlock
            color={s.block}
            width="47%"
            height={36}
            borderRadius={10}
          />
        </View>
      )}
    </SkeletonCardShell>
  );
}

interface SkeletonSolicitudListProps extends SkeletonThemeProps {
  variant?: SkeletonSolicitudVariant;
  rows?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonSolicitudList({
  variant = "recibida",
  rows = 4,
  style,
  ...theme
}: SkeletonSolicitudListProps) {
  return (
    <SkeletonSection
      label="Cargando solicitudes"
      style={style}
      {...theme}
    >
      <View style={styles.listGap}>
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonSolicitudCard key={index} variant={variant} {...theme} />
        ))}
      </View>
    </SkeletonSection>
  );
}

interface SkeletonProfessionalCardProps extends SkeletonThemeProps {
  variant?: "list" | "carousel";
}

export function SkeletonProfessionalCard({
  variant = "list",
  ...theme
}: SkeletonProfessionalCardProps) {
  const s = useSkeletonSurface(theme);
  const isCarousel = variant === "carousel";

  return (
    <SkeletonCardShell
      backgroundColor={s.surface}
      borderColor={s.border}
      padding={isCarousel ? 14 : 16}
      borderRadius={16}
      style={isCarousel ? styles.carouselCard : undefined}
    >
      <View style={styles.professionalTop}>
        <SkeletonBlock
          color={s.block}
          width={isCarousel ? 48 : 56}
          height={isCarousel ? 48 : 56}
          borderRadius={(isCarousel ? 48 : 56) / 2}
        />
        <View style={styles.flex}>
          <SkeletonBlock color={s.block} width="72%" height={15} />
          <SkeletonBlock color={s.block} width="52%" height={10} />
          {!isCarousel && (
            <SkeletonBlock color={s.block} width="64%" height={10} />
          )}
        </View>
        <SkeletonBlock
          color={s.block}
          width={isCarousel ? 42 : 54}
          height={22}
          borderRadius={11}
        />
      </View>

      {!isCarousel && (
        <SkeletonBlock
          color={s.block}
          width="100%"
          height={10}
          style={styles.blockSpacing}
        />
      )}

      <View style={[styles.between, styles.blockSpacing]}>
        <SkeletonBlock color={s.block} width={isCarousel ? "48%" : "38%"} height={11} />
        <SkeletonBlock
          color={s.block}
          width={isCarousel ? "30%" : 108}
          height={isCarousel ? 30 : 32}
          borderRadius={10}
        />
      </View>
    </SkeletonCardShell>
  );
}

interface SkeletonProfessionalListProps extends SkeletonThemeProps {
  rows?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonProfessionalList({
  rows = 3,
  style,
  ...theme
}: SkeletonProfessionalListProps) {
  return (
    <SkeletonSection
      label="Cargando profesionales"
      style={style}
      {...theme}
    >
      <View style={styles.listGap}>
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonProfessionalCard key={index} {...theme} />
        ))}
      </View>
    </SkeletonSection>
  );
}

interface SkeletonProfessionalCarouselProps extends SkeletonThemeProps {
  rows?: number;
}

export function SkeletonProfessionalCarousel({
  rows = 3,
  ...theme
}: SkeletonProfessionalCarouselProps) {
  return (
    <SkeletonSection label="Cargando profesionales destacados" {...theme}>
      <View style={styles.carouselRow}>
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonProfessionalCard
            key={index}
            variant="carousel"
            {...theme}
          />
        ))}
      </View>
    </SkeletonSection>
  );
}

interface SkeletonServiceCardProps extends SkeletonThemeProps {
  compact?: boolean;
}

export function SkeletonServiceCard({
  compact = false,
  ...theme
}: SkeletonServiceCardProps) {
  const s = useSkeletonSurface(theme);

  return (
    <SkeletonCardShell
      backgroundColor={s.surface}
      borderColor={s.border}
      padding={compact ? 12 : 16}
      borderRadius={16}
    >
      <View style={styles.professionalTop}>
        <SkeletonBlock
          color={s.block}
          width={compact ? 44 : 56}
          height={compact ? 44 : 56}
          borderRadius={12}
        />
        <View style={styles.flex}>
          <SkeletonBlock color={s.block} width="68%" height={14} />
          <SkeletonBlock color={s.block} width="42%" height={10} />
          {!compact && (
            <SkeletonBlock color={s.block} width="54%" height={10} />
          )}
        </View>
        <SkeletonBlock color={s.block} width={54} height={22} borderRadius={11} />
      </View>

      {!compact && (
        <>
          <SkeletonText
            color={s.block}
            lines={2}
            lineHeight={10}
            gap={6}
            lastLineWidth="66%"
            style={styles.blockSpacing}
          />
          <View style={[styles.actionsRow, styles.blockSpacing]}>
            <SkeletonBlock
              color={s.block}
              width="30%"
              height={32}
              borderRadius={9}
            />
            <SkeletonBlock
              color={s.block}
              width="30%"
              height={32}
              borderRadius={9}
            />
            <SkeletonBlock
              color={s.block}
              width="30%"
              height={32}
              borderRadius={9}
            />
          </View>
        </>
      )}
    </SkeletonCardShell>
  );
}

interface SkeletonServiceListProps extends SkeletonThemeProps {
  rows?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonServiceList({
  rows = 3,
  style,
  ...theme
}: SkeletonServiceListProps) {
  return (
    <SkeletonSection label="Cargando servicios" style={style} {...theme}>
      <View style={styles.listGap}>
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonServiceCard key={index} {...theme} />
        ))}
      </View>
    </SkeletonSection>
  );
}

interface SkeletonAccountServiceCardProps extends SkeletonThemeProps {
  style?: StyleProp<ViewStyle>;
}

/**
 * Tarjeta de servicio publicada (vista dueño). Reproduce la geometría de
 * `ServiceCard` para que el reemplazo por contenido real no mueva el layout.
 */
export const SkeletonAccountServiceCard = React.memo(
  function SkeletonAccountServiceCard({
    style,
    ...theme
  }: SkeletonAccountServiceCardProps) {
    const s = useSkeletonSurface(theme);

    return (
      <SkeletonCardShell
        backgroundColor={s.surface}
        borderColor={s.border}
        padding={16}
        borderRadius={16}
        style={style}
      >
        <View style={styles.between}>
          <SkeletonBlock
            color={s.block}
            width={92}
            height={20}
            borderRadius={20}
          />
          <SkeletonBlock
            color={s.block}
            width={78}
            height={20}
            borderRadius={20}
          />
        </View>

        <View style={[styles.accountServiceRow, styles.blockSpacing]}>
          <SkeletonBlock
            color={s.block}
            width={90}
            height={90}
            borderRadius={12}
          />
          <View style={styles.flex}>
            <SkeletonBlock color={s.block} width="82%" height={16} />
            <SkeletonBlock color={s.block} width="100%" height={10} />
            <SkeletonBlock color={s.block} width="62%" height={10} />
            <View style={[styles.between, styles.accountServiceMetrics]}>
              <SkeletonBlock color={s.block} width="30%" height={10} />
              <SkeletonBlock color={s.block} width={72} height={14} />
            </View>
          </View>
        </View>

        <View
          style={[
            styles.accountServiceActions,
            styles.blockSpacing,
            { borderTopColor: s.border },
          ]}
        >
          <SkeletonBlock
            color={s.block}
            width="30%"
            height={28}
            borderRadius={10}
          />
          <SkeletonBlock
            color={s.block}
            width="30%"
            height={28}
            borderRadius={10}
          />
          <SkeletonBlock
            color={s.block}
            width="30%"
            height={28}
            borderRadius={10}
          />
        </View>
      </SkeletonCardShell>
    );
  },
);

interface SkeletonAccountServiceListProps extends SkeletonThemeProps {
  rows?: number;
  style?: StyleProp<ViewStyle>;
}

/** Lista de servicios publicados con un único pulso para todo el bloque. */
export function SkeletonAccountServiceList({
  rows = 2,
  style,
  ...theme
}: SkeletonAccountServiceListProps) {
  return (
    <SkeletonSection label="Cargando servicios" style={style} {...theme}>
      <View style={styles.accountServiceList}>
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonAccountServiceCard key={index} {...theme} />
        ))}
      </View>
    </SkeletonSection>
  );
}

interface SkeletonAccountDetailsBodyProps extends SkeletonThemeProps {
  serviceRows?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Cuerpo neutro de "Detalles de la Cuenta" mientras se resuelve el estado del
 * perfil. No asume un caso (cliente/profesional) y usa un solo pulso, así el
 * swap a contenido real no cambia el alto de forma brusca.
 */
export const SkeletonAccountDetailsBody = React.memo(
  function SkeletonAccountDetailsBody({
    serviceRows = 1,
    style,
    ...theme
  }: SkeletonAccountDetailsBodyProps) {
    const s = useSkeletonSurface(theme);

    return (
      <SkeletonSection
        label="Cargando detalles de la cuenta"
        style={style}
        {...theme}
      >
        <View style={styles.accountBody}>
          <SkeletonCardShell
            backgroundColor={s.surface}
            borderColor={s.border}
            padding={16}
            borderRadius={16}
          >
            <View style={styles.accountStatusHeader}>
              <SkeletonCircle color={s.block} size={44} />
              <View style={styles.flex}>
                <SkeletonBlock color={s.block} width="58%" height={15} />
                <SkeletonBlock color={s.block} width="42%" height={10} />
              </View>
            </View>
            <SkeletonText
              color={s.block}
              lines={2}
              lineHeight={10}
              gap={7}
              lastLineWidth="72%"
              style={styles.blockSpacing}
            />
            <SkeletonBlock
              color={s.block}
              width="100%"
              height={12}
              borderRadius={6}
              style={styles.blockSpacing}
            />
          </SkeletonCardShell>

          <SkeletonBlock
            color={s.block}
            width="100%"
            height={52}
            borderRadius={16}
          />

          <View style={styles.between}>
            <SkeletonBlock color={s.block} width="46%" height={12} />
            <SkeletonBlock
              color={s.block}
              width={86}
              height={20}
              borderRadius={10}
            />
          </View>

          {Array.from({ length: serviceRows }).map((_, index) => (
            <SkeletonAccountServiceCard key={index} {...theme} />
          ))}
        </View>
      </SkeletonSection>
    );
  },
);

interface SkeletonReviewRowProps extends SkeletonThemeProps {
  rows?: number;
}

/** Reseñas del perfil público. Un solo pulso para todo el bloque. */
export function SkeletonReviewRows({
  rows = 3,
  ...theme
}: SkeletonReviewRowProps) {
  const s = useSkeletonSurface(theme);

  return (
    <SkeletonSection label="Cargando reseñas" {...theme}>
      <View style={styles.listGap}>
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonCardShell
            key={index}
            backgroundColor={s.surface}
            borderColor={s.border}
            padding={14}
            borderRadius={14}
          >
            <View style={styles.professionalTop}>
              <SkeletonCircle color={s.block} size={36} />
              <View style={styles.flex}>
                <SkeletonBlock color={s.block} width="46%" height={12} />
                <SkeletonBlock color={s.block} width="30%" height={9} />
              </View>
            </View>
            <SkeletonBlock
              color={s.block}
              width="42%"
              height={11}
              style={styles.blockSpacing}
            />
            <SkeletonText
              color={s.block}
              lines={2}
              lineHeight={10}
              gap={6}
              lastLineWidth="70%"
              style={styles.blockSpacing}
            />
          </SkeletonCardShell>
        ))}
      </View>
    </SkeletonSection>
  );
}

/** Cabecera de perfil de Detalles de Cuenta. */
export function SkeletonProfileHeader({ ...theme }: SkeletonThemeProps) {
  const s = useSkeletonSurface(theme);

  return (
    <SkeletonSection label="Cargando perfil" {...theme}>
      <SkeletonCardShell
        backgroundColor={s.surface}
        borderColor={s.border}
        padding={16}
        borderRadius={16}
      >
        <View style={styles.professionalTop}>
          <SkeletonCircle color={s.block} size={72} />
          <View style={styles.flex}>
            <SkeletonBlock color={s.block} width="64%" height={18} />
            <SkeletonBlock color={s.block} width="44%" height={11} />
            <View style={styles.chipRow}>
              <SkeletonBlock color={s.block} width={82} height={22} borderRadius={11} />
              <SkeletonBlock color={s.block} width={70} height={22} borderRadius={11} />
            </View>
          </View>
        </View>
        <SkeletonBlock
          color={s.block}
          width="100%"
          height={1}
          style={styles.blockSpacing}
        />
        <View style={[styles.between, styles.blockSpacing]}>
          <SkeletonBlock color={s.block} width="28%" height={12} />
          <SkeletonBlock color={s.block} width="18%" height={12} />
        </View>
        <View style={[styles.between, styles.blockSpacing]}>
          <SkeletonBlock color={s.block} width="36%" height={12} />
          <SkeletonBlock color={s.block} width="24%" height={12} />
        </View>
      </SkeletonCardShell>
    </SkeletonSection>
  );
}

interface SkeletonFormProps extends SkeletonThemeProps {
  fields?: number;
  showAvatar?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Formulario de edición/creación: avatar, campos y botón final. */
export function SkeletonForm({
  fields = 4,
  showAvatar = true,
  style,
  ...theme
}: SkeletonFormProps) {
  const s = useSkeletonSurface(theme);

  return (
    <SkeletonSection label="Cargando formulario" style={style} {...theme}>
      <View style={styles.listGap}>
        {showAvatar && (
          <View style={styles.avatarCenter}>
            <SkeletonCircle color={s.block} size={88} />
            <SkeletonBlock color={s.block} width={120} height={11} />
          </View>
        )}
        <SkeletonCardShell
          backgroundColor={s.surface}
          borderColor={s.border}
          padding={16}
          borderRadius={16}
        >
          <SkeletonBlock color={s.block} width="42%" height={13} />
          <View style={styles.formFields}>
            {Array.from({ length: fields }).map((_, index) => (
              <View key={index} style={styles.fieldGroup}>
                <SkeletonBlock color={s.block} width="34%" height={10} />
                <SkeletonBlock
                  color={s.block}
                  width="100%"
                  height={44}
                  borderRadius={10}
                />
              </View>
            ))}
            <View style={styles.fieldGroup}>
              <SkeletonBlock color={s.block} width="28%" height={10} />
              <SkeletonBlock
                color={s.block}
                width="100%"
                height={88}
                borderRadius={10}
              />
            </View>
          </View>
        </SkeletonCardShell>
        <SkeletonBlock
          color={s.block}
          width="100%"
          height={48}
          borderRadius={12}
        />
      </View>
    </SkeletonSection>
  );
}

interface SkeletonPaymentDetailProps extends SkeletonThemeProps {
  style?: StyleProp<ViewStyle>;
}

/** Detalle de pago: estado, monto y filas de resumen. */
export function SkeletonPaymentDetail({
  style,
  ...theme
}: SkeletonPaymentDetailProps) {
  const s = useSkeletonSurface(theme);

  return (
    <SkeletonSection
      label="Cargando detalle del pago"
      style={style}
      {...theme}
    >
      <View style={styles.listGap}>
        <SkeletonCardShell
          backgroundColor={s.surface}
          borderColor={s.border}
          padding={18}
          borderRadius={16}
        >
          <View style={styles.professionalTop}>
            <SkeletonCircle color={s.block} size={52} />
            <View style={styles.flex}>
              <SkeletonBlock color={s.block} width="52%" height={16} />
              <SkeletonBlock color={s.block} width="70%" height={10} />
            </View>
          </View>
          <SkeletonBlock
            color={s.block}
            width="48%"
            height={28}
            style={styles.blockSpacing}
          />
        </SkeletonCardShell>

        <SkeletonCardShell
          backgroundColor={s.surface}
          borderColor={s.border}
          padding={16}
          borderRadius={16}
        >
          <SkeletonBlock color={s.block} width="40%" height={13} />
          {Array.from({ length: 4 }).map((_, index) => (
            <View key={index} style={[styles.between, styles.blockSpacing]}>
              <SkeletonBlock color={s.block} width="38%" height={11} />
              <SkeletonBlock color={s.block} width="26%" height={11} />
            </View>
          ))}
        </SkeletonCardShell>

        <SkeletonBlock
          color={s.block}
          width="100%"
          height={50}
          borderRadius={12}
        />
      </View>
    </SkeletonSection>
  );
}

interface SkeletonChipsProps extends SkeletonThemeProps {
  rows?: number;
  style?: StyleProp<ViewStyle>;
}

/** Chips de sugerencias de IA. */
export function SkeletonChips({
  rows = 3,
  style,
  ...theme
}: SkeletonChipsProps) {
  const s = useSkeletonSurface(theme);

  return (
    <SkeletonSection
      label="Analizando tu consulta"
      style={style}
      {...theme}
    >
      <View style={styles.chipWrap}>
        <SkeletonBlock color={s.block} width="58%" height={13} />
        <View style={styles.chipRow}>
          {Array.from({ length: rows }).map((_, index) => (
            <SkeletonBlock
              key={index}
              color={s.block}
              width={index % 2 === 0 ? 132 : 108}
              height={36}
              borderRadius={18}
            />
          ))}
        </View>
      </View>
    </SkeletonSection>
  );
}

interface SkeletonHistorySummaryProps extends SkeletonThemeProps {
  /** Cuando la tarjeta ya provee superficie y borde. */
  bare?: boolean;
}

/** Tarjeta resumen del Historial de Solicitudes. */
export function SkeletonHistorySummary({
  bare = false,
  ...theme
}: SkeletonHistorySummaryProps) {
  const s = useSkeletonSurface(theme);

  const content = (
    <>
      <SkeletonBlock color={s.block} width="52%" height={15} />
      <SkeletonText
        color={s.block}
        lines={2}
        lineHeight={10}
        gap={7}
        lastLineWidth="68%"
        style={styles.blockSpacing}
      />
      <View style={[styles.chipRow, styles.blockSpacing]}>
        <SkeletonBlock color={s.block} width={108} height={28} borderRadius={14} />
        <SkeletonBlock color={s.block} width={92} height={28} borderRadius={14} />
      </View>
      <SkeletonBlock
        color={s.block}
        width="100%"
        height={40}
        borderRadius={10}
        style={styles.blockSpacing}
      />
    </>
  );

  return (
    <SkeletonSection label="Cargando historial de solicitudes" {...theme}>
      {bare ? (
        content
      ) : (
        <SkeletonCardShell
          backgroundColor={s.surface}
          borderColor={s.border}
          padding={16}
          borderRadius={16}
        >
          {content}
        </SkeletonCardShell>
      )}
    </SkeletonSection>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 7 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowBody: {
    flex: 1,
    gap: 7,
  },
  rowSub: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  listGap: {
    gap: 12,
  },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  headerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  notificationRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  metaGap: {
    gap: 8,
    marginTop: 14,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  blockSpacing: {
    marginTop: 14,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  professionalTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  carouselRow: {
    flexDirection: "row",
    gap: 12,
    overflow: "hidden",
  },
  carouselCard: {
    width: 210,
  },
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  chipWrap: {
    gap: 6,
  },
  accountBody: {
    gap: 16,
  },
  accountStatusHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  accountServiceList: {
    gap: 16,
  },
  accountServiceRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
  },
  accountServiceMetrics: {
    marginTop: 8,
  },
  accountServiceActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  avatarCenter: {
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  formFields: {
    gap: 14,
    marginTop: 16,
  },
  fieldGroup: {
    gap: 7,
  },
});
