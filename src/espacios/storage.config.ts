import { BadRequestException } from '@nestjs/common';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync } from 'node:fs';
import { extname, isAbsolute, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * Configuración del almacenamiento de imágenes de portada de espacios.
 *
 * Se guarda en el filesystem del servidor en un directorio configurable:
 *   - ESPACIOS_STORAGE_DIR: carpeta destino (default `storage/espacios`).
 *   - ESPACIOS_IMG_MAX_MB:  tamaño máximo en MB (default 5).
 */
export function getEspaciosStorageDir(): string {
  const dir = process.env.ESPACIOS_STORAGE_DIR?.trim() || 'storage/espacios';
  return isAbsolute(dir) ? dir : resolve(process.cwd(), dir);
}

const MAX_MB = Number(process.env.ESPACIOS_IMG_MAX_MB ?? 5);
const TIPOS_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'];

const MIME_POR_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export function obtenerMimeTypeImagen(filename: string): string {
  const ext = extname(filename).toLowerCase();
  return MIME_POR_EXTENSION[ext] ?? 'application/octet-stream';
}

export const espaciosImagenStorage = {
  storage: diskStorage({
    destination: (_req, _file, cb) => {
      const dir = getEspaciosStorageDir();
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `${randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024 },
  fileFilter: (
    _req: unknown,
    file: { mimetype: string },
    cb: (e: Error | null, ok: boolean) => void,
  ) => {
    if (TIPOS_PERMITIDOS.includes(file.mimetype)) return cb(null, true);
    cb(new BadRequestException('Formato de imagen no permitido (solo JPG, PNG o WebP).'), false);
  },
};

export interface ImagenEspacioSubida {
  originalname: string;
  filename: string;
  mimetype: string;
  size: number;
  path: string;
}
