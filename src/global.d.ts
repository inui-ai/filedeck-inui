/// <reference types="vite/client" />
import type { FileDeckApi } from '../shared/types';

declare global {
  interface Window {
    filedeck?: FileDeckApi;
  }
}

export {};
