declare module 'unpdf' {
  export function getDocumentProxy(data: Uint8Array): Promise<any>;
}