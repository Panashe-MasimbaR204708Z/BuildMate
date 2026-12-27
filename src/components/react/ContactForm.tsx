import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react';

type Errors = Partial<Record<'name' | 'email' | 'topic' | 'message', string>>;
type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };

const TOPICS = ['Product question', 'Quote for a project', 'Colour advice', 'Something else'];

export default function ContactForm() {
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function onSubmit(e: SyntheticEvent<HTMLFormElement, SubmitEvent>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      topic: String(data.get('topic') ?? ''),
      message: String(data.get('message') ?? ''),
      website: String(data.get('website') ?? ''),
    };
    setStatus({ kind: 'sending' });
    setErrors({});
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as { errors?: Errors; error?: string };
      if (res.ok) {
        setStatus({ kind: 'sent' });
        form.reset();
        return;
      }
      if (res.status === 422 && body.errors) {
        setErrors(body.errors);
        setStatus({ kind: 'idle' });
        const first = Object.keys(body.errors)[0];
        if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
        return;
      }
      setStatus({
        kind: 'error',
        message: res.status === 429 ? 'Too many messages from this connection. Please try again later.' : (body.error ?? 'Something went wrong. Please try again.'),
      });
    } catch {
      setStatus({ kind: 'error', message: 'The message could not be sent. Check your connection and try again.' });
    }
  }

  const id = (n: string) => `${uid}-${n}`;
  const fieldProps = (n: keyof Errors) => ({
    id: id(n),
    name: n,
    'aria-invalid': errors[n] ? (true as const) : undefined,
    'aria-describedby': errors[n] ? id(`${n}-err`) : undefined,
  });
  const err = (n: keyof Errors) =>
    errors[n] ? (
      <p id={id(`${n}-err`)} className="mt-2 flex items-center gap-2 text-sm font-medium">
        <WarningCircleIcon size={18} aria-hidden="true" />
        {errors[n]}
      </p>
    ) : null;

  if (status.kind === 'sent') {
    return (
      <div role="status" className="border-t border-charcoal pt-8">
        <CheckCircleIcon size={40} aria-hidden="true" />
        <h2 className="mt-4 font-heading text-h2">Message received.</h2>
        <p className="mt-3 max-w-[44ch] text-muted">
          This is a demo, so nobody will reply. Your message was saved to the demo database and can be cleared with the
          reset script.
        </p>
        <button type="button" onClick={() => setStatus({ kind: 'idle' })} className="btn btn-outline mt-8">
          Send another
        </button>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-8" aria-describedby={id('note')}>
      <p id={id('note')} className="text-sm text-muted">
        Demo form. Please do not enter real personal details. All fields are required.
      </p>

      <div>
        <label htmlFor={id('name')} className="label block">
          Name
        </label>
        <input {...fieldProps('name')} type="text" autoComplete="name" required maxLength={80} className="field" />
        {err('name')}
      </div>

      <div>
        <label htmlFor={id('email')} className="label block">
          Email
        </label>
        <input {...fieldProps('email')} type="email" autoComplete="email" required maxLength={120} className="field" />
        {err('email')}
      </div>

      <div>
        <label htmlFor={id('topic')} className="label block">
          Topic
        </label>
        <select {...fieldProps('topic')} required defaultValue="" className="field">
          <option value="" disabled>
            Choose one
          </option>
          {TOPICS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {err('topic')}
      </div>

      <div>
        <label htmlFor={id('message')} className="label block">
          Message
        </label>
        <textarea {...fieldProps('message')} required rows={5} maxLength={2000} className="field resize-y" />
        {err('message')}
      </div>

      {/* Honeypot. Hidden from people and assistive tech; bots tend to fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div>
        <button type="submit" className="btn btn-primary" disabled={status.kind === 'sending'}>
          {status.kind === 'sending' ? 'Sending' : 'Send message'}
        </button>
        <p role="alert" className="mt-4 min-h-6 text-sm font-medium">
          {status.kind === 'error' && (
            <span className="inline-flex items-center gap-2">
              <WarningCircleIcon size={18} aria-hidden="true" />
              {status.message}
            </span>
          )}
        </p>
      </div>
    </form>
  );
}
