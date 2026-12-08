export class AppError extends Error {
  constructor(public status: number, message: string, public expose = true) {
    super(message);
  }
}
export const notFound = (m = 'Bulunamadı') => new AppError(404, m);
export const forbidden = (m = 'Bu işlem için yetkiniz yok') => new AppError(403, m);
export const badRequest = (m: string) => new AppError(400, m);
export const conflict = (m: string) => new AppError(409, m);

export function assert(cond: unknown, err: AppError): asserts cond {
  if (!cond) throw err;
}
