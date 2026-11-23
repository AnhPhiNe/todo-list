// Khai báo tối thiểu cho vài hàm Node dùng trong test (dự án không cài @types/node).
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function writeFileSync(path: string, data: string): void;
}
declare module 'node:path' {
  export function resolve(...parts: string[]): string;
}
declare const process: { cwd(): string; env: Record<string, string | undefined> };
