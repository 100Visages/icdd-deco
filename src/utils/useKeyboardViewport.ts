import { useEffect } from 'react';

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'range',
  'file',
  'button',
  'submit',
  'reset',
  'color',
  'hidden',
  'image',
]);

function isEditableElement(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

function findScrollParent(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    const isScrollable =
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      node.scrollHeight > node.clientHeight + 4;
    if (isScrollable) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function scrollFieldToTopOfViewport(el: HTMLElement) {
  const vv = window.visualViewport;
  const visibleHeight = vv ? vv.height : window.innerHeight;
  const topOffset = 84; // Leave room for header / field label

  // Keep the outer document locked at 0 so fixed overlays stay aligned
  if (window.scrollY !== 0 || window.scrollX !== 0) {
    window.scrollTo(0, 0);
  }

  const scrollParent = findScrollParent(el);
  if (scrollParent) {
    const parentRect = scrollParent.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const relativeTop = elRect.top - parentRect.top;

    // Position the focused field near the top of the visible scrollable region
    const desiredTop = Math.min(topOffset, Math.max(24, visibleHeight * 0.16));
    const delta = relativeTop - desiredTop;

    if (Math.abs(delta) > 8) {
      scrollParent.scrollTo({
        top: Math.max(0, scrollParent.scrollTop + delta),
        behavior: 'smooth',
      });
    }
    return;
  }

  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
  } catch {
    el.scrollIntoView(true);
  }
}

/**
 * Global hook that keeps every focused form field visible near the top of the
 * screen when a mobile virtual keyboard appears.
 *
 * Updates `--visual-vh` and toggles `html.keyboard-open` so modals and forms
 * automatically pin toward the top and gain bottom scroll padding above the keyboard.
 */
export function useKeyboardViewport(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const root = document.documentElement;
    let activeTimers: number[] = [];
    let baselineHeight = window.visualViewport?.height || window.innerHeight;

    const clearTimers = () => {
      activeTimers.forEach((id) => window.clearTimeout(id));
      activeTimers = [];
    };

    const updateViewportMetrics = () => {
      const vv = window.visualViewport;
      const currentHeight = vv ? vv.height : window.innerHeight;
      const focused = document.activeElement;
      const hasEditableFocus = isEditableElement(focused);

      // Refresh baseline when no keyboard/input is active (e.g. device rotation)
      if (!hasEditableFocus && currentHeight > baselineHeight - 40) {
        baselineHeight = currentHeight;
      } else if (currentHeight > baselineHeight) {
        baselineHeight = currentHeight;
      }

      const heightDiff = baselineHeight - currentHeight;
      const isKeyboardLikelyOpen = hasEditableFocus || heightDiff > 120;

      if (vv) {
        root.style.setProperty('--visual-vh', `${Math.round(currentHeight)}px`);
      }

      if (isKeyboardLikelyOpen) {
        root.classList.add('keyboard-open');
      } else {
        root.classList.remove('keyboard-open');
        root.style.removeProperty('--visual-vh');
      }

      if (hasEditableFocus && focused instanceof HTMLElement && isKeyboardLikelyOpen) {
        scrollFieldToTopOfViewport(focused);
      }
    };

    const scheduleScrollToField = (target: HTMLElement) => {
      clearTimers();
      // Run immediately, then after typical iOS/Android keyboard slide animations
      updateViewportMetrics();
      scrollFieldToTopOfViewport(target);
      activeTimers.push(
        window.setTimeout(() => {
          updateViewportMetrics();
          if (document.activeElement === target) {
            scrollFieldToTopOfViewport(target);
          }
        }, 160),
        window.setTimeout(() => {
          updateViewportMetrics();
          if (document.activeElement === target) {
            scrollFieldToTopOfViewport(target);
          }
        }, 380)
      );
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!isEditableElement(e.target)) return;
      root.classList.add('keyboard-open');
      scheduleScrollToField(e.target);
    };

    const handleFocusOut = () => {
      clearTimers();
      activeTimers.push(
        window.setTimeout(() => {
          if (!isEditableElement(document.activeElement)) {
            root.classList.remove('keyboard-open');
            root.style.removeProperty('--visual-vh');
            if (window.scrollX !== 0 || window.scrollY !== 0) {
              window.scrollTo(0, 0);
            }
          }
        }, 120)
      );
    };

    const vv = window.visualViewport;
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    vv?.addEventListener('resize', updateViewportMetrics);
    vv?.addEventListener('scroll', updateViewportMetrics);

    return () => {
      clearTimers();
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      vv?.removeEventListener('resize', updateViewportMetrics);
      vv?.removeEventListener('scroll', updateViewportMetrics);
      root.classList.remove('keyboard-open');
      root.style.removeProperty('--visual-vh');
    };
  }, []);
}
