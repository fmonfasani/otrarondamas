import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { I18nService } from './i18n.service';

/**
 * Global exception filter that localizes error messages
 * Translates error messages based on request locale
 */
@Catch(HttpException)
export class I18nExceptionFilter implements ExceptionFilter {
  constructor(private readonly i18nService: I18nService) {}

  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<any>();

    const status = exception.getStatus();
    const locale = request.locale || this.i18nService.getDefaultLocale();
    const exceptionResponse = exception.getResponse();

    // If the exception response is an object with message and error keys,
    // attempt to translate the message key
    let message = '';
    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      const errorObj = exceptionResponse as any;
      message = errorObj.message || errorObj.error || 'Unknown error';
    } else {
      message = String(exceptionResponse);
    }

    // Try to translate the message if it looks like a translation key
    // (contains dots, e.g., 'auth.unauthorized')
    let translatedMessage = message;
    if (typeof message === 'string' && message.includes('.')) {
      translatedMessage = this.i18nService.translate(message, locale);
    }

    // Preserve NestJS's standard error label (e.g. "Bad Request") so clients
    // receive the canonical HttpException response contract. Validation
    // messages may be arrays and must remain arrays.
    const error =
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null &&
      typeof (exceptionResponse as Record<string, unknown>).error === 'string'
        ? (exceptionResponse as Record<string, string>).error
        : undefined;

    // A stable machine-readable code, when the exception carries one (e.g. SSD-PRF-001
    // ALIAS_EN_USO): clients branch on it instead of on the human message.
    const code =
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null &&
      typeof (exceptionResponse as Record<string, unknown>).code === 'string'
        ? (exceptionResponse as Record<string, string>).code
        : undefined;

    // What is still missing, when a coded error lists it (SSD-CRE-001 VIDRIERA_INCOMPLETA):
    // only an array of short codes, never free data.
    const rawFaltan =
      code && typeof exceptionResponse === 'object' && exceptionResponse !== null
        ? (exceptionResponse as Record<string, unknown>).faltan
        : undefined;
    const faltan =
      Array.isArray(rawFaltan) &&
      rawFaltan.every((f) => typeof f === 'string' && /^[A-Z_]{1,40}$/.test(f))
        ? (rawFaltan as string[])
        : undefined;

    // Build localized response without dropping standard exception fields.
    const localizedResponse = {
      statusCode: status,
      message: translatedMessage,
      ...(error ? { error } : {}),
      ...(code ? { code } : {}),
      ...(faltan ? { faltan } : {}),
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    response.status(status).json(localizedResponse);
  }
}
