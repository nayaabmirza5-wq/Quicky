import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID.');

export const addCartItemSchema = z.object({
  productId: objectIdSchema,
  variantId: objectIdSchema.optional(),
  quantity: z.number().int().min(1).max(99).default(1),
}).strict();

export const updateCartItemSchema = z.object({
  productId: objectIdSchema,
  variantId: objectIdSchema.optional(),
  quantity: z.number().int().min(0).max(99),
}).strict();

export const mergeCartSchema = z.object({
  items: z.array(addCartItemSchema).max(30),
}).strict();

export const removeCartItemParamsSchema = z.object({
  productId: objectIdSchema,
}).strict();

export const cartQuoteSchema = z.object({
  addressLine1: z.string().trim().max(300).optional(),
  locality: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().regex(/^\d{6}$/).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  items: z.array(addCartItemSchema).min(1).max(30).optional(),
}).strict();
