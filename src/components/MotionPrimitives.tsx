import React, { useEffect, useRef } from 'react';
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  type HTMLMotionProps,
} from 'motion/react';
import { useTheme, type Theme } from '../context/ThemeContext';

export const STUDIO_EASE = [0.22, 1, 0.36, 1] as const;

export const VIEWPORT_ONCE = {
  once: true,
  amount: 0.12,
  margin: '0px 0px -72px 0px',
} as const;

interface RevealProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  y?: number;
  immediate?: boolean;
}

export function Reveal({
  children,
  delay = 0,
  duration = 0.58,
  y = 18,
  immediate = false,
  className = '',
  ...rest
}: RevealProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  if (immediate) {
    return (
      <motion.div
        initial={{ opacity: 0, y }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration, delay, ease: STUDIO_EASE }}
        className={className}
        {...rest}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEWPORT_ONCE}
      transition={{ duration, delay, ease: STUDIO_EASE }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

interface StaggerGroupProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: React.ReactNode;
  staggerDelay?: number;
  immediate?: boolean;
}

export function StaggerGroup({
  children,
  staggerDelay = 0.08,
  immediate = false,
  className = '',
  ...rest
}: StaggerGroupProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  const variants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: staggerDelay,
      },
    },
  };

  if (immediate) {
    return (
      <motion.div
        variants={variants}
        initial="hidden"
        animate="visible"
        className={className}
        {...rest}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      variants={variants}
      initial="hidden"
      whileInView="visible"
      viewport={VIEWPORT_ONCE}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

interface StaggerItemProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: React.ReactNode;
  y?: number;
  duration?: number;
}

export function StaggerItem({
  children,
  y = 18,
  duration = 0.54,
  className = '',
  ...rest
}: StaggerItemProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration, ease: STUDIO_EASE },
        },
      }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

const DARK_BG_MAP: Record<string, string> = {
  '#F8F7F4': '#0E0E10',
  '#EFECE6': '#141417',
  '#FFFFFF': '#18181B',
  '#FAF9F6': '#18181B',
};

function resolveSectionColor(color: string, darkOverride: string | undefined, theme: Theme): string {
  if (theme !== 'dark') return color;
  if (darkOverride) return darkOverride;
  return DARK_BG_MAP[color.trim().toUpperCase()] || color;
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function interpolateHexColor(from: string, to: string, progress: number): string {
  const t = Math.min(1, Math.max(0, progress));
  const a = parseHexRgb(from);
  const b = parseHexRgb(to);
  if (!a || !b) return t >= 0.5 ? to : from;
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

interface ScrollColorSectionProps {
  id?: string;
  fromBg: string;
  toBg: string;
  midBg?: string;
  darkFromBg?: string;
  darkToBg?: string;
  darkMidBg?: string;
  topBlendColor?: string;
  bottomBlendColor?: string;
  darkTopBlendColor?: string;
  darkBottomBlendColor?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Smoothly transitions a section's background color as it scrolls into the viewport
 * while preserving the section's original resting color and crisp text contrast in both light and dark modes.
 */
export function ScrollColorSection({
  id,
  fromBg,
  toBg,
  midBg,
  darkFromBg,
  darkToBg,
  darkMidBg,
  topBlendColor,
  bottomBlendColor,
  darkTopBlendColor,
  darkBottomBlendColor,
  className = '',
  children,
}: ScrollColorSectionProps) {
  const ref = useRef<HTMLElement>(null);
  const prefersReduced = useReducedMotion();
  const { theme } = useTheme();

  const resolvedFrom = resolveSectionColor(fromBg, darkFromBg, theme);
  const resolvedTo = resolveSectionColor(toBg, darkToBg, theme);
  const resolvedMid = midBg ? resolveSectionColor(midBg, darkMidBg, theme) : undefined;
  const resolvedTopBlend = topBlendColor
    ? resolveSectionColor(topBlendColor, darkTopBlendColor, theme)
    : undefined;
  const resolvedBottomBlend = bottomBlendColor
    ? resolveSectionColor(bottomBlendColor, darkBottomBlendColor, theme)
    : undefined;

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 100%', 'start 68%'],
  });

  const computeBackground = (progress: number) => {
    if (prefersReduced) return resolvedTo;
    if (resolvedMid) {
      return progress <= 0.5
        ? interpolateHexColor(resolvedFrom, resolvedMid, progress * 2)
        : interpolateHexColor(resolvedMid, resolvedTo, (progress - 0.5) * 2);
    }
    return interpolateHexColor(resolvedFrom, resolvedTo, progress);
  };

  const backgroundColor = useMotionValue(computeBackground(scrollYProgress.get()));

  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    backgroundColor.set(computeBackground(latest));
  });

  useEffect(() => {
    backgroundColor.set(computeBackground(scrollYProgress.get()));
  }, [resolvedFrom, resolvedMid, resolvedTo, prefersReduced]);

  return (
    <motion.section
      ref={ref}
      id={id}
      style={prefersReduced ? { backgroundColor: resolvedTo } : { backgroundColor }}
      className={`relative ${className}`}
    >
      {resolvedTopBlend && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-16 sm:h-20"
          style={{
            background: `linear-gradient(to bottom, ${resolvedTopBlend}, transparent)`,
          }}
        />
      )}
      {children}
      {resolvedBottomBlend && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 sm:h-20"
          style={{
            background: `linear-gradient(to top, ${resolvedBottomBlend}, transparent)`,
          }}
        />
      )}
    </motion.section>
  );
}

interface SectionTransitionBridgeProps {
  fromColor: string;
  toColor: string;
  darkFromColor?: string;
  darkToColor?: string;
  heightClass?: string;
}

/**
 * Multi-stop tonal gradient bridge connecting contrasting sections (such as dark Gallery
 * into white Booking) smoothly while preserving each section's resting color identity.
 */
export function SectionTransitionBridge({
  fromColor,
  toColor,
  darkFromColor,
  darkToColor,
  heightClass = 'h-16 sm:h-24',
}: SectionTransitionBridgeProps) {
  const { theme } = useTheme();
  const resolvedFrom = resolveSectionColor(fromColor, darkFromColor, theme);
  const resolvedTo = resolveSectionColor(toColor, darkToColor, theme);
  const mid25 = interpolateHexColor(resolvedFrom, resolvedTo, 0.22);
  const mid50 = interpolateHexColor(resolvedFrom, resolvedTo, 0.5);
  const mid75 = interpolateHexColor(resolvedFrom, resolvedTo, 0.8);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none w-full ${heightClass}`}
      style={{
        background: `linear-gradient(180deg, ${resolvedFrom} 0%, ${mid25} 28%, ${mid50} 54%, ${mid75} 78%, ${resolvedTo} 100%)`,
      }}
    />
  );
}
