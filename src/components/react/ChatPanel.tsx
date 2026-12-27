import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ChatCircleTextIcon, InfoIcon, PaperPlaneRightIcon, TrashIcon, XIcon } from '@phosphor-icons/react';
import { formatPrice } from '../../lib/format';
import { useDialog } from '../../lib/useDialog';

interface LinkedProduct {
  slug: string;
  name: string;
  priceCents: number;
  unit: string;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  products?: LinkedProduct[];
  /** Set on replies that did not come from the AI model. */
  notice?: string;
}

const STORAGE_KEY = 'buildmate-chat-v1';
const MAX_LENGTH = 500;
const SUGGESTIONS = ['What timber do you sell?', 'Which paint suits an exterior brick wall?', 'How much is a sheet of birch plywood?'];

function load(): Message[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((m): m is Message => typeof m?.content === 'string' && (m.role === 'user' || m.role === 'assistant')).slice(-30)
      : [];
  } catch {
    return [];
  }
}

export default function ChatPanel() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMessages(load());
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Storage can be blocked. The conversation still works for this page view.
    }
  }, [messages]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, open]);

  // Close after a page navigation, like the cart drawer.
  useEffect(() => {
    const close = () => setOpen(false);
    document.addEventListener('astro:after-swap', close);
    return () => document.removeEventListener('astro:after-swap', close);
  }, []);

  useDialog({ open, onClose: () => setOpen(false), panelRef, initialFocusRef: inputRef, returnFocusRef: triggerRef });

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const next: Message[] = [...messages, { role: 'user', content: q }];
    setMessages(next);
    setText('');
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.slice(-7).map(({ role, content }) => ({ role, content })) }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        reply?: string;
        mode?: 'ai' | 'basic' | 'chat';
        notice?: string;
        products?: LinkedProduct[];
        error?: string;
      };
      if (res.ok && body.reply) {
        setMessages([
          ...next,
          {
            role: 'assistant',
            content: body.reply,
            products: body.products ?? [],
            ...(body.mode === 'basic' && body.notice ? { notice: body.notice } : {}),
          },
        ]);
      } else {
        setError(body.error ?? 'Something went wrong. Please try again.');
      }
    } catch {
      setError('The question could not be sent. Check your connection and try again.');
    }
    setBusy(false);
  }

  function onSubmit(e: SyntheticEvent<HTMLFormElement, SubmitEvent>) {
    e.preventDefault();
    void ask(text);
  }

  return (
    <MotionConfig reducedMotion="user">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-2.5 px-1 label"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <ChatCircleTextIcon size={26} aria-hidden="true" />
        <span>Ask</span>
      </button>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-40">
            <motion.div
              className="absolute inset-0 bg-charcoal/50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="chat-title"
              className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-paper text-charcoal"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
            >
              <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
                <div>
                  <h2 id="chat-title" className="font-heading text-h3">
                    Ask about the range
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    Demo assistant. It answers from the sample catalogue and can be wrong. Please do not enter personal details.
                  </p>
                </div>
                <div className="flex shrink-0 items-center">
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMessages([]);
                        setError('');
                      }}
                      className="inline-flex size-11 items-center justify-center hover:bg-wash"
                      aria-label="Clear conversation"
                    >
                      <TrashIcon size={22} aria-hidden="true" />
                    </button>
                  )}
                  <button ref={closeRef} type="button" onClick={() => setOpen(false)} className="inline-flex size-11 items-center justify-center hover:bg-wash" aria-label="Close assistant">
                    <XIcon size={24} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div ref={logRef} className="flex-1 overflow-y-auto px-6 py-6" role="log" aria-live="polite" aria-label="Conversation">
                {messages.length === 0 && (
                  <div>
                    <p className="text-muted">Ask about a material, a price, or which product suits a job. Try one of these:</p>
                    <ul className="mt-4 space-y-1">
                      {SUGGESTIONS.map((s) => (
                        <li key={s}>
                          <button type="button" onClick={() => void ask(s)} className="min-h-11 text-left underline decoration-ember decoration-2 underline-offset-4 hover:decoration-4">
                            {s}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <ol className="space-y-7">
                  {messages.map((m, i) => (
                    <li key={i}>
                      <p className="label text-muted">{m.role === 'user' ? 'You' : 'Assistant'}</p>
                      <div className="mt-1.5 space-y-2 whitespace-pre-line">{m.content}</div>
                      {m.products && m.products.length > 0 && (
                        <ul className="mt-3 border-t border-line">
                          {m.products.map((p) => (
                            <li key={p.slug} className="border-b border-line">
                              <a href={`/products/${p.slug}`} onClick={() => setOpen(false)} className="flex min-h-11 items-center justify-between gap-4 py-2 text-[0.9375rem] hover:bg-wash">
                                <span className="underline decoration-ember decoration-2 underline-offset-4">{p.name}</span>
                                <span className="shrink-0 tabular-nums">
                                  {formatPrice(p.priceCents)} <span className="text-muted">{p.unit}</span>
                                </span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                      {m.notice && (
                        <p className="mt-3 flex gap-2 text-sm text-muted">
                          <InfoIcon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                          {m.notice}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>

                {busy && (
                  <p className="mt-7 text-muted" role="status">
                    Looking that up.
                  </p>
                )}
                {error && (
                  <p className="mt-7 border-l-4 border-ember bg-wash px-4 py-3 text-sm" role="alert">
                    {error}
                  </p>
                )}
              </div>

              <form onSubmit={onSubmit} className="border-t border-line px-6 py-4">
                <label htmlFor="chat-input" className="label mb-2 block">
                  Your question
                </label>
                <div className="flex items-stretch gap-3">
                  <textarea
                    id="chat-input"
                    ref={inputRef}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void ask(text);
                      }
                    }}
                    rows={3}
                    maxLength={MAX_LENGTH}
                    className="field-box !mt-0 min-h-[5.5rem] flex-1 resize-none"
                  />
                  <button type="submit" disabled={busy || !text.trim()} className="btn btn-primary !px-4" aria-label="Send question">
                    <PaperPlaneRightIcon size={22} aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-2 text-xs text-muted">Enter sends. Shift and Enter adds a line. {text.length}/{MAX_LENGTH}</p>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
