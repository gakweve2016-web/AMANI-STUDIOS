import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Languages, Loader2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  DEFAULT_PAGE_LANGUAGE,
  GOOGLE_TRANSLATE_INCLUDED_LANGUAGES,
  SUPPORTED_LANGUAGES,
  getLanguageOption,
  readSavedLanguage,
  syncGoogTransCookies,
} from '../lib/translate';
import { STUDIO_EASE } from './MotionPrimitives';

declare global {
  interface Window {
    google?: {
      translate?: {
        TranslateElement: new (
          options: {
            pageLanguage: string;
            includedLanguages?: string;
            layout?: number;
            autoDisplay?: boolean;
          },
          elementId: string
        ) => unknown;
      };
    };
    amaniGoogleTranslateInit?: () => void;
  }
}

const MOUNT_ELEMENT_ID = 'amani_google_translate_mount';
const SCRIPT_ELEMENT_ID = 'amani-google-translate-script';
const LANGUAGE_SYNC_EVENT = 'amani-language-change';
const SCANNED_ATTR = 'data-amani-gt-scanned';

let enginePromise: Promise<HTMLSelectElement | null> | null = null;
let retranslateCooldownUntil = 0;
let retranslateTimer: number | null = null;

function ensureHiddenMountContainer(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById(MOUNT_ELEMENT_ID);
  if (!el) {
    el = document.createElement('div');
    el.id = MOUNT_ELEMENT_ID;
    el.className = 'notranslate';
    el.setAttribute('translate', 'no');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText =
      'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;';
    document.body.appendChild(el);
  }
  return el;
}

function findGoogleComboBox(): HTMLSelectElement | null {
  const container = document.getElementById(MOUNT_ELEMENT_ID);
  if (!container) return null;
  return container.querySelector<HTMLSelectElement>('select.goog-te-combo');
}

function waitForComboBox(timeoutMs = 5000): Promise<HTMLSelectElement | null> {
  return new Promise((resolve) => {
    const existing = findGoogleComboBox();
    if (existing) {
      resolve(existing);
      return;
    }

    const start = Date.now();
    const timer = window.setInterval(() => {
      const combo = findGoogleComboBox();
      if (combo) {
        window.clearInterval(timer);
        resolve(combo);
        return;
      }
      if (Date.now() - start >= timeoutMs) {
        window.clearInterval(timer);
        resolve(null);
      }
    }, 80);
  });
}

function loadGoogleTranslateEngine(): Promise<HTMLSelectElement | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  const readyCombo = findGoogleComboBox();
  if (readyCombo) {
    return Promise.resolve(readyCombo);
  }

  if (enginePromise) {
    return enginePromise;
  }

  enginePromise = new Promise<HTMLSelectElement | null>((resolve) => {
    const mount = ensureHiddenMountContainer();
    if (!mount) {
      enginePromise = null;
      resolve(null);
      return;
    }

    const initWidget = () => {
      try {
        const TranslateElement = window.google?.translate?.TranslateElement;
        if (!TranslateElement) {
          resolve(null);
          return;
        }
        if (!findGoogleComboBox()) {
          mount.innerHTML = '';
          new TranslateElement(
            {
              pageLanguage: DEFAULT_PAGE_LANGUAGE,
              includedLanguages: GOOGLE_TRANSLATE_INCLUDED_LANGUAGES,
              autoDisplay: false,
            },
            MOUNT_ELEMENT_ID
          );
        }
        void waitForComboBox(4500).then((combo) => {
          if (!combo) enginePromise = null;
          resolve(combo);
        });
      } catch {
        enginePromise = null;
        resolve(null);
      }
    };

    if (window.google?.translate?.TranslateElement) {
      initWidget();
      return;
    }

    window.amaniGoogleTranslateInit = initWidget;

    if (!document.getElementById(SCRIPT_ELEMENT_ID)) {
      const script = document.createElement('script');
      script.id = SCRIPT_ELEMENT_ID;
      script.src =
        'https://translate.google.com/translate_a/element.js?cb=amaniGoogleTranslateInit';
      script.async = true;
      script.onerror = () => {
        enginePromise = null;
        resolve(null);
      };
      document.head.appendChild(script);
    } else {
      void waitForComboBox(5000).then((combo) => {
        if (!combo) enginePromise = null;
        resolve(combo);
      });
    }
  });

  return enginePromise;
}

/**
 * Gently re-applies the active non-English Google Translate selection after
 * route navigation, async CMS updates, or dynamic modal mounts.
 */
export function reapplyGoogleTranslation(delayMs = 120): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const activeLang = readSavedLanguage();
  if (activeLang === DEFAULT_PAGE_LANGUAGE) return;

  if (retranslateTimer !== null) {
    window.clearTimeout(retranslateTimer);
  }

  retranslateTimer = window.setTimeout(() => {
    retranslateTimer = null;
    const now = Date.now();
    if (now < retranslateCooldownUntil) return;

    const latestLang = readSavedLanguage();
    if (latestLang === DEFAULT_PAGE_LANGUAGE) return;

    const combo = findGoogleComboBox();
    if (!combo) return;

    retranslateCooldownUntil = now + 900;
    syncGoogTransCookies(latestLang);
    combo.value = DEFAULT_PAGE_LANGUAGE;
    combo.dispatchEvent(new Event('change', { bubbles: true }));
    window.setTimeout(() => {
      const refreshedCombo = findGoogleComboBox();
      if (!refreshedCombo) return;
      refreshedCombo.value = latestLang;
      refreshedCombo.dispatchEvent(new Event('change', { bubbles: true }));
    }, 30);
  }, delayMs);
}

function tryRestoreOriginalFromBanner(): boolean {
  try {
    const frames = Array.from(
      document.querySelectorAll<HTMLIFrameElement>('iframe.goog-te-banner-frame')
    );
    for (const frame of frames) {
      const doc = frame.contentDocument || frame.contentWindow?.document;
      if (!doc) continue;
      const restoreBtn =
        doc.getElementById(':1.restore') ||
        doc.querySelector<HTMLElement>('button[id*="restore"], a[id*="restore"]');
      if (restoreBtn) {
        restoreBtn.click();
        return true;
      }
    }
  } catch {
    // Cross-origin frame access ignored cleanly
  }
  return false;
}

interface GoogleTranslatorProps {
  className?: string;
  showLabel?: boolean;
  fullWidth?: boolean;
  align?: 'left' | 'right';
}

export function GoogleTranslator({
  className = '',
  showLabel = false,
  fullWidth = false,
  align = 'right',
}: GoogleTranslatorProps) {
  const [selectedLang, setSelectedLang] = useState<string>(readSavedLanguage);
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [unavailableNotice, setUnavailableNotice] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();

  // Restore saved non-English selection on mount; defer third-party script load when English is active
  useEffect(() => {
    const saved = readSavedLanguage();
    if (saved === DEFAULT_PAGE_LANGUAGE) {
      return;
    }
    syncGoogTransCookies(saved);
    void loadGoogleTranslateEngine().then((combo) => {
      if (combo && combo.value !== saved) {
        combo.value = saved;
        combo.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }, []);

  // Re-translate newly mounted React subtrees (modals, mobile drawer, async Firestore snapshots)
  // whenever a non-English language is active.
  useEffect(() => {
    if (selectedLang === DEFAULT_PAGE_LANGUAGE || typeof MutationObserver === 'undefined') {
      return;
    }
    const rootEl = document.getElementById('root');
    if (!rootEl) return;

    const observer = new MutationObserver((mutations) => {
      if (Date.now() < retranslateCooldownUntil) return;

      let needsRescan = false;
      for (const mutation of mutations) {
        for (const node of Array.from(mutation.addedNodes)) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          const el = node as HTMLElement;
          if (
            el.tagName === 'FONT' ||
            el.tagName === 'SCRIPT' ||
            el.tagName === 'STYLE' ||
            el.tagName === 'SVG' ||
            el.closest('.notranslate, .skiptranslate') ||
            el.hasAttribute(SCANNED_ATTR)
          ) {
            continue;
          }
          const text = (el.textContent || '').trim();
          if (text.length < 3) continue;
          if (el.querySelector('font')) continue;

          el.setAttribute(SCANNED_ATTR, '1');
          needsRescan = true;
        }
      }

      if (needsRescan) {
        reapplyGoogleTranslation(320);
      }
    });

    observer.observe(rootEl, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [selectedLang]);

  // Sync across multiple GoogleTranslator instances (header, mobile drawer, admin)
  useEffect(() => {
    const onLanguageEvent = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (next) {
        setSelectedLang(next);
      }
    };
    window.addEventListener(LANGUAGE_SYNC_EVENT, onLanguageEvent);
    return () => window.removeEventListener(LANGUAGE_SYNC_EVENT, onLanguageEvent);
  }, []);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeOption = getLanguageOption(selectedLang);
  const isTranslated = activeOption.code !== DEFAULT_PAGE_LANGUAGE;

  const handleSelectLanguage = async (targetCode: string) => {
    const option = getLanguageOption(targetCode);
    setOpen(false);
    setUnavailableNotice(false);

    if (option.code === selectedLang && (option.code === DEFAULT_PAGE_LANGUAGE || document.documentElement.classList.contains('translated-ltr') || document.documentElement.classList.contains('translated-rtl'))) {
      return;
    }

    syncGoogTransCookies(option.code);
    setSelectedLang(option.code);
    window.dispatchEvent(new CustomEvent<string>(LANGUAGE_SYNC_EVENT, { detail: option.code }));
    setSwitching(true);

    try {
      if (option.code === DEFAULT_PAGE_LANGUAGE) {
        const restoredViaBanner = tryRestoreOriginalFromBanner();
        const combo = findGoogleComboBox() || (await loadGoogleTranslateEngine());
        if (!restoredViaBanner && combo) {
          combo.value = DEFAULT_PAGE_LANGUAGE;
          combo.dispatchEvent(new Event('change', { bubbles: true }));
        }

        // Verify Google Translate actually removed translated DOM class; if stuck, cleanly reload
        window.setTimeout(() => {
          const stillTranslated =
            document.documentElement.classList.contains('translated-ltr') ||
            document.documentElement.classList.contains('translated-rtl');
          setSwitching(false);
          if (stillTranslated) {
            window.location.reload();
          }
        }, 280);
        return;
      }

      const combo = await loadGoogleTranslateEngine();
      if (!combo) {
        setUnavailableNotice(true);
        setOpen(true);
        return;
      }

      combo.value = option.code;
      combo.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      if (option.code !== DEFAULT_PAGE_LANGUAGE) {
        window.setTimeout(() => setSwitching(false), 260);
      }
    }
  };

  return (
    <div
      ref={containerRef}
      translate="no"
      className={`notranslate relative ${fullWidth ? 'w-full' : 'inline-flex'} ${className}`}
    >
      <motion.button
        type="button"
        onClick={() => {
          if (!open) {
            void loadGoogleTranslateEngine();
          }
          setOpen((prev) => !prev);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Language selector: ${activeOption.label}`}
        title={`Translate website (${activeOption.label})`}
        whileHover={prefersReduced ? undefined : { y: -1 }}
        whileTap={prefersReduced ? undefined : { scale: 0.97 }}
        transition={
          prefersReduced
            ? { duration: 0 }
            : { type: 'spring', stiffness: 420, damping: 28 }
        }
        className={`btn-studio relative overflow-hidden inline-flex items-center justify-between gap-1.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:bg-[var(--studio-surface-warm)] text-[var(--studio-ink)] cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--studio-bronze)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--studio-canvas)] ${
          fullWidth
            ? 'w-full px-3.5 py-2.5 text-xs font-medium'
            : showLabel
              ? 'px-3 py-2 text-xs font-medium'
              : 'h-10 md:h-[42px] px-2.5 sm:px-3 text-xs font-medium'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {switching ? (
            <Loader2 className="w-3.5 h-3.5 text-[var(--studio-bronze)] animate-spin shrink-0" />
          ) : (
            <Languages
              className={`w-3.5 h-3.5 shrink-0 ${
                isTranslated ? 'text-[var(--studio-bronze)]' : 'text-[var(--studio-ink)]'
              }`}
            />
          )}
          <span className="font-mono text-[11px] uppercase tracking-wider font-semibold">
            {showLabel || fullWidth ? `${activeOption.nativeLabel} (${activeOption.shortLabel})` : activeOption.shortLabel}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--studio-ink-muted)] transition-transform duration-200 shrink-0 ${
            open ? 'rotate-180' : ''
          }`}
        />

        {!showLabel && !fullWidth && (
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={{
              scaleX: isTranslated ? 1 : 0.4,
              opacity: isTranslated ? 1 : 0.45,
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

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            aria-label="Select website language"
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: prefersReduced ? 0 : 0.18, ease: STUDIO_EASE }}
            className={`absolute z-50 mt-2 ${
              fullWidth ? 'left-0 right-0' : align === 'right' ? 'right-0 w-56' : 'left-0 w-56'
            } top-full border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] shadow-[0_18px_40px_-14px_var(--studio-shadow-card)]`}
          >
            <div className="px-3 py-2 border-b border-[var(--studio-border)] flex items-center justify-between bg-[var(--studio-surface-muted)]">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--studio-ink-muted)]">
                Google Translate
              </span>
              {isTranslated && (
                <button
                  type="button"
                  onClick={() => void handleSelectLanguage(DEFAULT_PAGE_LANGUAGE)}
                  className="text-[11px] font-medium text-[var(--studio-bronze)] hover:underline cursor-pointer"
                >
                  Reset EN
                </button>
              )}
            </div>

            {unavailableNotice && (
              <div className="px-3 py-2 bg-[var(--studio-warning-bg)] border-b border-[var(--studio-warning-border)] text-[11px] text-[var(--studio-warning-text)] leading-snug">
                Google Translate script could not load. Please disable privacy/script blockers or retry.
              </div>
            )}

            <div className="max-h-72 overflow-y-auto py-1 divide-y divide-[var(--studio-border)]/40">
              {SUPPORTED_LANGUAGES.map((lang) => {
                const active = lang.code === activeOption.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => void handleSelectLanguage(lang.code)}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--studio-surface-warm)] text-[var(--studio-ink)] font-semibold'
                        : 'text-[var(--studio-ink-secondary)] hover:bg-[var(--studio-surface-hover)] hover:text-[var(--studio-ink)]'
                    }`}
                  >
                    <span className="flex flex-col min-w-0">
                      <span className="truncate">{lang.nativeLabel}</span>
                      <span className="text-[10px] text-[var(--studio-ink-muted)] truncate">
                        {lang.label}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10px] uppercase text-[var(--studio-ink-subtle)]">
                        {lang.shortLabel}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-[var(--studio-bronze)]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
