import 'react';

export interface WebMcpToolDescriptor {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
  };
  execute: (
    args: Record<string, unknown>,
    client?: unknown
  ) => Promise<unknown> | unknown;
}

export interface NavigatorModelContext {
  registerTool?: (tool: WebMcpToolDescriptor) => void;
  unregisterTool?: (name: string) => void;
  provideContext?: (context: { tools: WebMcpToolDescriptor[] }) => void;
  clearContext?: () => void;
}

declare global {
  interface Navigator {
    modelContext?: NavigatorModelContext;
  }

  interface Document {
    modelContext?: NavigatorModelContext;
  }
}

declare module 'react' {
  interface FormHTMLAttributes<T> {
    toolname?: string;
    tooldescription?: string;
    toolautosubmit?: string;
  }
}
