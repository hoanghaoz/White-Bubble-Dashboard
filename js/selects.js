/* Style the picker while the native select owns values, events and validation. */
(() => {
  'use strict';

  if (typeof HTMLElement.prototype.showPopover !== 'function') return;

  const controls = new WeakMap();
  const sources = new WeakMap();
  const make = (tag, className) => Object.assign(document.createElement(tag), {className});
  const menu = make('div', 'glass-select-menu');
  menu.id = 'glass-select-options';
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('popover', 'manual');

  let nextId = 0;
  let open = null;
  let placementFrame = 0;

  function refresh(select) {
    const control = controls.get(select);
    if (!control) return;
    const {trigger, value, error} = control;
    const label = select.getAttribute('aria-label') ||
      Array.from(select.labels, item => item.textContent.trim()).join(' ') || 'Choose an option';
    const text = select.selectedOptions[0]?.label || 'Select an option';
    if (value.textContent !== text) value.textContent = text;
    trigger.setAttribute('aria-label', `${label}: ${text}`);
    trigger.setAttribute('aria-required', String(select.required));
    trigger.disabled = select.matches(':disabled');
    if (open?.control === control && value.textContent !== open.selectedText) closeMenu();
    if (select.validity.valid) {
      trigger.removeAttribute('aria-invalid');
      trigger.removeAttribute('aria-describedby');
      error.hidden = true;
    }
    control.label = label;
  }

  function enhance(select) {
    if (select.multiple || select.size > 1 || controls.has(select)) return;

    const wrapper = make('span', 'glass-select');
    const trigger = make('button', 'glass-select-trigger');
    const value = make('span', 'glass-select-value');
    const chevron = make('span', 'glass-select-chevron');
    const error = make('span', 'glass-select-error');
    const wasFocused = document.activeElement === select;

    trigger.type = 'button';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-controls', menu.id);
    trigger.setAttribute('aria-expanded', 'false');
    chevron.setAttribute('aria-hidden', 'true');
    error.id = `glass-select-error-${++nextId}`;
    error.hidden = true;
    trigger.append(value, chevron);

    select.classList.add('glass-select-source');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.before(wrapper);
    wrapper.append(select, trigger, error);

    const control = {select, trigger, value, error};
    controls.set(select, control);
    sources.set(trigger, select);
    refresh(select);

    trigger.addEventListener('click', () => toggle(control));
    trigger.addEventListener('keydown', event => handleKeys(control, event));
    select.addEventListener('focus', () => trigger.focus({preventScroll:true}));
    select.addEventListener('click', event => {
      event.preventDefault();
      toggle(control);
    });
    select.addEventListener('change', () => refresh(select));
    select.addEventListener('invalid', event => {
      event.preventDefault();
      trigger.setAttribute('aria-invalid', 'true');
      trigger.setAttribute('aria-describedby', error.id);
      error.textContent = select.validationMessage;
      error.hidden = false;
      const firstInvalid = select.form?.querySelector(':is(input,select,textarea):invalid');
      if (!firstInvalid || firstInvalid === select) trigger.focus();
    });
    if (wasFocused) trigger.focus({preventScroll:true});
  }

  function toggle(control) {
    if (control.trigger.disabled) return;
    control.trigger.focus({preventScroll:true});
    if (open?.control === control) closeMenu();
    else showMenu(control);
  }

  function closeMenu() {
    if (!open) return;
    const {trigger} = open.control;
    open = null;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    if (menu.matches(':popover-open')) menu.hidePopover();
    menu.replaceChildren();
    if (menu.parentElement !== document.body) document.body.append(menu);
  }

  function showMenu(control) {
    closeMenu();
    refresh(control.select);
    const {select, trigger, label} = control;
    if (trigger.disabled || !select.options.length) return false;

    const fragment = document.createDocumentFragment();
    const groups = new Map();
    const options = Array.from(select.options, (option, index) => {
      const row = make('div', 'glass-select-option');
      const text = make('span', 'glass-select-option-label');
      const mark = make('span', 'glass-select-mark');
      const disabled = option.matches(':disabled');
      row.id = `${menu.id}-${index}`;
      row.dataset.index = index;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      row.setAttribute('aria-disabled', String(disabled));
      text.textContent = option.label;
      mark.setAttribute('aria-hidden', 'true');
      row.append(text, mark);
      const group = option.parentElement;
      let parent = fragment;
      if (group.tagName === 'OPTGROUP') {
        if (!groups.has(group)) {
          const section = make('div', 'glass-select-group');
          const heading = make('div', 'glass-select-group-label');
          section.setAttribute('role', 'group');
          section.setAttribute('aria-label', group.label);
          heading.setAttribute('aria-hidden', 'true');
          heading.textContent = group.label;
          section.append(heading);
          fragment.append(section);
          groups.set(group, section);
        }
        parent = groups.get(group);
      }
      parent.append(row);
      return {option, row, disabled};
    });

    const owner = select.closest('dialog[open]') || document.body;
    if (menu.parentElement !== owner) owner.append(menu);
    menu.setAttribute('aria-label', label);
    menu.replaceChildren(fragment);
    open = {control, options, enabled: options.filter(item => !item.disabled), active:null, query:'', lastKey:0,
      selectedText:control.value.textContent};
    trigger.setAttribute('aria-expanded', 'true');
    menu.showPopover();
    placeMenu();
    if (!open) return false;
    menu.scrollTop = 0;
    const selected = options[select.selectedIndex];
    highlight(selected && !selected.disabled ? selected : open.enabled[0]);
    return true;
  }

  function placeMenu() {
    if (!open) return;
    const {trigger} = open.control;
    if (!trigger.isConnected || trigger.disabled || !trigger.getClientRects().length) {
      closeMenu();
      return;
    }
    const anchor = trigger.closest('.select-field') || trigger;
    const rect = anchor.getBoundingClientRect();
    const scrollRegion = trigger.closest('.page-content,.dialog-body')?.getBoundingClientRect();
    if (scrollRegion && (rect.bottom <= scrollRegion.top || rect.top >= scrollRegion.bottom)) {
      closeMenu();
      return;
    }

    const viewport = window.visualViewport;
    const margin = 8;
    const gap = 5;
    const minX = (viewport?.offsetLeft || 0) + margin;
    const minY = (viewport?.offsetTop || 0) + margin;
    const maxX = minX + (viewport?.width || document.documentElement.clientWidth) - margin * 2;
    const maxY = minY + (viewport?.height || document.documentElement.clientHeight) - margin * 2;
    const width = Math.min(Math.max(rect.width, 172), maxX - minX);
    const left = Math.max(minX, Math.min(rect.left, maxX - width));
    const below = maxY - rect.bottom - gap;
    const above = rect.top - minY - gap;
    menu.style.width = `${width}px`;
    const desiredHeight = Math.min(menu.scrollHeight + 2, 320);
    const showAbove = below < desiredHeight && above > below;
    const height = Math.max(0, Math.min(desiredHeight, showAbove ? above : below));
    const top = showAbove ? rect.top - height - gap : rect.bottom + gap;
    menu.dataset.side = showAbove ? 'above' : 'below';
    Object.assign(menu.style, {left:`${left}px`, top:`${top}px`, maxHeight:`${height}px`});
  }

  function highlight(item, scroll = true) {
    if (!open || !item || item.disabled || open.active === item) return;
    open.active?.row.removeAttribute('data-active');
    open.active = item;
    item.row.setAttribute('data-active', '');
    open.control.trigger.setAttribute('aria-activedescendant', item.row.id);
    if (scroll) {
      const row = item.row.getBoundingClientRect();
      const panel = menu.getBoundingClientRect();
      if (row.top < panel.top + 6) menu.scrollTop += row.top - panel.top - 6;
      if (row.bottom > panel.bottom - 6) menu.scrollTop += row.bottom - panel.bottom + 6;
    }
  }

  function commit(item) {
    if (!open || !item || item.disabled) return;
    const {select, trigger} = open.control;
    const previous = select.selectedIndex;
    select.selectedIndex = item.option.index;
    closeMenu();
    refresh(select);
    trigger.focus({preventScroll:true});
    if (select.selectedIndex === previous) return;
    select.dispatchEvent(new Event('input', {bubbles:true}));
    select.dispatchEvent(new Event('change', {bubbles:true}));
  }

  function move(key, wasOpen) {
    const {enabled, active} = open;
    const index = enabled.indexOf(active);
    switch (key) {
      case 'Home': highlight(enabled[0]); break;
      case 'End': highlight(enabled.at(-1)); break;
      case 'ArrowDown': if (wasOpen) highlight(enabled[Math.min(index + 1, enabled.length - 1)]); break;
      case 'ArrowUp': highlight(enabled[wasOpen ? Math.max(0, index - 1) : 0]); break;
      case 'PageDown': highlight(enabled[Math.min(index + 10, enabled.length - 1)]); break;
      case 'PageUp': highlight(enabled[Math.max(0, index - 10)]); break;
    }
  }

  function typeAhead(key, timestamp) {
    const char = key.toLocaleLowerCase();
    open.query = timestamp - open.lastKey < 650 ? open.query + char : char;
    open.lastKey = timestamp;
    const repeated = [...open.query].every(letter => letter === char);
    const query = repeated ? char : open.query;
    const current = open.enabled.indexOf(open.active);
    const start = Math.max(0, current + (repeated ? 1 : 0));
    const ordered = [...open.enabled.slice(start), ...open.enabled.slice(0, start)];
    highlight(ordered.find(item => item.option.label.toLocaleLowerCase().startsWith(query)));
  }

  function handleKeys(control, event) {
    const wasOpen = open?.control === control;
    const {key} = event;
    if (event.isComposing || event.ctrlKey || event.metaKey || (event.altKey && key !== 'ArrowDown')) return;
    if (key === 'Escape' && wasOpen) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      control.trigger.focus({preventScroll:true});
    } else if (key === 'Tab' && wasOpen) {
      closeMenu();
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (wasOpen) commit(open.active);
      else showMenu(control);
    } else if (['ArrowDown','ArrowUp','Home','End','PageDown','PageUp'].includes(key)) {
      event.preventDefault();
      if ((wasOpen || showMenu(control)) && !event.altKey) move(key, wasOpen);
    } else if (key.length === 1) {
      event.preventDefault();
      if (wasOpen || showMenu(control)) typeAhead(key, event.timeStamp);
    }
  }

  function optionAt(target) {
    const row = target.closest('.glass-select-option');
    return row ? open?.options[row.dataset.index] : null;
  }

  menu.addEventListener('pointerover', event => {
    if (event.pointerType !== 'touch') highlight(optionAt(event.target), false);
  });
  menu.addEventListener('mousedown', event => {
    if (optionAt(event.target)) event.preventDefault();
  });
  menu.addEventListener('click', event => commit(optionAt(event.target)));
  menu.addEventListener('keydown', event => { if (open) handleKeys(open.control, event); });

  function dismissOutside(event) {
    if (!open || menu.contains(event.target) || open.control.trigger.contains(event.target)) return;
    if (Array.from(open.control.select.labels).some(label => label.contains(event.target))) return;
    closeMenu();
  }
  document.addEventListener('pointerdown', dismissOutside, true);
  document.addEventListener('focusin', dismissOutside);
  document.addEventListener('reset', event => {
    const form = event.target;
    setTimeout(() => { for (const field of form.elements) refresh(field); }, 0);
  });

  function queuePlacement(event) {
    if (!open || placementFrame || event.target === menu) return;
    placementFrame = requestAnimationFrame(() => {
      placementFrame = 0;
      placeMenu();
    });
  }
  document.addEventListener('scroll', queuePlacement, true);
  window.addEventListener('resize', queuePlacement);
  window.visualViewport?.addEventListener('resize', queuePlacement);
  window.visualViewport?.addEventListener('scroll', queuePlacement);

  function discover(root) {
    if (root.matches?.('select')) enhance(root);
    else root.querySelectorAll?.('select').forEach(enhance);
  }

  document.body.append(menu);
  discover(document);
  new MutationObserver(records => {
    const changed = new Set();
    for (const record of records) {
      if (menu.contains(record.target)) continue;
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const select = target?.closest('select');
      if (select) changed.add(select);
      if (target?.matches('fieldset') && record.attributeName === 'disabled') {
        target.querySelectorAll('select').forEach(item => changed.add(item));
      }
      for (const child of record.addedNodes) if (child.nodeType === 1 && child.isConnected) discover(child);
    }
    if (open && (!open.control.select.isConnected || !menu.isConnected ||
      open.control.trigger.closest('dialog:not([open])') || changed.has(open.control.select))) closeMenu();
    changed.forEach(refresh);
  }).observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true,
    attributeFilter:['disabled','required','label','selected','aria-label','open']});

  window.GlassSelect = {source: element => sources.get(element) || element, refresh};
})();
