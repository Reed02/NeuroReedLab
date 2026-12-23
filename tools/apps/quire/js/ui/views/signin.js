/** Full-screen sign-in (shown before the shell when accounts are configured). */
import { h } from '../../core/dom.js';
import { sendMagicLink } from '../../data/auth.js';

export function renderSignIn(root, { onUseLocally, error } = {}) {
  const email = h('input', { type: 'email', id: 'signin-email', class: 'input', required: true, autocomplete: 'email', placeholder: 'you@example.com' });
  const submit = h('button', { class: 'btn btn-primary', type: 'submit', id: 'signin-submit' }, 'Email me a sign-in link');
  const message = h('p', { class: 'signin-message', role: 'status', 'aria-live': 'polite' }, error || '');
  if (error) message.classList.add('is-error');

  const form = h(
    'form',
    {
      class: 'signin-form',
      on: {
        submit: async (e) => {
          e.preventDefault();
          if (!form.reportValidity()) return;
          submit.disabled = true;
          message.className = 'signin-message';
          message.textContent = 'Sending…';
          try {
            await sendMagicLink(email.value.trim());
            message.textContent = `Check ${email.value.trim()} for a sign-in link. Open it in this browser.`;
            submit.textContent = 'Send another link';
          } catch (err) {
            message.classList.add('is-error');
            message.textContent = `Couldn’t send the link: ${err.message}`;
          } finally {
            submit.disabled = false;
          }
        },
      },
    },
    h('label', { class: 'field', for: 'signin-email' }, h('span', { class: 'field-label' }, 'Email'), email),
    submit,
    message,
  );

  root.replaceChildren(
    h(
      'main',
      { class: 'signin' },
      h(
        'div',
        { class: 'signin-card' },
        h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, 'Q'), h('span', { class: 'brand-name' }, 'Quire')),
        h('h1', { class: 'signin-title' }, 'Sign in to your workspace'),
        h('p', { class: 'muted' }, 'Your documents and projects sync to your account, so you can pick up on any device. No password: we email you a link.'),
        form,
        onUseLocally
          ? h(
              'p',
              { class: 'small muted signin-local' },
              'Prefer not to sign in? ',
              h('button', { class: 'link-btn', type: 'button', id: 'use-locally', on: { click: onUseLocally } }, 'Use Quire on this device only'),
              '. Your work stays in this browser and you can sign in later.',
            )
          : null,
      ),
    ),
  );
  queueMicrotask(() => email.focus());
}
