import Svg, { Circle } from 'react-native-svg';
import { colors } from '../theme';

/** A small green progress ring (Home's week line and the hub's goal rows). */
export function ProgressRing({
  percent,
  size = 22,
  stroke = 3,
}: {
  /** 0–100; null draws the empty ring. */
  percent: number | null;
  size?: number;
  stroke?: number;
}) {
  const r = (size - stroke) / 2;
  const c = size / 2;
  const circumference = 2 * Math.PI * r;
  const progress = Math.max(0, Math.min(1, (percent ?? 0) / 100));
  return (
    <Svg width={size} height={size}>
      <Circle cx={c} cy={c} r={r} stroke={colors.fill} strokeWidth={stroke} fill="none" />
      {progress > 0 ? (
        <Circle
          cx={c}
          cy={c}
          r={r}
          stroke={colors.green}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference * progress} ${circumference}`}
          rotation={-90}
          origin={`${c}, ${c}`}
        />
      ) : null}
    </Svg>
  );
}
