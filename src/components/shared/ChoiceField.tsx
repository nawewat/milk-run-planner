import { Children, isValidElement, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, OptionHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

interface ChoiceFieldProps {
  children: ReactNode;
  value?: string | number;
  onValueChange: (value: string) => void;
  className?: string;
  'aria-label'?: string;
  editable?: boolean;
  required?: boolean;
  placeholder?: string;
}

// The same opaque popup serves fixed choices and free-text Master suggestions.
export function ChoiceField({ children, value, onValueChange, className, editable,
  required, placeholder, 'aria-label': label }: ChoiceFieldProps) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement | HTMLInputElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const search = useRef({ prefix: '', time: 0 });
  const current = String(value ?? '');
  const choices = Children.toArray(children).flatMap(child => {
    if (!isValidElement<OptionHTMLAttributes<HTMLOptionElement>>(child)) return [];
    const text = Children.toArray(child.props.children).join('');
    const key = String(child.props.value ?? text);
    return [{ value: key, label: text || key, hint: child.props.label }];
  });
  const selected = choices.find(option => option.value === current);
  const shown = editable ? choices.filter(option =>
    (option.value + ' ' + (option.hint ?? '')).toLocaleLowerCase().includes(current.toLocaleLowerCase())
  ) : choices;
  const visible = open && shown.length > 0;
  const show = () => {
    setActive(editable ? -1 : Math.max(0, shown.findIndex(option => option.value === current)));
    setOpen(true);
  };
  const choose = (index: number) => {
    if (!shown[index]) return;
    setOpen(false);
    onValueChange(shown[index].value);
  };

  useLayoutEffect(() => {
    const trigger = anchor.current;
    const popup = panel.current;
    if (!visible || !trigger || !popup) return;
    const viewport = window.visualViewport;
    const place = () => {
      const bounds = trigger.getBoundingClientRect();
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const preferredWidth = Math.max(bounds.width, editable || width < 480 ? 320 : 244);
      popup.style.width = Math.min(preferredWidth, width - 16) + 'px';
      const below = y + height - bounds.bottom - 12;
      const above = bounds.top - y - 12;
      const upwards = below < Math.min(popup.scrollHeight + 2, 320) && above > below;
      popup.style.maxHeight = Math.max(0, Math.min(320, height - 16, upwards ? above : below)) + 'px';
      popup.style.left = Math.max(x + 8, Math.min(bounds.left, x + width - popup.offsetWidth - 8)) + 'px';
      const top = upwards ? bounds.top - popup.offsetHeight - 4 : bounds.bottom + 4;
      popup.style.top = Math.max(y + 8, Math.min(top, y + height - popup.offsetHeight - 8)) + 'px';
    };
    const dismiss = (event: PointerEvent) => {
      if (!popup.contains(event.target as Node) && event.target !== trigger && !trigger.contains(event.target as Node)) setOpen(false);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(trigger);
    observer.observe(popup);
    document.addEventListener('pointerdown', dismiss);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [visible, shown.length]);

  useLayoutEffect(() => {
    if (visible && active >= 0) panel.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [visible, active]);

  function handleKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show();
      else setActive(Math.max(0, Math.min(shown.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (visible && (event.key === 'Enter' || (!editable && event.key === ' '))) {
      event.preventDefault();
      if (active >= 0) choose(active);
      else setOpen(false);
    } else if (!editable && visible && ['Home', 'End'].includes(event.key)) {
      event.preventDefault();
      setActive(event.key === 'Home' ? 0 : shown.length - 1);
    } else if (!editable && event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const prefix = (now - search.current.time < 700 ? search.current.prefix : '') + event.key.toLocaleLowerCase();
      search.current = { prefix, time: now };
      const index = shown.findIndex(option => option.label.toLocaleLowerCase().startsWith(prefix));
      if (index >= 0) { setOpen(true); setActive(index); }
    }
  }
  const common = {
    ref: (node: HTMLButtonElement | HTMLInputElement | null) => { anchor.current = node; },
    role: 'combobox', 'aria-haspopup': 'listbox' as const, 'aria-expanded': visible,
    'aria-controls': visible ? id : undefined, 'aria-label': label,
    'aria-activedescendant': visible && active >= 0 ? id + '-' + active : undefined,
    onKeyDown: handleKey, onBlur: () => setOpen(false),
  };
  return <>
    {editable ? <input {...common} type="text" autoComplete="off" aria-autocomplete="list"
      className={className} required={required} placeholder={placeholder} value={current}
      onFocus={show} onClick={show} onChange={event => {
        setActive(-1); setOpen(true); onValueChange(event.currentTarget.value);
      }} /> :
      <button {...common} type="button" className={'choice-trigger ' + (className ?? '')}
        onClick={() => open ? setOpen(false) : show()}>
        <span className="choice-label">{selected?.label ?? choices[0]?.label}</span>
        <ChevronDown aria-hidden="true" size={15} className="shrink-0" />
      </button>}
    {visible && createPortal(<div ref={panel} id={id} role="listbox" aria-label={label} className="choice-popup">
      {shown.map((option, index) => <div role="option" key={option.value + '-' + index} id={id + '-' + index}
        aria-selected={option.value === current} data-active={index === active}
        onMouseDown={event => event.preventDefault()}
        onClick={event => { event.preventDefault(); event.stopPropagation(); choose(index); }}>
        <span>{option.label}{option.hint && <small>{option.hint}</small>}</span>
        {option.value === current && <Check size={16} aria-hidden="true" />}
      </div>)}
    </div>, document.body)}
  </>;
}
