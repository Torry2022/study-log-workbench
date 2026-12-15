"use client";

import { useCallback, useEffect, useRef } from "react";

const DIALOG_EXIT_DURATION_MS = 160;
const modalStack: HTMLElement[] = [];
const inertLocks = new WeakMap<HTMLElement, { count: number; previous: boolean }>();
let lastPointerControl: HTMLElement | null = null;
let pendingReturn: HTMLElement | null = null;
let interactionSubscribers = 0;
let bodyScrollLocks = 0;
let restoreScroll: (() => void) | undefined;

/** Nested dialogs may unmount in either order, especially on session expiry. */
export function lockBodyScroll(): () => void {
  if (bodyScrollLocks++ === 0) {
    const root = document.documentElement, body = document.body;
    const { scrollX, scrollY } = window;
    const { overscrollBehavior, scrollBehavior } = root.style;
    const bodyOverflow = body.style.overflow;
    // Let body overflow propagate to the viewport. Locking html as well would make
    // body a separate scrolling ancestor and unpin sticky workspace toolbars.
    body.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    restoreScroll = () => {
      body.style.overflow = bodyOverflow;
      root.style.overscrollBehavior = overscrollBehavior;
      if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
        root.style.scrollBehavior = "auto";
        window.scrollTo(scrollX, scrollY);
        root.style.scrollBehavior = scrollBehavior;
      }
    };
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--bodyScrollLocks === 0) {
      restoreScroll?.();
      restoreScroll = undefined;
    }
  };
}

function rememberPointerControl(event: PointerEvent) {
  lastPointerControl = event.target instanceof Element
    ? event.target.closest<HTMLElement>('button, summary, a[href], input, select, textarea, [tabindex]')
    : null;
}

function clearPointerControl() { lastPointerControl = null; }

export function containModalFocus(container: HTMLElement, onEscape?: () => void) {
  container.inert = false;
  // WebKit does not focus a button when it is tapped; remember the actual opener.
  // Replacing a sheet with a subpage must retain the original opener across the handoff.
  const previousFocus = pendingReturn?.isConnected ? pendingReturn
    : lastPointerControl?.isConnected && !container.contains(lastPointerControl) ? lastPointerControl
    : document.activeElement instanceof HTMLElement ? document.activeElement : null;
  pendingReturn = null;
  const isolated: HTMLElement[] = [];
  let branch: HTMLElement = container;
  while (branch.parentElement && branch !== document.body) {
    for (const sibling of branch.parentElement.children) {
      if (sibling !== branch && sibling instanceof HTMLElement && !sibling.classList.contains("mobile-overlay-backdrop") && !sibling.classList.contains("overlay-scrollbars")) {
        const lock = inertLocks.get(sibling) || { count: 0, previous: sibling.inert };
        lock.count++; inertLocks.set(sibling, lock); isolated.push(sibling);
        sibling.inert = true;
      }
    }
    branch = branch.parentElement;
  }
  modalStack.push(container);
  const focusable = () => [...Array.from(container.querySelectorAll<HTMLElement>(
    'button:not([disabled]), summary, [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
  )), ...Array.from(document.querySelectorAll<HTMLElement>('.overlay-scrollbar')).filter(bar => {
    const owner = (bar as HTMLElement & { scrollTarget?: Element }).scrollTarget;
    return owner && container.contains(owner);
  })].filter(element => element.getClientRects().length && !element.closest('[inert]'));
  const frame = requestAnimationFrame(() => {
    if (!container.contains(document.activeElement)) focusable()[0]?.focus({ preventScroll: true });
  });
  function keydown(event: KeyboardEvent) {
    if (event.isComposing || modalStack.at(-1) !== container) return;
    if (event.key === "Escape" && onEscape) {
      event.preventDefault();
      event.stopImmediatePropagation();
      onEscape();
    } else if (event.key === "Tab") {
      event.preventDefault();
      event.stopImmediatePropagation();
      const elements = focusable();
      const current = elements.indexOf(document.activeElement as HTMLElement);
      const next = current < 0 ? (event.shiftKey ? elements.length - 1 : 0)
        : (current + (event.shiftKey ? -1 : 1) + elements.length) % elements.length;
      elements[next]?.focus();
    }
  }
  document.addEventListener("keydown", keydown, true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    cancelAnimationFrame(frame);
    document.removeEventListener("keydown", keydown, true);
    modalStack.splice(modalStack.indexOf(container), 1);
    for (const element of isolated) {
      const lock = inertLocks.get(element)!;
      if (--lock.count === 0) { element.inert = lock.previous; inertLocks.delete(element); }
    }
    // React can detach a form and its discard prompt in the same commit, in either order.
    // Restore focus after all sibling locks have been released.
    pendingReturn = previousFocus;
    queueMicrotask(() => {
      if (pendingReturn === previousFocus) pendingReturn = null;
      if (previousFocus?.isConnected && !previousFocus.closest('[inert]') &&
          (!modalStack.length || modalStack.at(-1)?.contains(previousFocus))) previousFocus.focus({ preventScroll: true });
    });
  };
}

export function activateDrawer(container: HTMLElement, onEscape: () => void) {
  const unlockScroll = lockBodyScroll();
  const releaseFocus = containModalFocus(container, onEscape);
  return () => { releaseFocus(); unlockScroll(); };
}

export function useDialogExit<T extends HTMLElement = HTMLDivElement>(onEscape?: () => void) {
  useEffect(() => {
    if (interactionSubscribers++ === 0) {
      document.addEventListener("pointerdown", rememberPointerControl, true);
      document.addEventListener("keydown", clearPointerControl, true);
    }
    return () => {
      if (--interactionSubscribers === 0) {
        document.removeEventListener("pointerdown", rememberPointerControl, true);
        document.removeEventListener("keydown", clearPointerControl, true);
        lastPointerControl = null;
      }
    };
  }, []);
  const nodeRef = useRef<T | null>(null);
  const releaseRef = useRef<(() => void) | null>(null);
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  const backdropRef = useCallback((node: T | null) => {
    releaseRef.current?.();
    nodeRef.current = node;
    releaseRef.current = node ? containModalFocus(node, () => escapeRef.current?.()) : null;
  }, []);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closingRef = useRef(false);

  const requestExit = useCallback((afterExit: () => void) => {
    if (closingRef.current) return;
    closingRef.current = true;
    nodeRef.current?.classList.add("dialog-exiting");

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timerRef.current = setTimeout(() => {
      closingRef.current = false;
      timerRef.current = null;
      afterExit();
    }, reducedMotion ? 0 : DIALOG_EXIT_DURATION_MS);
  }, []);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  return { backdropRef, requestExit };
}
