import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import {
  imageUploadMetadataSchema,
  imageUpdateSchema,
  imageListQuerySchema,
  annotationSaveSchema, drawingSchema, eyeTemplateSchema, templateCommitSchema, imageContextSchema,
  idParamSchema,
  MAX_IMAGE_SIZE_BYTES,
} from '@clinic/schemas';
import { asyncHandler, badRequest, validate } from '../http.js';
import { requireAuth, requireDoctor } from '../auth/middleware.js';
import { changeImage, commitTemplate, createImage, getImage, listAnnotations, listImages, selectTemplate } from './clinicalImages.service.js';
import { getObject, presignedGetUrl } from './s3Client.js';
import { prepareUpload, uploadType } from './prepareUpload.js';
export const clinicalImagesRouter = Router();

/*
 * All clinical-image endpoints are Doctor-only per the SDD Role Permission
 * Matrix (SDD 7.1): the Doctor owns the clinical record end to end.
 */
clinicalImagesRouter.use(requireAuth, requireDoctor, (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

function actor(req: Request) {
  const { userId, activeClinicId } = req.session.user!;
  if (!activeClinicId) throw badRequest('Select an active clinic first');
  return { userId, clinicId: activeClinicId };
}

/* ------------------------------- Upload ---------------------------------- */

/**
 * multer stores the file in memory so we can stream it straight to S3.
 *
 * Every file is let through here and its type is decided from its bytes in
 * the handler (uploadType). Tablets often label a PDF or photo
 * application/octet-stream, so refusing on the declared type turned good
 * files away, and refusing mid-stream gave the tablet a dropped connection
 * ("Failed to fetch") instead of a readable message.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1 },
});

const LIMIT_MB = Math.round(MAX_IMAGE_SIZE_BYTES / (1024 * 1024));
/** Convert multer's unhelpful errors into our standard HttpError shape. */
function multerErrorHandler(
  err: unknown,
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(badRequest(`The file is larger than ${LIMIT_MB} MB. Choose a smaller file.`));
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(badRequest('Upload one file at a time.'));
    }
    return next(badRequest(`Upload error: ${err.message}`));
  }
  next(err);
}

/** POST /api/clinical-images — multipart upload. Field name: `file`. */
clinicalImagesRouter.post(
  '/',
  upload.single('file'),
  multerErrorHandler,
  asyncHandler(async (req, res) => {
    if (!req.file) throw badRequest('No file uploaded; use multipart field `file`');
    if (req.file.size === 0) throw badRequest('The file is empty. Choose it again, or download it to the device first.');
    const metadata = imageUploadMetadataSchema.parse(req.body);
    const mimeType = uploadType(req.file.mimetype, req.file.buffer);
    const bytes = await prepareUpload(req.file.buffer, mimeType);
    const image = await createImage({ ...metadata, bytes, fileName: req.file.originalname, mimeType }, actor(req));
    res.status(201).json(image);
  }),
);

clinicalImagesRouter.get('/', validate(imageListQuerySchema, 'query'), asyncHandler(async (req, res) => {
  res.json(await listImages(imageListQuerySchema.parse(req.query)));
}));

clinicalImagesRouter.get('/templates/:type', asyncHandler(async (req, res) => {
  const context = imageContextSchema.required().parse(req.query);
  const bytes = await selectTemplate(context, eyeTemplateSchema.parse(req.params.type), actor(req));
  res.type('image/svg+xml').send(bytes);
}));

clinicalImagesRouter.post('/templates', validate(templateCommitSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await commitTemplate(req.body, actor(req)));
}));

clinicalImagesRouter.use('/:id', validate(idParamSchema, 'params'), validate(imageContextSchema, 'query'));

clinicalImagesRouter.get('/:id', asyncHandler(async (req, res) => {
  res.json(await getImage(req.params.id, imageContextSchema.parse(req.query)));
}));

clinicalImagesRouter.get('/:id/download', asyncHandler(async (req, res) => {
  const image = await getImage(req.params.id, imageContextSchema.parse(req.query), true);
  res.json({ url: await presignedGetUrl(image.storageKey, 300), expiresIn: 300 });
}));

// Same-origin bytes work with Helmet, private buckets and tablets without S3 CORS.
clinicalImagesRouter.get('/:id/content', asyncHandler(async (req, res) => {
  const image = await getImage(req.params.id, imageContextSchema.parse(req.query), true);
  res.type(image.mimeType).send(await getObject(image.storageKey));
}));

clinicalImagesRouter.patch('/:id', validate(imageUpdateSchema), asyncHandler(async (req, res) => {
  res.json(await changeImage(req.params.id, imageContextSchema.parse(req.query), actor(req), { action: 'caption', caption: req.body.caption }));
}));
clinicalImagesRouter.delete('/:id', asyncHandler(async (req, res) => {
  res.json(await changeImage(req.params.id, imageContextSchema.parse(req.query), actor(req), { action: 'remove' }));
}));
clinicalImagesRouter.post('/:id/annotations', validate(annotationSaveSchema), asyncHandler(async (req, res) => {
  const data = drawingSchema.parse(req.body.konvaData);
  res.status(201).json(await changeImage(req.params.id, imageContextSchema.parse(req.query), actor(req), { action: 'annotate', data }));
}));
clinicalImagesRouter.get('/:id/annotations', asyncHandler(async (req, res) => {
  res.json({ items: await listAnnotations(req.params.id, imageContextSchema.parse(req.query)) });
}));
clinicalImagesRouter.get('/:id/annotations/latest', asyncHandler(async (req, res) => {
  const [latest] = await listAnnotations(req.params.id, imageContextSchema.parse(req.query), true);
  res.json(latest ?? null);
}));
