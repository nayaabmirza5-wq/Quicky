import type { RequestHandler } from 'express';
import { z } from 'zod';
import { authenticatedUserId } from '../../utils/authenticatedUser.js';
import { sendData } from '../../utils/apiResponse.js';
import { getAuthorizedOrderDocuments, getAuthorizedReceiptPdf } from './orderReceipt.service.js';

const objectIdRegex = /^[a-f\d]{24}$/i;

function resolveOrderIdParam(params: Record<string, string | undefined>): string {
  const raw = params.id || params.orderId || '';
  return z.string().regex(objectIdRegex, 'Invalid order ID.').parse(raw);
}

export const listOrderDocumentsController: RequestHandler = async (req, res) => {
  const orderId = resolveOrderIdParam(req.params as Record<string, string | undefined>);
  const actor = {
    id: authenticatedUserId(req),
    role: req.user?.role || 'customer',
    assignedCity: req.user?.assignedCity ?? null,
  };
  const bundle = await getAuthorizedOrderDocuments(orderId, actor);
  sendData(res, bundle);
};

export const downloadOrderDocumentPdfController: RequestHandler = async (req, res) => {
  const orderId = resolveOrderIdParam(req.params as Record<string, string | undefined>);
  const docId = z.string().regex(objectIdRegex, 'Invalid document ID.').parse(req.params.docId);
  const actor = {
    id: authenticatedUserId(req),
    role: req.user?.role || 'customer',
    assignedCity: req.user?.assignedCity ?? null,
  };
  const { filename, buffer } = await getAuthorizedReceiptPdf(orderId, docId, actor);
  const isDownload = req.query.download === '1' || req.query.download === 'true';

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).send(buffer);
};
