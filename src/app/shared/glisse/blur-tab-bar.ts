import { createElement as h, useLayoutEffect, useRef, type ReactNode } from 'react';

type Link = { value: string; href: string; label: string; icon?: ReactNode };

export function BlurTabBar({
  links,
  selected,
  desktop,
  navigate,
}: {
  links: Link[];
  selected: string | null;
  desktop: boolean;
  navigate: (path: string) => void;
}) {
  const bar = useRef<HTMLElement>(null);
  const position = () => {
    const node = bar.current;
    const active = node?.querySelector<HTMLElement>('[aria-current=page]');
    if (!node) return;
    node.style.setProperty('--mag-width', (active?.offsetWidth ?? 0) + 'px');
    node.style.setProperty('--mag-x', (active?.offsetLeft ?? 0) + 'px');
    node.removeAttribute('data-drag');
  };
  useLayoutEffect(() => {
    position();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [selected, desktop]);
  const startX = useRef<number | null>(null);
  const swiped = useRef(false);
  return h(
    'nav',
    {
      ref: bar,
      className: 'lg-tab-bar ft-blur-tabs',
      'aria-label': 'Main navigation',
      'data-icons': desktop ? undefined : '',
      onPointerDown: (event) => {
        if (!event.isPrimary) return;
        startX.current = event.clientX;
        (event.target as Element).setPointerCapture?.(event.pointerId);
        swiped.current = false;
      },
      onPointerMove: (e) => {
        if (!e.isPrimary || startX.current === null || Math.abs(e.clientX - startX.current) < 6)
          return;
        const node = e.currentTarget,
          width = node.querySelector('a')?.offsetWidth || 0;
        node.dataset['drag'] = '';
        node.style.setProperty('--mag-width', width + 'px');
        node.style.setProperty(
          '--mag-x',
          Math.max(
            4,
            Math.min(
              node.clientWidth - width - 4,
              e.clientX - node.getBoundingClientRect().left - width / 2,
            ),
          ) + 'px',
        );
      },
      onPointerCancel: () => {
        startX.current = null;
        position();
      },
      onLostPointerCapture: position,
      onPointerUp: (event) => {
        position();
        const start = startX.current;
        startX.current = null;
        if (!event.isPrimary || start === null || Math.abs(event.clientX - start) < 12) return;
        const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('a');
        const path = target?.dataset['path'];
        if (path && event.currentTarget.contains(target)) {
          swiped.current = true;
          navigate(path);
        }
      },
    },
    links.map((item) =>
      h(
        'a',
        {
          key: item.value,
          className: 'lg-tab',
          href: item.href,
          'data-path': item.value,
          'aria-current': item.value === selected ? 'page' : undefined,
          onClick: (event) => {
            if (
              event.metaKey ||
              event.ctrlKey ||
              event.altKey ||
              event.shiftKey ||
              event.button !== 0
            )
              return;
            event.preventDefault();
            if (!swiped.current || event.detail === 0) navigate(item.value);
            swiped.current = false;
          },
        },
        desktop ? null : h('span', { className: 'lg-tab-icon', 'aria-hidden': true }, item.icon),
        h('span', { className: desktop ? 'lg-tab-text' : 'lg-tab-label' }, item.label),
      ),
    ),
  );
}
