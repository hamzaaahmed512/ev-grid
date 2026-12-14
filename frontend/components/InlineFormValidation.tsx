'use client';

import { useEffect } from 'react';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const selector = 'input, select, textarea';

function isControl(target: EventTarget | null): target is Control {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
}

function messageFor(field: Control) {
  if (!field.willValidate) return '';
  if (field.validity.patternMismatch && field.dataset.patternMessage) return field.dataset.patternMessage;
  if (!field.validity.valid) return field.validationMessage;

  if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
    if (field instanceof HTMLTextAreaElement || ['text', 'search', 'url', 'tel', 'email'].includes(field.type)) {
      const length = field.value.trim().length;
      if (field.required && length === 0) return 'Fill in this field.';
      if (length && field.minLength > length) return `Enter at least ${field.minLength} characters.`;
    }
  }

  const { validationMatch, validationAfter, validationMessage } = field.dataset;
  const reference = document.getElementById(validationMatch || validationAfter || '');
  if (field.value && isControl(reference) && reference.value) {
    if (validationMatch && field.value !== reference.value) return validationMessage || 'These values must match.';
    if (validationAfter && field.value <= reference.value) return validationMessage || 'Choose a later value.';
  }
  return '';
}

/**
 * Put the message below the whole input box. When the input sits inside a wrapper that only holds
 * decorations (an icon, a show-password button, a unit suffix), the message goes after that wrapper,
 * so it never squeezes in beside the input on narrow screens.
 */
function anchorFor(field: Control): Element {
  const explicit = field.closest('.password-wrap, [data-validation-anchor]');
  if (explicit) return explicit;
  const parent = field.parentElement;
  if (!parent || parent.tagName === 'LABEL' || parent.tagName === 'FORM' || parent.tagName === 'FIELDSET') return field;
  const decorationsOnly = Array.from(parent.children).every(child =>
    child === field || child.classList.contains('inline-field-error') || child.tagName === 'svg' || child.tagName === 'BUTTON' ||
    child.getAttribute('aria-hidden') === 'true');
  return decorationsOnly ? parent : field;
}

export default function InlineFormValidation() {
  useEffect(() => {
    const touched = new WeakSet<Control>();
    const messages = new WeakMap<Control, HTMLSpanElement>();
    const originalInvalid = new WeakMap<Control, string | null>();
    let sequence = 0;
    let firstInvalid: Control | null = null;

    function display(field: Control, text: string) {
      let note = messages.get(field);
      if (!text && !note) return;
      if (!note) {
        note = document.createElement('span');
        note.id = `ev-field-validation-${++sequence}`;
        note.className = 'inline-field-error';
        note.setAttribute('aria-live', 'polite');
        const anchor = anchorFor(field);
        anchor.after(note);
        messages.set(field, note);
      }
      if (note.textContent !== text) note.textContent = text;
      note.hidden = !text;
      field.toggleAttribute('data-field-invalid', Boolean(text));
      if (text) {
        if (!originalInvalid.has(field)) originalInvalid.set(field, field.getAttribute('aria-invalid'));
        field.setAttribute('aria-invalid', 'true');
      } else if (originalInvalid.has(field)) {
        const prior = originalInvalid.get(field);
        if (prior == null) field.removeAttribute('aria-invalid');
        else field.setAttribute('aria-invalid', prior);
        originalInvalid.delete(field);
      }
      const descriptions = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== note.id);
      if (text) descriptions.push(note.id);
      if (descriptions.length) field.setAttribute('aria-describedby', descriptions.join(' '));
      else field.removeAttribute('aria-describedby');
    }

    function eligible(field: Control) {
      return field.willValidate && !field.closest('[data-custom-field-validation]');
    }

    function checkField(event: Event) {
      const field = event.target;
      if (!isControl(field) || !eligible(field)) return;
      if (event.type !== 'input') touched.add(field);
      if (touched.has(field)) display(field, messageFor(field));
      if (field.id && field.form) {
        for (const dependent of field.form.querySelectorAll<Control>('[data-validation-match], [data-validation-after]')) {
          if (!touched.has(dependent)) continue;
          if ([dependent.dataset.validationMatch, dependent.dataset.validationAfter].includes(field.id)) {
            display(dependent, messageFor(dependent));
          }
        }
      }
    }

    function handleInvalid(event: Event) {
      const field = event.target;
      if (!isControl(field) || !eligible(field)) return;
      event.preventDefault();
      touched.add(field);
      display(field, messageFor(field));
      if (firstInvalid) return;
      firstInvalid = field;
      queueMicrotask(() => {
        firstInvalid?.focus();
        firstInvalid = null;
      });
    }

    function handleSubmit(event: Event) {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || form.noValidate || (event as SubmitEvent).submitter?.hasAttribute('formnovalidate')) return;
      let first: Control | undefined;
      for (const field of Array.from(form.elements)) {
        if (!isControl(field) || !eligible(field)) continue;
        const error = messageFor(field);
        if (!error) continue;
        first ??= field;
        touched.add(field);
        display(field, error);
      }
      if (!first) return;
      event.preventDefault();
      event.stopPropagation();
      first.focus();
    }

    function handleReset(event: Event) {
      if (!(event.target instanceof HTMLFormElement)) return;
      for (const field of event.target.querySelectorAll<Control>(selector)) {
        touched.delete(field);
        display(field, '');
      }
    }

    const events = { focusout: checkField, change: checkField, input: checkField, invalid: handleInvalid, submit: handleSubmit, reset: handleReset };
    for (const [type, listener] of Object.entries(events)) document.addEventListener(type, listener, true);
    return () => {
      for (const [type, listener] of Object.entries(events)) document.removeEventListener(type, listener, true);
    };
  }, []);

  return null;
}
