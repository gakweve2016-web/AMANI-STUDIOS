import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTheme } from '../context/ThemeContext';
import { STUDIO_EASE } from './MotionPrimitives';

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export function ThemeToggle({ className = '', showLabel = false }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const isDark = theme === 'dark';

  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <motion.button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      whileHover={prefersReduced ? undefined : { y: -1, scale: 1.03 }}
      whileTap={prefersReduced ? undefined : { scale: 0.94 }}
      transition={
        prefersReduced
          ? { duration: 0 }
          : { type: 'spring', stiffness: 420, damping: 28 }
      }
      className={`btn-studio relative overflow-hidden inline-flex items-center justify-center gap-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:bg-[var(--studio-surface-warm)] text-[var(--studio-ink)] cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--studio-bronze)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--studio-canvas)] ${
        showLabel
          ? 'px-3.5 py-2 text-xs font-medium'
          : 'w-10 h-10 md:w-[42px] md:h-[42px]'
      } ${className}`}
    >
      {/* Subtle ambient glow that crossfades smoothly between daylight and night */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{ opacity: isDark ? 0.16 : 0.08 }}
        transition={{ duration: prefersReduced ? 0 : 0.25, ease: STUDIO_EASE }}
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDark
            ? 'radial-gradient(circle at 50% 35%, #F59E0B, transparent 75%)'
            : 'radial-gradient(circle at 50% 35%, #B45309, transparent 75%)',
        }}
      />

      {/* Animated Sun / Moon orbital icon transition */}
      <span className="relative z-10 flex items-center justify-center w-4 h-4 shrink-0">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={theme}
            initial={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 0, rotate: isDark ? -90 : 90, scale: 0.55 }
            }
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 0, rotate: isDark ? 90 : -90, scale: 0.55 }
            }
            transition={
              prefersReduced
                ? { duration: 0 }
                : { type: 'spring', stiffness: 360, damping: 24 }
            }
            className="flex items-center justify-center"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[#F59E0B]" />
            ) : (
              <Moon className="w-4 h-4 text-[var(--studio-ink)]" />
            )}
          </motion.span>
        </AnimatePresence>
      </span>

      {showLabel && (
        <span className="relative z-10 flex items-center gap-2 whitespace-nowrap">
          <span>{isDark ? 'Dark' : 'Light'}</span>
          <span
            aria-hidden="true"
            className="relative inline-flex items-center w-8 h-4 p-0.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)]"
          >
            <motion.span
              initial={false}
              animate={{ x: isDark ? 14 : 0 }}
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 460, damping: 30 }
              }
              className={`block w-3 h-2.5 ${
                isDark ? 'bg-[#F59E0B]' : 'bg-[var(--studio-ink)]'
              }`}
            />
          </span>
        </span>
      )}

      {/* Bottom accent bar sliding subtly with active theme */}
      {!showLabel && (
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{
            scaleX: isDark ? 1 : 0.45,
            opacity: isDark ? 1 : 0.55,
          }}
          transition={
            prefersReduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 380, damping: 28 }
          }
          className="pointer-events-none absolute bottom-0 inset-x-1.5 h-[2px] origin-center bg-[var(--studio-bronze)]"
        />
      )}
    </motion.button>
  );
}

