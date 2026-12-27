import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { useStore } from '@nanostores/react';
import { ArrowRightIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { $cart, $cartReady, $subtotal, hydrateCart } from '../../lib/cart';
import { formatPrice } from '../../lib/format';
import { photoSrc } from '../../lib/photos';
import { useMounted } from '../../lib/useMounted';

type Errors = Partial<Record<'name' | 'email' | 'paymentMethod', string>>;

export default function CheckoutForm({ cardEnabled }: { cardEnabled: boolean }) {
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const mounted = useMounted();
  const items = useStore($cart);
  const ready = useStore($cartReady);
  const subtotal = useStore($subtotal);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    hydrateCart();
  }, []);

  if (!mounted || !ready) return <p className="py-16 text-muted" role="status">Loading your cart.</p>;

  if (items.length === 0) {
    return (
      <div className="border-y border-line py-16">
        <p className="font-heading text-h2">Your cart is empty.</p>
        <a href="/products" className="btn btn-primary mt-8">
          Browse products
        </a>
      </div>
    );
  }

  const id = (n: string) => `${uid}-${n}`;

  async function onSubmit(e: SyntheticEvent<HTMLFormElement, SubmitEvent>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const payload = {
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      paymentMethod: String(data.get('paymentMethod') ?? ''),
      items: items.map((i) => ({ id: i.id, qty: i.qty })),
    };
    setBusy(true);
    setErrors({});
    setFormError('');
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as { redirect?: string; errors?: Errors; error?: string };
      if (res.ok && body.redirect) {
        window.location.assign(body.redirect);
        return;
      }
      if (res.status === 422 && body.errors) {
        setErrors(body.errors);
        const first = Object.keys(body.errors)[0];
        if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      } else {
        setFormError(body.error ?? 'Something went wrong. Please try again.');
      }
    } catch {
      setFormError('The order could not be sent. Check your connection and try again.');
    }
    setBusy(false);
  }

  const invalid = (n: keyof Errors) => ({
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

  return (
    <div className="grid gap-14 lg:grid-cols-12 lg:gap-16">
      <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-8 lg:col-span-6">
        <p className="text-sm text-muted">
          This is a demo. Please do not enter real personal details. No goods will be sent.
        </p>

        <div>
          <label htmlFor={id('name')} className="label block">
            Name
          </label>
          <input id={id('name')} name="name" type="text" autoComplete="name" required maxLength={80} className="field" {...invalid('name')} />
          {err('name')}
        </div>

        <div>
          <label htmlFor={id('email')} className="label block">
            Email
          </label>
          <input id={id('email')} name="email" type="email" autoComplete="email" required maxLength={120} className="field" {...invalid('email')} />
          {err('email')}
        </div>

        <fieldset aria-describedby={errors.paymentMethod ? id('pay-err') : undefined}>
          <legend className="label mb-3">Payment</legend>
          <div className="space-y-3">
            <label className={`flex gap-4 border border-charcoal p-4 ${cardEnabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
              <input type="radio" name="paymentMethod" value="card" disabled={!cardEnabled} defaultChecked={cardEnabled} className="mt-1.5 size-5 accent-ember" />
              <span>
                <span className="block font-semibold">Card, Stripe test mode</span>
                <span className="block text-sm text-muted">
                  {cardEnabled
                    ? 'You will be taken to Stripe. Use card 4242 4242 4242 4242, any future date, any CVC. No real money moves.'
                    : 'Not available on this demo because no Stripe test key is set.'}
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer gap-4 border border-charcoal p-4">
              <input type="radio" name="paymentMethod" value="cash" defaultChecked={!cardEnabled} className="mt-1.5 size-5 accent-ember" />
              <span>
                <span className="block font-semibold">Pay on collection (cash)</span>
                <span className="block text-sm text-muted">Reserve the order now and pay in cash at the counter.</span>
              </span>
            </label>
          </div>
          {errors.paymentMethod && (
            <p id={id('pay-err')} className="mt-2 text-sm font-medium">
              {errors.paymentMethod}
            </p>
          )}
        </fieldset>

        <div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Placing order' : 'Place demo order'}
            {!busy && <ArrowRightIcon size={22} aria-hidden="true" />}
          </button>
          <p role="alert" className="mt-4 min-h-6 text-sm font-medium">
            {formError && (
              <span className="inline-flex items-center gap-2">
                <WarningCircleIcon size={18} aria-hidden="true" />
                {formError}
              </span>
            )}
          </p>
        </div>
      </form>

      <aside aria-labelledby={id('sum')} className="lg:col-span-5 lg:col-start-8">
        <h2 id={id('sum')} className="label">
          Order summary
        </h2>
        <ul className="mt-6 divide-y divide-line border-y border-charcoal">
          {items.map((i) => (
            <li key={i.id} className="flex gap-4 py-4">
              <span className="block size-16 shrink-0 overflow-hidden bg-wash">
                {i.kind === 'sample' && i.hex ? (
                  <span className="block h-full w-full" style={{ backgroundColor: i.hex }} />
                ) : (
                  <img src={photoSrc(i.imageKey, 480)} alt="" className="h-full w-full object-cover" width={64} height={64} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-snug">{i.name}</span>
                <span className="block text-sm text-muted">
                  {i.qty} × {formatPrice(i.priceCents)}
                </span>
              </span>
              <span className="tabular-nums">{formatPrice(i.qty * i.priceCents)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 flex items-baseline justify-between">
          <span className="label">Total</span>
          <span className="font-heading text-h2 tabular-nums">{formatPrice(subtotal)}</span>
        </p>
        <p className="mt-2 text-sm text-muted">
          The server recalculates prices when you place the order. Tax and delivery are not part of this demo.
        </p>
        <a href="/cart" className="link mt-6 inline-block text-sm">
          Edit cart
        </a>
      </aside>
    </div>
  );
}
