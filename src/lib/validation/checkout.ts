import { z } from 'zod';

export const checkoutSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80, 'Keep the name under 80 characters.'),
  email: z.string().trim().max(120, 'Keep the email under 120 characters.').pipe(z.email('Enter a valid email address.')),
  paymentMethod: z.enum(['card', 'cash'], { error: 'Choose a payment method.' }),
  items: z.unknown(),
});
