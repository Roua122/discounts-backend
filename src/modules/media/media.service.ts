import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '../../common/errors/app-exception';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

@Injectable()
export class MediaService {
  private readonly uploadDir: string;
  private readonly maxImageSizeBytes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    const configuredDir = this.configService.get<string>(
      'UPLOAD_DIR',
      'uploads',
    );
    this.uploadDir = resolve(process.cwd(), configuredDir);
    this.maxImageSizeBytes = Number(
      this.configService.get<string>('MAX_IMAGE_SIZE_BYTES', '5242880'),
    );
  }

  async uploadImage(
    currentUser: AuthenticatedUser,
    file: Express.Multer.File | undefined,
  ) {
    const extension = this.validateImageFile(file);
    return this.storeValidatedImage(currentUser, file!, extension);
  }

  async uploadImages(
    currentUser: AuthenticatedUser,
    files: Express.Multer.File[] | undefined,
    maxFiles = 5,
  ) {
    if (!files || files.length === 0) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'FILE_REQUIRED',
        'يرجى إرفاق صورة واحدة على الأقل',
      );
    }

    if (files.length > maxFiles) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'TOO_MANY_IMAGES',
        `الحد الأقصى للصور المسموح برفعها في المرة الواحدة هو ${maxFiles} صور`,
      );
    }

    // Validate every file before writing anything to disk or database
    const validated = files.map((file) => ({
      file,
      extension: this.validateImageFile(file),
    }));

    const uploaded = [];
    for (const item of validated) {
      uploaded.push(
        await this.storeValidatedImage(currentUser, item.file, item.extension),
      );
    }

    return uploaded;
  }

  private validateImageFile(file: Express.Multer.File | undefined): string {
    if (!file || !file.buffer || file.size === 0) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'FILE_REQUIRED',
        'يرجى إرفاق ملف صورة صالح',
      );
    }

    if (file.size > this.maxImageSizeBytes) {
      throw new AppException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'FILE_TOO_LARGE',
        `حجم الصورة يتجاوز الحد الأقصى المسموح به (${Math.round(this.maxImageSizeBytes / (1024 * 1024))} ميجابايت)`,
      );
    }

    const extension = ALLOWED_IMAGE_TYPES[file.mimetype];
    if (!extension || !this.matchesMagicBytes(file.buffer, file.mimetype)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'UNSUPPORTED_IMAGE_TYPE',
        'نوع الصورة غير مدعوم؛ الصيغ المقبولة هي JPEG وPNG وWebP فقط',
      );
    }

    return extension;
  }

  private async storeValidatedImage(
    currentUser: AuthenticatedUser,
    file: Express.Multer.File,
    extension: string,
  ) {
    const storageKey = `${randomUUID()}.${extension}`;
    await mkdir(this.uploadDir, { recursive: true });
    await writeFile(join(this.uploadDir, storageKey), file.buffer);

    const asset = await this.prisma.mediaAsset.create({
      data: {
        ownerUserId: currentUser.userId,
        storageKey,
        mimeType: file.mimetype,
        sizeBytes: BigInt(file.size),
      },
    });

    return {
      id: asset.id,
      mimeType: asset.mimeType,
      sizeBytes: Number(asset.sizeBytes),
      url: `/api/v1/media/${asset.id}/file`,
      createdAt: asset.createdAt,
    };
  }

  async getMediaFile(
    id: string,
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id },
      select: { storageKey: true, mimeType: true },
    });

    if (!asset) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'MEDIA_NOT_FOUND',
        'الملف المطلوب غير موجود',
      );
    }

    const filePath = resolve(this.uploadDir, asset.storageKey);
    if (!filePath.startsWith(this.uploadDir)) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'INVALID_STORAGE_PATH',
        'مسار الملف غير صالح',
      );
    }

    try {
      const buffer = await readFile(filePath);
      return { buffer, mimeType: asset.mimeType };
    } catch {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'MEDIA_FILE_MISSING',
        'تعذر العثور على الملف المخزن',
      );
    }
  }

  async assertOwnedByUser(assetId: string, userId: string): Promise<void> {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: assetId },
      select: { id: true, ownerUserId: true },
    });

    if (!asset) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_MEDIA_ASSET',
        'معرّف الصورة المحدد غير موجود',
      );
    }

    if (asset.ownerUserId !== userId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'MEDIA_ASSET_FORBIDDEN',
        'لا يمكنك استخدام صورة مملوكة لمستخدم آخر',
      );
    }
  }

  async assertAllOwnedByUser(
    assetIds: string[],
    userId: string,
  ): Promise<void> {
    const uniqueIds = Array.from(new Set(assetIds));
    const assets = await this.prisma.mediaAsset.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, ownerUserId: true },
    });

    if (assets.length !== uniqueIds.length) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_MEDIA_ASSET',
        'أحد معرّفات الصور المحددة غير موجود',
      );
    }

    const foreignAsset = assets.find((asset) => asset.ownerUserId !== userId);
    if (foreignAsset) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'MEDIA_ASSET_FORBIDDEN',
        'لا يمكنك استخدام صورة مملوكة لمستخدم آخر',
      );
    }
  }

  private matchesMagicBytes(buffer: Buffer, mimeType: string): boolean {
    if (buffer.length < 12) {
      return false;
    }

    if (mimeType === 'image/jpeg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }

    if (mimeType === 'image/png') {
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    }

    if (mimeType === 'image/webp') {
      return (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }

    return false;
  }
}
