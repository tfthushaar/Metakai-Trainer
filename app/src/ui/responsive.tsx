import { Children, isValidElement, type ReactNode } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

/**
 * Layout that follows the window instead of fixed sizes. Phones (and narrow browser windows) get the
 * phone layout. Wider browser windows get a side rail instead of the floating tab bar, and the
 * card screens flow into as many columns as fit comfortably, so a computer screen is used fully.
 */
const WIDE = 900;
/** About the narrowest a card column reads well at. */
const COLUMN_MIN = 380;
const MAX_COLUMNS = 3;

export interface ScreenSize {
  width: number;
  height: number;
  /** A computer-sized browser window. */
  wide: boolean;
  /** Width of the side rail on wide windows; 0 otherwise. */
  rail: number;
  /** Rail with labels (room for them) or icons only. */
  railLabels: boolean;
  /** Card columns the content area fits. */
  columns: number;
  /** Comfortable width for forms, lists and single screens on wide windows. */
  readable: number;
}

export function sizeFor(width: number, height: number, web = Platform.OS === 'web'): ScreenSize {
  const wide = web && width >= WIDE;
  const railLabels = wide && width >= 1240;
  const rail = !wide ? 0 : railLabels ? Math.round(Math.min(260, Math.max(200, width * 0.14))) : 84;
  const content = width - rail - 64;
  const columns = !wide ? 1 : Math.max(1, Math.min(MAX_COLUMNS, Math.floor(content / COLUMN_MIN)));
  const readable = wide ? Math.round(Math.min(960, Math.max(640, width * 0.6))) : width;
  return { width, height, wide, rail, railLabels, columns, readable };
}

export function useScreenSize(): ScreenSize {
  const { width, height } = useWindowDimensions();
  return sizeFor(width, height);
}

/**
 * Cards in columns on wide windows, in their order (left to right, then down); one column otherwise.
 * `spacing` is the gap above each card that isn't first in its column.
 */
export function Columns({ children, spacing }: { children: ReactNode; spacing: number }) {
  const { columns } = useScreenSize();
  const items = Children.toArray(children).filter(isValidElement);
  if (columns <= 1 || items.length <= 1) {
    return (
      <>
        {items.map((child, i) => (
          <View key={child.key ?? i} style={i > 0 ? { marginTop: spacing } : undefined}>
            {child}
          </View>
        ))}
      </>
    );
  }
  const cols = Math.min(columns, items.length);
  const buckets: ReactNode[][] = Array.from({ length: cols }, () => []);
  items.forEach((child, i) => buckets[i % cols].push(child));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing * 1.5 }}>
      {buckets.map((bucket, c) => (
        <View key={c} style={{ flex: 1, minWidth: 0 }}>
          {bucket.map((child, i) => (
            <View key={isValidElement(child) ? (child.key ?? i) : i} style={i > 0 ? { marginTop: spacing } : undefined}>
              {child}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
