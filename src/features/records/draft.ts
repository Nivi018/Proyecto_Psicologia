import { useLayoutEffect, type RefObject } from 'react';

export type DraftGuard = RefObject<(() => boolean) | null>;

export function useDraftGuard(guardRef: DraftGuard, dirty: boolean, busy: boolean) {
  function canLeave() {
    return !busy && (!dirty || window.confirm('¿Descartar los cambios sin guardar del expediente?'));
  }

  useLayoutEffect(() => {
    guardRef.current = canLeave;
    return () => { guardRef.current = null; };
  });

  useLayoutEffect(() => {
    if (!dirty) return;
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    function protectInternalLink(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.download || (link.target && link.target !== '_self')) return;
      const destination = new URL(link.href);
      if (destination.origin !== window.location.origin || destination.pathname === window.location.pathname) return;
      if (guardRef.current?.() === false) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', protectInternalLink, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', protectInternalLink, true);
    };
  }, [dirty, guardRef]);

  return canLeave;
}
